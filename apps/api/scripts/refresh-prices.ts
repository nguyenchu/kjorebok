/**
 * Fetches fuel and electricity prices now, the same work the API does every
 * six hours. Useful after a deploy, or to backfill spot prices further back
 * than the default 90 days.
 *
 * Usage:
 *   pnpm --filter @kjorebok/api prices:refresh [--days <n>] [--max <n>]
 *
 * --days  how far back to fill areas that have no spot prices yet (default 90)
 * --max   upper bound on spot requests in this run (default 2000)
 */
import { prisma } from "../src/lib/prisma.js";
import { refreshFuelPrices, refreshSpotPrices } from "../src/lib/prices/refresh.js";

function numberArg(name: string, fallback: number): number {
  const index = process.argv.indexOf(name);
  if (index === -1) return fallback;
  const value = Number(process.argv[index + 1]);
  if (!Number.isInteger(value) || value < 0) throw new Error(`${name} må være et heltall`);
  return value;
}

const backfillDays = numberArg("--days", 90);
const maxRequests = numberArg("--max", 2000);

try {
  console.log(`Drivstoffpriser fra SSB: ${await refreshFuelPrices()} rader`);
  console.log(`Spotpriser: ${await refreshSpotPrices({ backfillDays, maxRequests })} nye dager`);
} finally {
  await prisma.$disconnect();
}
