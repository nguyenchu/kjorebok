import { prisma } from "../prisma.js";
import type { PriceSnapshot } from "../tripCost.js";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Every stored price calculateTripCost may need for trips between `from` and
 * `to`, in one query per kind. The window reaches back as far as the cost
 * calculation may borrow a missing price (a year for fuel, a month for spot),
 * plus a day of slack for the Oslo/UTC difference.
 */
export async function loadPriceSnapshot(from: Date, to: Date): Promise<PriceSnapshot> {
  const fuelFrom = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() - 12, 1));
  const spotFrom = new Date(from.getTime() - 32 * DAY_MS);
  const until = new Date(to.getTime() + DAY_MS);

  const [fuelRows, spotRows] = await Promise.all([
    prisma.energyPrice.findMany({
      where: { kind: { in: ["PETROL", "DIESEL"] }, periodStart: { gte: fuelFrom, lte: until } },
      select: { kind: true, periodStart: true, pricePerUnit: true },
    }),
    prisma.energyPrice.findMany({
      where: { kind: "ELECTRICITY_SPOT", periodStart: { gte: spotFrom, lte: until } },
      select: { area: true, periodStart: true, pricePerUnit: true },
    }),
  ]);

  return {
    fuel: new Map(fuelRows.map((r) => [`${r.kind}:${r.periodStart.toISOString().slice(0, 7)}`, r.pricePerUnit])),
    spot: new Map(spotRows.map((r) => [`${r.area}:${r.periodStart.toISOString().slice(0, 10)}`, r.pricePerUnit])),
  };
}
