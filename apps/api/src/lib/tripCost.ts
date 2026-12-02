import type { ElectricityPlan, EnergyType, PriceArea, TripCost } from "@kjorebok/shared";
import { DEFAULT_CONSUMPTION } from "./energy.js";
import {
  ELECTRICITY_MVA,
  FAST_CHARGE_PRICES,
  HOME_ELECTRICITY_ADDON,
  NORGESPRIS,
  manualPriceFor,
  stromstotteFor,
} from "./prices/manual.js";
import { PRICE_AREAS } from "./prices/spot.js";

/**
 * Estimated energy cost of a trip: km × consumption × price, with every input
 * coming from data the app already has. Pure, so it can be tested without a
 * database; loadPriceSnapshot (prices/snapshot.ts) supplies the prices.
 * See docs/kostnad-per-tur.md, fase 3.
 */

/** Prices for the period being costed, keyed so lookups need no dates. */
export interface PriceSnapshot {
  /** `${kind}:${YYYY-MM}` → kr/l including all taxes. */
  fuel: Map<string, number>;
  /** `${area}:${YYYY-MM-DD}` → kr/kWh without mva, nettleie and avgifter. */
  spot: Map<string, number>;
}

export interface CostTrip {
  distanceMeters: number;
  startedAt: Date;
  mode: string;
}

export interface CostVehicle {
  energyType: EnergyType | null;
  consumption: number | null;
}

export interface CostSettings {
  priceArea: PriceArea | null;
  fastChargeShare: number;
  electricityPlan: ElectricityPlan;
  /** kr/kWh incl. mva; the price for FIXED, the påslag for SPOT_MARKUP. */
  homeChargePrice: number | null;
}

/**
 * How much more energy a car uses per month than its everyday figure. Cold
 * hurts electric cars most (battery, cabin heating); fuel cars only a little.
 * Round figures, indexed by month 1–12.
 */
const SEASON_FACTOR: Record<"ELECTRIC" | "FUEL", readonly number[]> = {
  //          jan   feb   mar   apr  mai  jun  jul  aug  sep  okt   nov   des
  ELECTRIC: [1.25, 1.25, 1.15, 1.05, 1, 1, 1, 1, 1, 1.05, 1.15, 1.25],
  FUEL: [1.1, 1.1, 1.05, 1, 1, 1, 1, 1, 1, 1, 1.05, 1.1],
};

/** How far back a missing price may be borrowed from. */
const FUEL_FALLBACK_MONTHS = 12;
const SPOT_FALLBACK_DAYS = 31;

const osloParts = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Oslo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** The Norwegian calendar date of an instant: a trip at 00:30 belongs to that day, not the UTC one. */
export function osloDate(instant: Date): { year: number; month: number; day: number } {
  const parts = Object.fromEntries(osloParts.formatToParts(instant).map((p) => [p.type, p.value]));
  return { year: Number(parts.year), month: Number(parts.month), day: Number(parts.day) };
}

const pad = (n: number) => String(n).padStart(2, "0");

function fuelPrice(
  prices: PriceSnapshot,
  kind: "PETROL" | "DIESEL",
  year: number,
  month: number
): { price: number; final: boolean } | null {
  for (let back = 0; back <= FUEL_FALLBACK_MONTHS; back++) {
    const date = new Date(Date.UTC(year, month - 1 - back, 1));
    const price = prices.fuel.get(`${kind}:${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}`);
    if (price !== undefined) return { price, final: back === 0 };
  }
  return null;
}

/** Spot for the area, or the plain average of the areas that day when no area is chosen. */
function spotPrice(
  prices: PriceSnapshot,
  area: PriceArea | null,
  year: number,
  month: number,
  day: number
): { price: number; final: boolean } | null {
  for (let back = 0; back <= SPOT_FALLBACK_DAYS; back++) {
    const date = new Date(Date.UTC(year, month - 1, day - back));
    const key = date.toISOString().slice(0, 10);
    const values = (area ? [area] : PRICE_AREAS)
      .map((a) => prices.spot.get(`${a}:${key}`))
      .filter((v): v is number => v !== undefined);
    if (values.length > 0) {
      return { price: values.reduce((a, b) => a + b, 0) / values.length, final: back === 0 };
    }
  }
  return null;
}

/**
 * kr/kWh including mva for charging at home. On spot, strømstøtte is taken off
 * before nettleie and mva are added, as on a real bill. NO4 pays no mva.
 */
export function homeElectricityPrice(
  spot: number | null,
  settings: Pick<CostSettings, "priceArea" | "electricityPlan" | "homeChargePrice">,
  year: number
): { price: number; verified: boolean } | null {
  const mva = settings.priceArea === "NO4" ? 0 : ELECTRICITY_MVA;

  // A shared charger's own price is what the user actually pays, so it counts
  // as verified: none of the hand-kept national figures are involved.
  if (settings.electricityPlan === "FIXED") {
    return settings.homeChargePrice === null ? null : { price: settings.homeChargePrice, verified: true };
  }
  if (settings.electricityPlan === "SPOT_MARKUP") {
    if (settings.homeChargePrice === null || spot === null) return null;
    return { price: spot * (1 + mva) + settings.homeChargePrice, verified: true };
  }

  const addon = manualPriceFor(HOME_ELECTRICITY_ADDON, year);

  if (settings.electricityPlan === "NORGESPRIS") {
    const norgespris = manualPriceFor(NORGESPRIS, year);
    return {
      price: (norgespris.pricePerKwh + addon.pricePerKwh) * (1 + mva),
      verified: norgespris.verified && addon.verified,
    };
  }

  if (spot === null) return null;
  const support = stromstotteFor(year);
  const afterSupport = spot - support.coverage * Math.max(0, spot - support.threshold);
  return {
    price: (afterSupport + addon.pricePerKwh) * (1 + mva),
    verified: support.verified && addon.verified,
  };
}

const round = (value: number, decimals: number) => {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};

/**
 * Null when there is nothing sensible to say: not a car trip, a vehicle with
 * no energy type, or no price at all for the period.
 */
export function calculateTripCost(
  trip: CostTrip,
  vehicle: CostVehicle | null,
  settings: CostSettings,
  prices: PriceSnapshot
): TripCost | null {
  if (trip.mode !== "CAR" || !vehicle?.energyType || !(trip.distanceMeters > 0)) return null;

  const energyType = vehicle.energyType;
  const { year, month, day } = osloDate(trip.startedAt);
  const electric = energyType === "ELECTRIC";
  const consumption = vehicle.consumption ?? DEFAULT_CONSUMPTION[energyType];
  const season = SEASON_FACTOR[electric ? "ELECTRIC" : "FUEL"][month - 1];
  const energyUsed = (trip.distanceMeters / 1000 / 100) * consumption * season;

  let pricePerUnit: number;
  let final: boolean;
  let verified: boolean;

  if (electric) {
    const spot = spotPrice(prices, settings.priceArea, year, month, day);
    const home = homeElectricityPrice(spot?.price ?? null, settings, year);
    if (!home) return null;
    const fast = manualPriceFor(FAST_CHARGE_PRICES, year);
    const share = Math.min(100, Math.max(0, settings.fastChargeShare)) / 100;
    pricePerUnit = share * fast.pricePerKwh + (1 - share) * home.price;
    // Neither Norgespris nor a fixed price depends on spot, so a missing spot day changes nothing.
    final =
      settings.electricityPlan === "NORGESPRIS" ||
      settings.electricityPlan === "FIXED" ||
      (spot?.final ?? false);
    verified = home.verified && (share === 0 || fast.verified);
  } else {
    // A normal hybrid runs on petrol.
    const fuel = fuelPrice(prices, energyType === "DIESEL" ? "DIESEL" : "PETROL", year, month);
    if (!fuel) return null;
    pricePerUnit = fuel.price;
    final = fuel.final;
    verified = true;
  }

  return {
    amount: round(energyUsed * pricePerUnit, 2),
    energyUsed: round(energyUsed, 2),
    unit: electric ? "kWh" : "l",
    pricePerUnit: round(pricePerUnit, 2),
    final,
    verified,
    consumptionIsDefault: vehicle.consumption === null,
  };
}
