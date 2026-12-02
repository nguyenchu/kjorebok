import { describe, expect, it } from "vitest";
import { formatTripCost } from "./format";

describe("formatTripCost", () => {
  it("keeps the øre under 10 kr, so short trips are not 0 kr", () => {
    expect(formatTripCost(0.33)).toBe("0,33 kr");
    expect(formatTripCost(4.05)).toBe("4,05 kr");
    expect(formatTripCost(0)).toBe("0,00 kr");
  });

  it("rounds to whole kroner from 10 kr", () => {
    expect(formatTripCost(10)).toBe("10 kr");
    expect(formatTripCost(27.4)).toBe("27 kr");
  });
});
