import { describe, expect, it } from "vitest";
import { DEFAULT_CONSUMPTION, consumptionError, defaultConsumption } from "../src/lib/energy.js";

describe("energy", () => {
  it("has no default without an energy type", () => {
    expect(defaultConsumption(null)).toBeNull();
    expect(defaultConsumption("ELECTRIC")).toBe(DEFAULT_CONSUMPTION.ELECTRIC);
  });

  it("accepts a missing consumption for any energy type", () => {
    expect(consumptionError(null, null)).toBeNull();
    expect(consumptionError("PETROL", null)).toBeNull();
  });

  it("requires an energy type before a consumption", () => {
    expect(consumptionError(null, 6)).not.toBeNull();
  });

  it("checks the range in the unit of the energy type", () => {
    expect(consumptionError("PETROL", 6.5)).toBeNull();
    expect(consumptionError("ELECTRIC", 18)).toBeNull();
    // 6.5 is a sensible petrol figure but far too low for kWh/100 km.
    expect(consumptionError("ELECTRIC", 6.5)).toContain("kWh/100 km");
    expect(consumptionError("DIESEL", 45)).toContain("l/100 km");
  });
});
