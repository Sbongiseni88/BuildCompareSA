-- ============================================================
-- feedback: in-app "Send Feedback" submissions (src/components/FeedbackModal.tsx).
--
-- Moved here from the root SUPABASE_FEEDBACK.md in task 002 so all SQL lives
-- in supabase/. Task 005 replaces these loose files with a baseline migration
-- pulled from production; until then this is the reference copy.
-- Idempotent except for CREATE POLICY (drop first if re-running).
-- ============================================================

CREATE TABLE IF NOT EXISTS public.feedback (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    user_email TEXT,
    rating INTEGER CHECK (rating >= 0 AND rating <= 5),
    type TEXT CHECK (type IN ('bug', 'suggestion', 'praise', 'other')) DEFAULT 'suggestion',
    message TEXT NOT NULL,
    metadata JSONB, -- screen size, browser info, etc.
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE public.feedback ENABLE ROW LEVEL SECURITY;

-- Anyone (signed in or not) may submit feedback.
CREATE POLICY "Enable insert for all users" ON public.feedback
    FOR INSERT WITH CHECK (true);

-- Only the service role can read feedback, so users never see each other's.
CREATE POLICY "Only authorized users can view feedback" ON public.feedback
    FOR SELECT USING (auth.role() = 'service_role');
