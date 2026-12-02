import { describe, expect, it } from "vitest";
import type { TripCost } from "@kjorebok/shared";
import { summarizeCosts } from "../src/lib/kjorebokReport.js";

const cost = (amount: number, extra: Partial<TripCost> = {}): TripCost => ({
  amount,
  energyUsed: 1,
  unit: "kWh",
  pricePerUnit: 1,
  final: true,
  verified: true,
  consumptionIsDefault: false,
  ...extra,
});

describe("summarizeCosts", () => {
  it("splits the total into work and private", () => {
    const totals = summarizeCosts([
      { purpose: "WORK", cost: cost(10.1) },
      { purpose: "WORK", cost: cost(20.2) },
      { purpose: "PRIVATE", cost: cost(5) },
    ]);
    expect(totals).toMatchObject({ total: 35.3, work: 30.3, private: 5, tripsWithoutCost: 0 });
  });

  it("counts trips without an estimate instead of treating them as free", () => {
    const totals = summarizeCosts([
      { purpose: "WORK", cost: null },
      { purpose: "PRIVATE", cost: cost(5) },
    ]);
    expect(totals).toMatchObject({ total: 5, tripsWithoutCost: 1 });
  });

  it("is only final and verified when every estimate is", () => {
    const totals = summarizeCosts([
      { purpose: "WORK", cost: cost(1) },
      { purpose: "WORK", cost: cost(1, { final: false }) },
      { purpose: "PRIVATE", cost: cost(1, { verified: false }) },
    ]);
    expect(totals.final).toBe(false);
    expect(totals.verified).toBe(false);
  });
});
