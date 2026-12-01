import { prisma } from "../prisma.js";
import { fetchSsbFuelPrices } from "./ssb.js";
import { PRICE_AREAS, SPOT_HISTORY_START, fetchDailySpotPrice, utcDay } from "./spot.js";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Fetches SSB's newest months and stores them. SSB can revise a month after
 * first publishing it, so existing rows are overwritten, not skipped. Two years
 * is 48 rows: cheap enough to ask for every time.
 */
export async function refreshFuelPrices(months = 24): Promise<number> {
  const prices = await fetchSsbFuelPrices(months);
  for (const price of prices) {
    const data = {
      periodEnd: price.periodEnd,
      pricePerUnit: price.pricePerLitre,
      source: "SSB" as const,
      fetchedAt: new Date(),
    };
    await prisma.energyPrice.upsert({
      where: { kind_area_periodStart: { kind: price.kind, area: "NO", periodStart: price.periodStart } },
      create: { kind: price.kind, area: "NO", periodStart: price.periodStart, ...data },
      update: data,
    });
  }
  return prices.length;
}

export interface SpotRefreshOptions {
  /** How far back to fill when an area has no prices yet. */
  backfillDays?: number;
  /** Upper bound on requests per run, so a long backfill is spread over runs. */
  maxRequests?: number;
  now?: Date;
}

/**
 * Fills in daily spot prices per area, from the day after the newest stored
 * one up to tomorrow. Requests go one at a time: the source is a free service
 * and a backfill is not in a hurry.
 */
export async function refreshSpotPrices(options: SpotRefreshOptions = {}): Promise<number> {
  const { backfillDays = 90, maxRequests = 200, now = new Date() } = options;
  const tomorrow = new Date(utcDay(now).getTime() + DAY_MS);
  const earliest = new Date(Math.max(utcDay(now).getTime() - backfillDays * DAY_MS, SPOT_HISTORY_START.getTime()));

  let requests = 0;
  let stored = 0;
  for (const area of PRICE_AREAS) {
    const newest = await prisma.energyPrice.findFirst({
      where: { kind: "ELECTRICITY_SPOT", area },
      orderBy: { periodStart: "desc" },
      select: { periodStart: true },
    });
    let day = newest ? new Date(newest.periodStart.getTime() + DAY_MS) : earliest;

    while (day <= tomorrow && requests < maxRequests) {
      requests++;
      const price = await fetchDailySpotPrice(day, area);
      // Not published yet; later days will not be either.
      if (price === null) break;
      await prisma.energyPrice.upsert({
        where: { kind_area_periodStart: { kind: "ELECTRICITY_SPOT", area, periodStart: day } },
        create: {
          kind: "ELECTRICITY_SPOT",
          area,
          periodStart: day,
          periodEnd: day,
          pricePerUnit: price,
          source: "SPOT",
        },
        update: { pricePerUnit: price, fetchedAt: new Date() },
      });
      stored++;
      day = new Date(day.getTime() + DAY_MS);
    }
  }
  return stored;
}

/** Both sources. One failing does not stop the other. */
export async function refreshAllPrices(log: (message: string) => void = console.log): Promise<void> {
  try {
    log(`Drivstoffpriser fra SSB: ${await refreshFuelPrices()} rader`);
  } catch (error) {
    log(`Kunne ikke hente drivstoffpriser fra SSB: ${(error as Error).message}`);
  }
  try {
    log(`Spotpriser: ${await refreshSpotPrices()} nye dager`);
  } catch (error) {
    log(`Kunne ikke hente spotpriser: ${(error as Error).message}`);
  }
}

const SIX_HOURS = 6 * 60 * 60 * 1000;

/**
 * Runs refreshAllPrices shortly after start and then every six hours, inside
 * the API process. The API runs as a single instance, so there is no second
 * copy to race with. Set PRICE_REFRESH=off to disable it (tests, local dev).
 */
export function startPriceRefresh(log: (message: string) => void): () => void {
  if (process.env.PRICE_REFRESH === "off") return () => {};
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      await refreshAllPrices(log);
    } finally {
      running = false;
    }
  };
  const first = setTimeout(run, 30_000);
  const interval = setInterval(run, SIX_HOURS);
  first.unref();
  interval.unref();
  return () => {
    clearTimeout(first);
    clearInterval(interval);
  };
}
