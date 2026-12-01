import { describe, expect, it } from "vitest";
import { type CostSettings, type PriceSnapshot, calculateTripCost, osloDate } from "../src/lib/tripCost.js";

const prices = (fuel: Record<string, number> = {}, spot: Record<string, number> = {}): PriceSnapshot => ({
  fuel: new Map(Object.entries(fuel)),
  spot: new Map(Object.entries(spot)),
});

const spotSettings: CostSettings = {
  priceArea: "NO1",
  fastChargeShare: 0,
  electricityPlan: "SPOT",
  homeChargePrice: null,
};

/** 100 km on a summer day, so the season factor is 1. */
const june = { distanceMeters: 100_000, startedAt: new Date("2026-06-15T08:00:00Z"), mode: "CAR" };

describe("osloDate", () => {
  it("uses the Norwegian date, not the UTC one", () => {
    // 22:30 UTC on 30 June is 00:30 on 1 July in Oslo (summer time).
    expect(osloDate(new Date("2026-06-30T22:30:00Z"))).toEqual({ year: 2026, month: 7, day: 1 });
  });
});

describe("calculateTripCost – fuel", () => {
  it("uses the default consumption when the vehicle has none", () => {
    const cost = calculateTripCost(
      june,
      { energyType: "PETROL", consumption: null },
      spotSettings,
      prices({ "PETROL:2026-06": 20 })
    );
    // 100 km × 6.5 l/100 km × 20 kr/l
    expect(cost).toMatchObject({ amount: 130, energyUsed: 6.5, unit: "l", final: true, consumptionIsDefault: true });
  });

  it("uses more fuel in winter", () => {
    const cost = calculateTripCost(
      { ...june, startedAt: new Date("2026-01-15T08:00:00Z") },
      { energyType: "DIESEL", consumption: 5 },
      spotSettings,
      prices({ "DIESEL:2026-01": 27 })
    );
    // 5 l × 1.1 = 5.5 l at 27 kr/l
    expect(cost?.energyUsed).toBeCloseTo(5.5);
    expect(cost?.amount).toBeCloseTo(148.5);
  });

  it("borrows the newest earlier month and says so", () => {
    const cost = calculateTripCost(
      june,
      { energyType: "HYBRID", consumption: 4 },
      spotSettings,
      prices({ "PETROL:2026-04": 22 })
    );
    expect(cost).toMatchObject({ pricePerUnit: 22, final: false });
  });

  it("gives up when no month within a year has a price", () => {
    const cost = calculateTripCost(
      june,
      { energyType: "PETROL", consumption: 6 },
      spotSettings,
      prices({ "PETROL:2025-01": 22 })
    );
    expect(cost).toBeNull();
  });
});

describe("calculateTripCost – electric", () => {
  const ev = { energyType: "ELECTRIC" as const, consumption: 20 };

  it("takes strømstøtte off spot, then adds nettleie and mva", () => {
    const cost = calculateTripCost(june, ev, spotSettings, prices({}, { "NO1:2026-06-15": 1.0 }));
    // Support 0.9 × (1.00 − 0.77) = 0.207; (0.793 + 0.50) × 1.25 = 1.61625 kr/kWh; 20 kWh.
    expect(cost?.pricePerUnit).toBeCloseTo(1.62, 2);
    expect(cost?.amount).toBeCloseTo(32.33, 1);
    expect(cost).toMatchObject({ unit: "kWh", final: true, verified: false });
  });

  it("charges no mva in NO4", () => {
    const cost = calculateTripCost(
      june,
      ev,
      { ...spotSettings, priceArea: "NO4" },
      prices({}, { "NO4:2026-06-15": 0.5 })
    );
    // Below the threshold, so no support: 0.5 + 0.5 = 1 kr/kWh.
    expect(cost?.amount).toBeCloseTo(20);
  });

  it("uses Norgespris without needing a spot price", () => {
    const cost = calculateTripCost(june, ev, { ...spotSettings, electricityPlan: "NORGESPRIS" }, prices());
    // (0.40 + 0.50) × 1.25 = 1.125 kr/kWh
    expect(cost?.amount).toBeCloseTo(22.5);
    expect(cost?.final).toBe(true);
  });

  it("mixes in fast charging by the user's share", () => {
    const cost = calculateTripCost(
      june,
      ev,
      { ...spotSettings, fastChargeShare: 100 },
      prices({}, { "NO1:2026-06-15": 1.0 })
    );
    expect(cost?.pricePerUnit).toBe(5);
    expect(cost?.amount).toBe(100);
  });

  it("averages the areas when the user has not chosen one", () => {
    const cost = calculateTripCost(
      june,
      ev,
      { ...spotSettings, priceArea: null },
      prices({}, { "NO1:2026-06-15": 0.6, "NO2:2026-06-15": 0.2 })
    );
    // Average 0.4, below the threshold: (0.4 + 0.5) × 1.25 = 1.125
    expect(cost?.amount).toBeCloseTo(22.5);
  });

  it("uses a shared charger's fixed price as it is", () => {
    const cost = calculateTripCost(
      june,
      ev,
      { ...spotSettings, electricityPlan: "FIXED", homeChargePrice: 3.5 },
      prices()
    );
    // 20 kWh × 3.50 kr; no nettleie, mva or strømstøtte on top, and no spot needed.
    expect(cost).toMatchObject({ amount: 70, pricePerUnit: 3.5, final: true, verified: true });
  });

  it("adds a shared charger's påslag to spot with mva, without strømstøtte", () => {
    const cost = calculateTripCost(
      june,
      ev,
      { ...spotSettings, electricityPlan: "SPOT_MARKUP", homeChargePrice: 0.5 },
      prices({}, { "NO1:2026-06-15": 2.0 })
    );
    // 2.00 × 1.25 + 0.50 = 3.00 kr/kWh, even though 2 kr is far above the strømstøtte threshold.
    expect(cost?.pricePerUnit).toBe(3);
    expect(cost?.amount).toBe(60);
  });

  it("has no estimate for a shared-charger plan without a price", () => {
    expect(
      calculateTripCost(june, ev, { ...spotSettings, electricityPlan: "FIXED" }, prices())
    ).toBeNull();
  });

  it("borrows an earlier day when the trip's day has no spot price", () => {
    const cost = calculateTripCost(june, ev, spotSettings, prices({}, { "NO1:2026-06-10": 0.5 }));
    expect(cost?.final).toBe(false);
  });
});

describe("calculateTripCost – nothing to say", () => {
  it("ignores trips that are not by car", () => {
    expect(
      calculateTripCost({ ...june, mode: "CYCLE" }, { energyType: "PETROL", consumption: 6 }, spotSettings, prices({ "PETROL:2026-06": 20 }))
    ).toBeNull();
  });

  it("needs a vehicle with an energy type", () => {
    expect(calculateTripCost(june, null, spotSettings, prices())).toBeNull();
    expect(calculateTripCost(june, { energyType: null, consumption: null }, spotSettings, prices())).toBeNull();
  });
});
