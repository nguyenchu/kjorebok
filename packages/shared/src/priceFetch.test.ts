import { describe, expect, it } from "vitest";
import { describePriceFetch } from "./priceFetch";
import type { EnergyPrices, PeriodPrice } from "./types/prices";

const now = new Date("2026-12-25T12:00:00Z");
const fetched = (fetchedAt: string): PeriodPrice => ({
  periodStart: "2026-12-01",
  periodEnd: "2026-12-31",
  pricePerUnit: 20,
  fetchedAt,
});
const today = fetched("2026-12-25T08:00:00Z");

function prices(change: Partial<EnergyPrices> = {}): EnergyPrices {
  const manual = { year: 2026, pricePerKwh: 5, verified: false, note: "" };
  return {
    petrol: today,
    diesel: today,
    spot: { NO1: today, NO2: today, NO3: today, NO4: today, NO5: today },
    fastCharge: manual,
    homeElectricityAddon: manual,
    electricityMva: 0.25,
    sources: { fuel: "", spot: "" },
    ...change,
  };
}
const both = { fuel: true, electricity: true };

describe("describePriceFetch", () => {
  it("gives one date when both kinds were fetched the same day", () => {
    expect(describePriceFetch(prices(), both, now)).toEqual({ text: "Priser hentet 25.12.2026", warning: null });
  });

  it("gives a date per kind when they differ", () => {
    const old = fetched("2026-12-22T08:00:00Z");
    expect(describePriceFetch(prices({ petrol: old, diesel: old }), both, now)?.text).toBe(
      "Priser hentet: drivstoff 22.12.2026, strøm 25.12.2026",
    );
  });

  it("warns after seven days, only about the kind that is old", () => {
    const old = (at: string) => prices({ petrol: fetched(at), diesel: fetched(at) });
    expect(describePriceFetch(old("2026-12-18T12:00:00Z"), both, now)?.warning).toBeNull();
    expect(describePriceFetch(old("2026-12-18T11:59:00Z"), both, now)?.warning).toBe(
      "Prisene på drivstoff er over 7 dager gamle, så anslagene kan være unøyaktige.",
    );
    // Not about a kind the user has no vehicle for.
    expect(describePriceFetch(old("2026-12-01T12:00:00Z"), { fuel: false, electricity: true }, now)?.warning).toBeNull();
  });

  it("uses the chosen price area, or the oldest one without a choice", () => {
    const old = fetched("2026-12-10T08:00:00Z");
    const mixed = prices({ spot: { NO1: today, NO2: today, NO3: today, NO4: old, NO5: null } });
    const electricity = { fuel: false, electricity: true };
    expect(describePriceFetch(mixed, { ...electricity, area: "NO1" }, now)?.text).toBe("Priser hentet 25.12.2026");
    expect(describePriceFetch(mixed, { ...electricity, area: null }, now)?.text).toBe("Priser hentet 10.12.2026");
  });

  it("uses the Norwegian date late in the evening", () => {
    const late = fetched("2026-12-24T23:30:00Z");
    expect(describePriceFetch(prices({ petrol: late, diesel: late }), { fuel: true, electricity: false }, now)?.text).toBe(
      "Priser hentet 25.12.2026",
    );
  });

  it("is null when there is nothing to show", () => {
    expect(describePriceFetch(prices(), { fuel: false, electricity: false }, now)).toBeNull();
    expect(describePriceFetch(prices({ petrol: null, diesel: null }), { fuel: true, electricity: false }, now)).toBeNull();
    // An API from before fetchedAt existed.
    const { fetchedAt: _, ...without } = today;
    const legacy = without as PeriodPrice;
    expect(describePriceFetch(prices({ petrol: legacy, diesel: legacy }), { fuel: true, electricity: false }, now)).toBeNull();
  });
});
