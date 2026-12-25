import type { EnergyPrices, PeriodPrice, PriceArea } from "./types/prices";

/** The API asks for new prices every six hours, so a week without any means something is wrong. */
export const STALE_PRICE_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface PriceFetchInfo {
  /** "Priser hentet 25.12.2026", or one date per kind when they differ. */
  text: string;
  /** Set when a shown price is older than STALE_PRICE_DAYS. */
  warning: string | null;
}

/**
 * Says when the prices behind the cost estimates were last fetched. Only the
 * kinds the user's vehicles need are mentioned. Without a price area the
 * estimate uses every area, so the one fetched longest ago counts. Null when
 * there is nothing to show.
 */
export function describePriceFetch(
  prices: EnergyPrices,
  shown: { fuel: boolean; electricity: boolean; area?: PriceArea | null },
  now: Date = new Date(),
): PriceFetchInfo | null {
  const spot = shown.area ? [prices.spot[shown.area]] : Object.values(prices.spot);
  const kinds = [
    { name: "drivstoff", at: shown.fuel ? oldestFetch([prices.petrol, prices.diesel]) : null },
    { name: "strøm", at: shown.electricity ? oldestFetch(spot) : null },
  ].flatMap(({ name, at }) => (at ? [{ name, at, date: formatDate(at) }] : []));
  if (kinds.length === 0) return null;

  const sameDate = kinds.every((kind) => kind.date === kinds[0].date);
  const stale = kinds.filter((kind) => now.getTime() - kind.at.getTime() > STALE_PRICE_DAYS * DAY_MS);
  return {
    text: sameDate
      ? `Priser hentet ${kinds[0].date}`
      : `Priser hentet: ${kinds.map((kind) => `${kind.name} ${kind.date}`).join(", ")}`,
    warning:
      stale.length > 0
        ? `Prisene på ${stale.map((kind) => kind.name).join(" og ")} er over ${STALE_PRICE_DAYS} dager gamle, så anslagene kan være unøyaktige.`
        : null,
  };
}

function oldestFetch(prices: (PeriodPrice | null)[]): Date | null {
  const times = prices.flatMap((price) => (price?.fetchedAt ? [new Date(price.fetchedAt).getTime()] : []));
  return times.length > 0 ? new Date(Math.min(...times)) : null;
}

function formatDate(date: Date): string {
  return date.toLocaleDateString("nb-NO", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Europe/Oslo",
  });
}
