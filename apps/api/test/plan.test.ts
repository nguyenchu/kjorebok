import { describe, expect, it } from "vitest";
import { FREE_TRIPS_PER_MONTH, canStartTrip, isProActive, planOf, startOfOsloMonth } from "../src/lib/plan.js";
import { candidateUserIds, proUntilAfterEvent } from "../src/lib/revenuecat.js";

describe("plan", () => {
  const now = new Date("2026-12-05T12:00:00Z");

  it("treats a future proUntil as Pro and a past or missing one as free", () => {
    expect(isProActive(new Date("2026-12-06T00:00:00Z"), now)).toBe(true);
    expect(isProActive(new Date("2026-12-05T11:59:59Z"), now)).toBe(false);
    expect(isProActive(null, now)).toBe(false);
    expect(planOf(new Date("2027-01-01T00:00:00Z"), now)).toBe("PRO");
  });

  it("limits free users to the monthly trip count", () => {
    expect(canStartTrip("FREE", FREE_TRIPS_PER_MONTH - 1)).toBe(true);
    expect(canStartTrip("FREE", FREE_TRIPS_PER_MONTH)).toBe(false);
    expect(canStartTrip("PRO", 1000)).toBe(true);
  });

  it("starts the month at midnight Oslo time, in winter and summer", () => {
    expect(startOfOsloMonth(now).toISOString()).toBe("2026-11-30T23:00:00.000Z");
    expect(startOfOsloMonth(new Date("2026-07-15T12:00:00Z")).toISOString()).toBe("2026-06-30T22:00:00.000Z");
    // 00:30 on 1 Jan in Oslo is still 31 Dec in UTC, but belongs to January.
    expect(startOfOsloMonth(new Date("2026-12-31T23:30:00Z")).toISOString()).toBe("2026-12-31T23:00:00.000Z");
  });
});

describe("RevenueCat events", () => {
  const now = new Date("2026-12-05T12:00:00Z");
  const later = new Date("2027-01-05T12:00:00Z");

  it("grants Pro until the expiration on purchase and renewal", () => {
    for (const type of ["INITIAL_PURCHASE", "RENEWAL", "UNCANCELLATION"]) {
      expect(proUntilAfterEvent({ type, expiration_at_ms: later.getTime() }, null, now)).toEqual(later);
    }
  });

  it("keeps Pro to the end of the paid period on cancellation", () => {
    expect(proUntilAfterEvent({ type: "CANCELLATION", expiration_at_ms: later.getTime() }, later, now)).toBeUndefined();
  });

  it("ends Pro on expiration, never extending it", () => {
    expect(proUntilAfterEvent({ type: "EXPIRATION", expiration_at_ms: now.getTime() }, later, now)).toEqual(now);
    const earlier = new Date("2026-12-01T00:00:00Z");
    expect(proUntilAfterEvent({ type: "EXPIRATION", expiration_at_ms: now.getTime() }, earlier, now)).toEqual(earlier);
  });

  it("ignores entitlements other than pro and events that change nothing", () => {
    expect(
      proUntilAfterEvent({ type: "RENEWAL", entitlement_ids: ["other"], expiration_at_ms: later.getTime() }, null, now),
    ).toBeUndefined();
    expect(proUntilAfterEvent({ type: "TEST" }, null, now)).toBeUndefined();
  });

  it("treats a purchase without expiration as lifetime", () => {
    expect(proUntilAfterEvent({ type: "NON_RENEWING_PURCHASE" }, null, now)?.getUTCFullYear()).toBe(9999);
  });

  it("looks up users by id and alias, skipping anonymous ids", () => {
    expect(
      candidateUserIds({ type: "RENEWAL", app_user_id: "$RCAnonymousID:abc", aliases: ["u1", "u1", "$RCAnonymousID:x"] }),
    ).toEqual(["u1"]);
  });
});
