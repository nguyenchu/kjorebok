import { describe, expect, it } from "vitest";
import { toPeriodPrice } from "../src/lib/prices/periodPrice.js";
import { parseSsbFuelPrices, parseSsbMonth } from "../src/lib/prices/ssb.js";
import { averageSpotPrice } from "../src/lib/prices/spot.js";

/** Trimmed copy of a real answer from SSB table 09654 (fetched 2026-12-01). */
const ssbResponse = {
  id: ["PetroleumProd", "ContentsCode", "Tid"],
  size: [2, 1, 3],
  dimension: {
    PetroleumProd: { category: { index: { "031": 0, "035": 1 } } },
    ContentsCode: { category: { index: { Priser: 0 } } },
    Tid: { category: { index: { "2026M08": 0, "2026M09": 1, "2026M10": 2 } } },
  },
  value: [19.42, 26.18, 25.67, 21.48, 27.52, 27.26],
};

describe("SSB fuel prices", () => {
  it("turns a month code into the first and last day of the month", () => {
    const { start, end } = parseSsbMonth("2026M02");
    expect(start.toISOString()).toBe("2026-02-01T00:00:00.000Z");
    expect(end.toISOString()).toBe("2026-02-28T00:00:00.000Z");
  });

  it("rejects codes it does not understand", () => {
    expect(() => parseSsbMonth("2026K4")).toThrow();
  });

  it("reads petrol and diesel for each month", () => {
    const prices = parseSsbFuelPrices(ssbResponse);
    expect(prices).toHaveLength(6);
    const september = (kind: string) =>
      prices.find((p) => p.kind === kind && p.periodStart.toISOString().startsWith("2026-09"));
    expect(september("PETROL")?.pricePerLitre).toBe(26.18);
    expect(september("DIESEL")?.pricePerLitre).toBe(27.52);
  });

  it("finds the right cell when SSB reorders the dimensions", () => {
    const reordered = {
      ...ssbResponse,
      id: ["Tid", "ContentsCode", "PetroleumProd"],
      size: [3, 1, 2],
      value: [19.42, 21.48, 26.18, 27.52, 25.67, 27.26],
    };
    const october = parseSsbFuelPrices(reordered).find(
      (p) => p.kind === "DIESEL" && p.periodStart.toISOString().startsWith("2026-10")
    );
    expect(october?.pricePerLitre).toBe(27.26);
  });

  it("skips months without a value", () => {
    const prices = parseSsbFuelPrices({ ...ssbResponse, value: [null, 26.18, 25.67, 21.48, 27.52, 27.26] });
    expect(prices).toHaveLength(5);
  });
});

describe("period price on the wire", () => {
  it("sends whole dates for the period and the full time it was fetched", () => {
    expect(
      toPeriodPrice({
        periodStart: new Date("2026-11-01T00:00:00.000Z"),
        periodEnd: new Date("2026-11-30T00:00:00.000Z"),
        pricePerUnit: 23.4,
        fetchedAt: new Date("2026-12-25T08:15:00.000Z"),
      })
    ).toEqual({
      periodStart: "2026-11-01",
      periodEnd: "2026-11-30",
      pricePerUnit: 23.4,
      fetchedAt: "2026-12-25T08:15:00.000Z",
    });
  });

  it("stays null when no price is stored", () => {
    expect(toPeriodPrice(null)).toBeNull();
  });
});

describe("spot price average", () => {
  const hour = (h: number, price: number) => ({
    NOK_per_kWh: price,
    time_start: `2026-11-30T${String(h).padStart(2, "0")}:00:00+01:00`,
    time_end: `2026-11-30T${String(h + 1).padStart(2, "0")}:00:00+01:00`,
  });

  it("averages equal intervals", () => {
    expect(averageSpotPrice([hour(0, 1), hour(1, 3)])).toBe(2);
  });

  it("weights intervals by their length", () => {
    const quarter = {
      NOK_per_kWh: 5,
      time_start: "2026-11-30T02:00:00+01:00",
      time_end: "2026-11-30T02:15:00+01:00",
    };
    // One hour at 1 kr and fifteen minutes at 5 kr: (60·1 + 15·5) / 75 = 1.8.
    expect(averageSpotPrice([hour(0, 1), quarter])).toBeCloseTo(1.8);
  });

  it("returns null for an empty day", () => {
    expect(averageSpotPrice([])).toBeNull();
  });
});
