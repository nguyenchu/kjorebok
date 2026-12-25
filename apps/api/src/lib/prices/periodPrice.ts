import type { PeriodPrice } from "@kjorebok/shared";

/** The columns of a stored price that `GET /prices` sends. */
export interface PeriodPriceRow {
  periodStart: Date;
  periodEnd: Date;
  pricePerUnit: number;
  fetchedAt: Date;
}

export function toPeriodPrice(row: PeriodPriceRow | null): PeriodPrice | null {
  if (!row) return null;
  return {
    periodStart: row.periodStart.toISOString().slice(0, 10),
    periodEnd: row.periodEnd.toISOString().slice(0, 10),
    pricePerUnit: row.pricePerUnit,
    fetchedAt: row.fetchedAt.toISOString(),
  };
}
