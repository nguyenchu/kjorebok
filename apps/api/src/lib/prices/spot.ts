/**
 * Daily electricity spot prices per price area from hvakosterstrommen.no. The
 * API is open and free; it asks to be credited as the source where prices are
 * shown publicly. Prices are kr/kWh WITHOUT mva, nettleie and avgifter, and
 * history goes back to 1 December 2021.
 */

export const PRICE_AREAS = ["NO1", "NO2", "NO3", "NO4", "NO5"] as const;
export type PriceArea = (typeof PRICE_AREAS)[number];

/** The first day the source has data for. */
export const SPOT_HISTORY_START = new Date(Date.UTC(2021, 11, 1));

interface SpotInterval {
  NOK_per_kWh: number;
  time_start: string;
  time_end: string;
}

/**
 * Time-weighted average of one day's intervals. Weighting matters because the
 * market moved from hourly to 15-minute prices, and a day can mix the two
 * around the change or hold a 23- or 25-hour daylight saving day.
 */
export function averageSpotPrice(intervals: SpotInterval[]): number | null {
  let weighted = 0;
  let total = 0;
  for (const interval of intervals) {
    const ms = Date.parse(interval.time_end) - Date.parse(interval.time_start);
    if (!(ms > 0) || !Number.isFinite(interval.NOK_per_kWh)) continue;
    weighted += interval.NOK_per_kWh * ms;
    total += ms;
  }
  return total > 0 ? weighted / total : null;
}

/** UTC midnight of `day`, the form EnergyPrice.periodStart is stored in. */
export function utcDay(day: Date): Date {
  return new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate()));
}

function spotUrl(day: Date, area: PriceArea): string {
  const yyyy = day.getUTCFullYear();
  const mm = String(day.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(day.getUTCDate()).padStart(2, "0");
  return `https://www.hvakosterstrommen.no/api/v1/prices/${yyyy}/${mm}-${dd}_${area}.json`;
}

/**
 * Average spot price for one day in one area, or null when the day is not
 * published yet (tomorrow's prices arrive around 13:00).
 */
export async function fetchDailySpotPrice(day: Date, area: PriceArea): Promise<number | null> {
  const response = await fetch(spotUrl(day, area), { signal: AbortSignal.timeout(20_000) });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`hvakosterstrommen.no svarte ${response.status} for ${area}`);
  return averageSpotPrice((await response.json()) as SpotInterval[]);
}
