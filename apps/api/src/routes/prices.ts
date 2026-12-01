import type { FastifyInstance } from "fastify";
import type { EnergyPrices } from "@kjorebok/shared";
import { prisma } from "../lib/prisma.js";
import { ELECTRICITY_MVA, FAST_CHARGE_PRICES, HOME_ELECTRICITY_ADDON, manualPriceFor } from "../lib/prices/manual.js";
import { PRICE_AREAS } from "../lib/prices/spot.js";

/**
 * Public like /rates: the newest price of each kind, so the clients and the
 * marketing site can show what cost estimates are based on. Spot prices come
 * from hvakosterstrommen.no, which asks to be credited where they are shown.
 */
export async function priceRoutes(app: FastifyInstance) {
  app.get("/prices", async (_request, reply) => {
    const newest = (kind: "PETROL" | "DIESEL" | "ELECTRICITY_SPOT", area: string) =>
      prisma.energyPrice.findFirst({
        where: { kind, area },
        orderBy: { periodStart: "desc" },
        select: { periodStart: true, periodEnd: true, pricePerUnit: true },
      });

    const [petrol, diesel, ...spot] = await Promise.all([
      newest("PETROL", "NO"),
      newest("DIESEL", "NO"),
      ...PRICE_AREAS.map((area) => newest("ELECTRICITY_SPOT", area)),
    ]);

    const toPrice = (row: Awaited<ReturnType<typeof newest>>) =>
      row
        ? {
            periodStart: row.periodStart.toISOString().slice(0, 10),
            periodEnd: row.periodEnd.toISOString().slice(0, 10),
            pricePerUnit: row.pricePerUnit,
          }
        : null;

    const year = new Date().getFullYear();
    const body: EnergyPrices = {
      petrol: toPrice(petrol),
      diesel: toPrice(diesel),
      spot: Object.fromEntries(PRICE_AREAS.map((area, i) => [area, toPrice(spot[i])])) as EnergyPrices["spot"],
      fastCharge: manualPriceFor(FAST_CHARGE_PRICES, year),
      homeElectricityAddon: manualPriceFor(HOME_ELECTRICITY_ADDON, year),
      electricityMva: ELECTRICITY_MVA,
      sources: {
        fuel: "SSB, tabell 09654",
        spot: "hvakosterstrommen.no",
      },
    };
    return reply.send(body);
  });
}
