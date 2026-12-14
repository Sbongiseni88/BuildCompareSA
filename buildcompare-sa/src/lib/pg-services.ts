/**
 * Percentage-based Preliminaries & General (P&G) spread tool.
 *
 * Distributes a P&G balance the CALLER supplies (e.g. a figure the
 * contractor typed in, or the total of real P&G quote lines) across material
 * rows proportional to their value, the way estimators conventionally absorb
 * P&G into unit rates. It invents no amount: zero in, zero out.
 *
 * The old "virtualized" B2B service-rate book that priced Preliminaries lines
 * from hardcoded ZAR ranges was removed (Law 2: real data or honest N/A).
 */

const ROUND = (n: number): number => Math.round(n * 100) / 100;

// ── Percentage-based P&G spread tool ─────────────────────────────────────────

export interface PgSpreadRowInput {
  id: string;
  /** The row's material value (cheapest price × qty), ZAR. */
  materialValueZar: number;
}

export interface PgSpreadAllocation extends PgSpreadRowInput {
  /** Share of the P&G balance allocated to this row, ZAR. */
  pgAllocationZar: number;
  /** The row's share of total material value, as a percentage. */
  pgPercent: number;
}

/**
 * Distribute a total P&G balance across material rows proportional to each
 * row's material value. Allocations sum EXACTLY to the input balance — the
 * rounding remainder lands on the largest row, so the spread reconciles to
 * the cent in the tender summary.
 *
 * Rows with no material value (N/A lines) receive zero.
 */
export function spreadPgBalance(
  pgBalanceZar: number,
  rows: PgSpreadRowInput[],
): PgSpreadAllocation[] {
  const balance = Number.isFinite(pgBalanceZar) ? Math.max(0, pgBalanceZar) : 0;
  const totalValue = rows.reduce(
    (sum, r) => sum + (Number.isFinite(r.materialValueZar) && r.materialValueZar > 0 ? r.materialValueZar : 0),
    0,
  );

  if (balance === 0 || totalValue === 0) {
    return rows.map((r) => ({ ...r, pgAllocationZar: 0, pgPercent: 0 }));
  }

  const out: PgSpreadAllocation[] = rows.map((r) => {
    const value = r.materialValueZar > 0 ? r.materialValueZar : 0;
    const share = value / totalValue;
    return {
      ...r,
      pgAllocationZar: ROUND(balance * share),
      pgPercent: ROUND(share * 100),
    };
  });

  // Reconcile rounding drift onto the largest allocation.
  const allocated = out.reduce((sum, r) => sum + r.pgAllocationZar, 0);
  const drift = ROUND(balance - allocated);
  if (drift !== 0) {
    const largest = out.reduce((a, b) => (b.pgAllocationZar > a.pgAllocationZar ? b : a));
    largest.pgAllocationZar = ROUND(largest.pgAllocationZar + drift);
  }

  return out;
}
