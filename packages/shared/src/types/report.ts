import type { MileageAllowance, MileageRate } from "../rates";
import type { TripCost } from "./prices";
import type { TripPurpose } from "./trip";
import type { VehicleType } from "./vehicle";

/**
 * Wire shape of `GET /trips/report` — the same report the CSV and PDF are
 * rendered from. Dates are ISO strings here; the API builds it with `Date`
 * internally and JSON serialization converts them.
 */
export interface KjorebokReportRow {
  /** The trip this row came from, so the report can edit it in place. */
  id: string;
  startedAt: string;
  endedAt: string | null;
  from: string;
  to: string;
  purpose: TripPurpose;
  purposeNote: string | null;
  client: string | null;
  registration: string | null;
  vehicleLabel: string | null;
  odometerStart: number | null;
  odometerEnd: number | null;
  distanceMeters: number;
  allowance: MileageAllowance;
  /** Estimated energy cost; null when it cannot be estimated. Not part of the kjørebok itself. */
  cost: TripCost | null;
}

/** Sums of the estimated energy costs in a report. Shown in the app only, never in the CSV or PDF. */
export interface KjorebokCostTotals {
  /** kr for every trip with an estimate. */
  total: number;
  work: number;
  private: number;
  /** Trips that could not be estimated (no energy type, not by car, no price). */
  tripsWithoutCost: number;
  /** False if any estimate borrowed a price from an earlier period. */
  final: boolean;
  /** False if any estimate leans on an unchecked hand-kept figure. */
  verified: boolean;
}

export interface KjorebokReportTotals {
  tripCount: number;
  workTripCount: number;
  workKm: number;
  privateKm: number;
  gross: number;
  taxFree: number;
  taxable: number;
  /** True if any rate the report leans on is not confirmed against Skatteetaten. */
  unverifiedRate: boolean;
  ratesUsed: MileageRate[];
  /** The user's own kr/km, or null when statens sats is paid. */
  employerRate: number | null;
  /** Trips where the odometer delta disagrees with the tracked distance. */
  odometerMismatches: number;
  /** Work trips with no stated formål — incomplete as godtgjørelse documentation. */
  missingPurpose: number;
  cost: KjorebokCostTotals;
}

export interface KjorebokReportResponse {
  rows: KjorebokReportRow[];
  totals: KjorebokReportTotals;
  periodLabel: string;
  owner: { name: string; email: string };
  vehicle: { label: string; registration: string; type: VehicleType } | null;
  generatedAt: string;
}
