-- ============================================================
-- projects.spent — derived, not hand-written.
--
-- THE BUG THIS FIXES
-- `projects.spent` defaulted to 0.00 and was only ever written as literal 0
-- by the client (ProjectsManager creates rows with `spent: 0` and nothing
-- ever updates it). Nothing aggregated project_materials into it. So:
--   * every project displayed "Spent R0.00" and full remaining budget;
--   * the dashboard's budget alert (`spent >= total_budget * 0.8`) could
--     never fire, making that whole feature dead code.
--
-- WHY A TRIGGER AND NOT CLIENT CODE
-- Materials are written from several places (price search "save to project",
-- BoQ import, manual entry). Any client-side recompute would have to be
-- duplicated in each and would drift. A trigger makes the invariant hold for
-- every writer, including the pipeline and manual SQL.
--
-- THE N/A RULE
-- `estimated_price` is NULL for a line with no store-verified price. Those
-- lines are EXCLUDED from the sum rather than counted as R0 — a missing price
-- must never read as "free". Because a partial sum alone would be misleading
-- ("Spent R12 400" while 30 lines are silently unpriced), the row also
-- carries `unpriced_line_count` so the UI can qualify the figure honestly.
-- ============================================================

ALTER TABLE public.projects
    ADD COLUMN IF NOT EXISTS unpriced_line_count INTEGER NOT NULL DEFAULT 0;

COMMENT ON COLUMN public.projects.spent IS
    'Derived by trigger: SUM(quantity * estimated_price) over project_materials, '
    'counting only lines WITH a verified price. Never write this directly.';

COMMENT ON COLUMN public.projects.unpriced_line_count IS
    'Derived by trigger: number of project_materials lines whose estimated_price '
    'is NULL. Non-zero means `spent` is a partial figure.';

-- ── Recompute one project ───────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.recalc_project_spend(target_project_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF target_project_id IS NULL THEN
        RETURN;
    END IF;

    UPDATE public.projects p
    SET
        -- COALESCE handles "no materials at all" -> 0.00.
        spent = COALESCE((
            SELECT SUM(m.quantity * m.estimated_price)
            FROM public.project_materials m
            WHERE m.project_id = target_project_id
              AND m.estimated_price IS NOT NULL
        ), 0.00),
        unpriced_line_count = COALESCE((
            SELECT COUNT(*)
            FROM public.project_materials m
            WHERE m.project_id = target_project_id
              AND m.estimated_price IS NULL
        ), 0)
    WHERE p.id = target_project_id;
END;
$$;

-- SECURITY DEFINER bypasses RLS, so this must not be reachable via PostgREST
-- RPC (`/rest/v1/rpc/recalc_project_spend`): any caller could rewrite another
-- tenant's `spent`. It is only called from the trigger function below (which
-- is itself SECURITY DEFINER and runs as the owner, so it keeps EXECUTE) and
-- from the backfill block at the end of this file (run by the owner).
REVOKE EXECUTE ON FUNCTION public.recalc_project_spend(UUID) FROM PUBLIC, anon, authenticated;

-- ── Trigger shim ────────────────────────────────────────────────────────
-- Fires per row. On UPDATE a line can MOVE between projects, so both the old
-- and the new project need recomputing.
CREATE OR REPLACE FUNCTION public.project_materials_recalc_spend()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        PERFORM public.recalc_project_spend(OLD.project_id);
        RETURN OLD;
    END IF;

    IF TG_OP = 'UPDATE' AND OLD.project_id IS DISTINCT FROM NEW.project_id THEN
        PERFORM public.recalc_project_spend(OLD.project_id);
    END IF;

    PERFORM public.recalc_project_spend(NEW.project_id);
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS project_materials_spend_sync ON public.project_materials;

CREATE TRIGGER project_materials_spend_sync
    AFTER INSERT OR UPDATE OF quantity, estimated_price, project_id OR DELETE
    ON public.project_materials
    FOR EACH ROW
    EXECUTE FUNCTION public.project_materials_recalc_spend();

-- ── Backfill existing rows ──────────────────────────────────────────────
-- Every project currently reads 0.00 regardless of its materials.
DO $$
DECLARE
    pid UUID;
BEGIN
    FOR pid IN SELECT id FROM public.projects LOOP
        PERFORM public.recalc_project_spend(pid);
    END LOOP;
END $$;
