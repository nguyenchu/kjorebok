/**
 * Prices with no open source yet, kept by hand like MILEAGE_RATES in rates.ts.
 * Every figure has `verified: false` until it is checked against a named
 * source, and cost estimates that lean on it say so.
 *
 * Fast charging is replaced by AFIR data from the national access point once
 * that exists (docs/kostnad-per-tur.md, fase 5).
 */

export interface ManualPrice {
  year: number;
  /** kr/kWh including mva. */
  pricePerKwh: number;
  verified: boolean;
  note: string;
}

/** Typical ad hoc price at Norwegian fast chargers, without membership. */
export const FAST_CHARGE_PRICES: readonly ManualPrice[] = [
  { year: 2026, pricePerKwh: 5.0, verified: false, note: "Anslag, ikke kontrollert mot operatørenes priser" },
];

/**
 * What a household pays per kWh on top of the spot price, before mva:
 * nettleiens energiledd plus elavgift. Varies by grid company and season, so
 * this is a national rough figure.
 */
export const HOME_ELECTRICITY_ADDON: readonly ManualPrice[] = [
  { year: 2026, pricePerKwh: 0.5, verified: false, note: "Anslag for energiledd og elavgift, uten mva" },
];

/** Merverdiavgift on electricity. Nord-Norge (NO4) is exempt for households. */
export const ELECTRICITY_MVA = 0.25;

/** Nearest entry at or before `year`, marked unverified when the year is borrowed. */
export function manualPriceFor(prices: readonly ManualPrice[], year: number): ManualPrice {
  const candidates = prices.filter((price) => price.year <= year);
  const match = candidates.length > 0 ? candidates[candidates.length - 1] : prices[0];
  return match.year === year ? match : { ...match, year, verified: false };
}
