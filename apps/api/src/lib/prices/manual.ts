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

/**
 * Norgespris: the state's fixed price per kWh, kr WITHOUT mva. Households that
 * choose it pay this instead of spot and get no strømstøtte. Started 1 October
 * 2025. Figures from third-party summaries, not yet checked against
 * regjeringen.no; 2027 is only a proposal (45 øre) and deliberately left out.
 */
export const NORGESPRIS: readonly ManualPrice[] = [
  { year: 2025, pricePerKwh: 0.4, verified: false, note: "Norgespris fra 1.10.2025, uten mva" },
  { year: 2026, pricePerKwh: 0.4, verified: false, note: "Norgespris, uten mva" },
];

export interface StromstotteRule {
  year: number;
  /** kr/kWh WITHOUT mva; the state covers `coverage` of spot above this. */
  threshold: number;
  coverage: number;
  verified: boolean;
}

/**
 * Strømstøtte for households on spot. Paid per hour against the hourly price;
 * cost estimates only know the daily average, so support on a day with sharp
 * peaks comes out somewhat low.
 */
export const STROMSTOTTE: readonly StromstotteRule[] = [
  { year: 2025, threshold: 0.75, coverage: 0.9, verified: false },
  { year: 2026, threshold: 0.77, coverage: 0.9, verified: false },
];

export function stromstotteFor(year: number): StromstotteRule {
  const candidates = STROMSTOTTE.filter((rule) => rule.year <= year);
  const match = candidates.length > 0 ? candidates[candidates.length - 1] : STROMSTOTTE[0];
  return match.year === year ? match : { ...match, year, verified: false };
}
