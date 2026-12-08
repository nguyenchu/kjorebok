/**
 * Gratis og Pro, as web and mobile see it. The rules themselves live in the
 * API (apps/api/src/lib/plan.ts), which decides what a user may do; clients
 * only read GET /plan and explain the 402 it sends.
 */

export type PlanName = "FREE" | "PRO";

export interface PlanStatus {
  plan: PlanName;
  /** ISO time Pro lasts until; null when the user has never had Pro. */
  proUntil: string | null;
  /**
   * False while billing is switched off on the server: then every user can
   * do everything, and the limit below is only shown, not applied.
   */
  enforced: boolean;
  tripsThisMonth: number;
  /** Trips a free user may start per month; null for Pro, which has no limit. */
  tripLimit: number | null;
}

/** Error code the API sends with HTTP 402 when a feature needs Pro. */
export const PRO_REQUIRED = "PRO_REQUIRED";
