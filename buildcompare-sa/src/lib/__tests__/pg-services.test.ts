/**
 * Tests for the percentage-based P&G spread tool. It only spreads a
 * caller-supplied balance; it never invents a P&G amount.
 */

import * as pgServices from '../pg-services';
import { spreadPgBalance } from '../pg-services';

describe('pg-services — no ZAR rate book (Law 2)', () => {
  it('exports no service-rate book or line estimator', () => {
    expect(Object.keys(pgServices).sort()).toEqual(['spreadPgBalance']);
  });
});

describe('spreadPgBalance — percentage-based P&G spread tool', () => {
  const rows = [
    { id: 'a', materialValueZar: 6_000 },
    { id: 'b', materialValueZar: 3_000 },
    { id: 'c', materialValueZar: 1_000 },
  ];

  it('allocates proportional to material value', () => {
    const out = spreadPgBalance(10_000, rows);
    expect(out.find((r) => r.id === 'a')!.pgAllocationZar).toBe(6_000);
    expect(out.find((r) => r.id === 'b')!.pgAllocationZar).toBe(3_000);
    expect(out.find((r) => r.id === 'c')!.pgAllocationZar).toBe(1_000);
    expect(out.find((r) => r.id === 'a')!.pgPercent).toBe(60);
  });

  it('reconciles rounding drift so allocations sum exactly to the balance', () => {
    const odd = [
      { id: 'a', materialValueZar: 1 },
      { id: 'b', materialValueZar: 1 },
      { id: 'c', materialValueZar: 1 },
    ];
    const out = spreadPgBalance(100, odd);
    const total = out.reduce((s, r) => s + r.pgAllocationZar, 0);
    expect(Math.round(total * 100) / 100).toBe(100);
  });

  it('gives zero to N/A rows and survives a zero balance', () => {
    const withNa = [...rows, { id: 'na', materialValueZar: 0 }];
    const out = spreadPgBalance(5_000, withNa);
    expect(out.find((r) => r.id === 'na')!.pgAllocationZar).toBe(0);

    const zero = spreadPgBalance(0, rows);
    expect(zero.every((r) => r.pgAllocationZar === 0)).toBe(true);
  });

  it('survives an all-N/A matrix (no division by zero)', () => {
    const out = spreadPgBalance(5_000, [{ id: 'x', materialValueZar: 0 }]);
    expect(out[0].pgAllocationZar).toBe(0);
  });
});
