import { describe, expect, it } from "vitest";
import { calculateAllowance } from "../src/lib/rates.js";

describe("calculateAllowance", () => {
  it("pays statens sats when no employer rate is set", () => {
    // 2026: statens sats 5,30, skattefritt 3,50.
    const allowance = calculateAllowance(100_000, 2026);
    expect(allowance).toMatchObject({ km: 100, paidRate: 5.3, gross: 530, taxFree: 350, taxable: 180 });
  });

  it("leaves nothing taxable when the employer pays the skattefrie satsen", () => {
    const allowance = calculateAllowance(100_000, 2026, 3.5);
    expect(allowance).toMatchObject({ paidRate: 3.5, gross: 350, taxFree: 350, taxable: 0 });
  });

  it("caps the tax-free part at the skattefrie satsen for a lower rate", () => {
    const allowance = calculateAllowance(100_000, 2026, 3);
    expect(allowance).toMatchObject({ gross: 300, taxFree: 300, taxable: 0 });
  });

  it("taxes only what is above the skattefrie satsen for a higher rate", () => {
    const allowance = calculateAllowance(100_000, 2026, 4.5);
    expect(allowance).toMatchObject({ gross: 450, taxFree: 350, taxable: 100 });
  });
});
