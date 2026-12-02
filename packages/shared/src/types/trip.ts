import type { Place } from "./place";
import type { Vehicle } from "./vehicle";
import type { TripCost } from "./prices";

export type TripStatus = "ACTIVE" | "COMPLETED";
export type TripPurpose = "PRIVATE" | "WORK";
export type TripMode = "WALK" | "CYCLE" | "EBIKE" | "CAR" | "OTHER";

export interface GpsPoint {
  lat: number;
  lng: number;
  speed: number; // m/s
  heading: number; // degrees
  accuracy: number; // meters
  timestamp: string; // ISO 8601
}

export interface Trip {
  id: string;
  userId: string;
  status: TripStatus;
  startedAt: string;
  endedAt: string | null;
  distanceMeters: number;
  startAddress: string | null;
  endAddress: string | null;
  /** Name of a shop, business or landmark at the start, looked up after the trip. */
  startPoi: string | null;
  endPoi: string | null;
  startLat: number | null;
  startLng: number | null;
  endLat: number | null;
  endLng: number | null;
  startPlace: Place | null;
  endPlace: Place | null;
  purpose: TripPurpose;
  /** Fritekst formål, påkrevd dokumentasjon for yrkeskjøring. */
  purposeNote: string | null;
  /** Oppdragsgiver eller hvem som ble besøkt. */
  client: string | null;
  mode: TripMode;
  vehicle: Vehicle | null;
  odometerStart: number | null;
  odometerEnd: number | null;
  /**
   * Smoothed line once the trip is processed, raw fixes while it is running.
   * Its length is not the number of fixes; see pointCount.
   */
  route: GpsPoint[];
  /** Straight lines between every fix, before the track was processed. */
  rawDistanceMeters: number | null;
  maxSpeedKmh: number | null;
  avgMovingSpeedKmh: number | null;
  movingSeconds: number | null;
  stoppedSeconds: number | null;
  /** Number of GPS fixes recorded. */
  pointCount: number | null;
  /** Only on a single processed trip. */
  stops?: TripStop[] | null;
  /** Estimated energy cost; null for trips not by car or vehicles without an energy type. */
  cost: TripCost | null;
  createdAt: string;
  updatedAt: string;
}

export interface TripStop {
  start: string;
  end: string;
  seconds: number;
  lat: number;
  lng: number;
}

export interface CreateTripDto {
  startPoint: GpsPoint;
  startAddress?: string | null;
}

export interface AddRoutePointDto {
  point: GpsPoint;
}

export interface AddRouteBatchDto {
  points: GpsPoint[];
}

export interface CompleteTripDto {
  endPoint: GpsPoint;
  endAddress?: string | null;
}

export type TripSummary = Omit<Trip, "route">;

export interface UpdateTripDto {
  purpose?: TripPurpose;
  purposeNote?: string | null;
  client?: string | null;
  mode?: TripMode;
  vehicleId?: string | null;
  odometerStart?: number | null;
  odometerEnd?: number | null;
}
