import type { TripCost } from "@kjorebok/shared";
import { prisma } from "./prisma.js";
import { loadPriceSnapshot } from "./prices/snapshot.js";
import { calculateTripCost, type CostTrip, type CostVehicle } from "./tripCost.js";

export type CostCalculator = (trip: CostTrip, vehicle: CostVehicle | null) => TripCost | null;

const noCost: CostCalculator = () => null;

/**
 * Loads what cost estimates need for a set of trips (the user's settings and
 * every price their dates may touch) once, and returns a calculator to call
 * per trip. Costs are never stored, so better prices fix old trips too.
 */
export async function loadCostCalculator(userId: string, startedAts: Date[]): Promise<CostCalculator> {
  if (startedAts.length === 0) return noCost;

  let from = startedAts[0];
  let to = startedAts[0];
  for (const date of startedAts) {
    if (date < from) from = date;
    if (date > to) to = date;
  }

  const [settings, prices] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { priceArea: true, fastChargeShare: true, electricityPlan: true, homeChargePrice: true },
    }),
    loadPriceSnapshot(from, to),
  ]);
  if (!settings) return noCost;

  return (trip, vehicle) => calculateTripCost(trip, vehicle, settings, prices);
}
