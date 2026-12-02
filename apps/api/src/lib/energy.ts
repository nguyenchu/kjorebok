import type { EnergyType } from "@kjorebok/shared";

export const ENERGY_TYPES = ["PETROL", "DIESEL", "HYBRID", "ELECTRIC"] as const;

/**
 * Typical real-world consumption, used when the user has not entered their own.
 * l/100 km for fuel, kWh/100 km for ELECTRIC. Deliberately round numbers: they
 * only have to make a cost estimate sensible, and the UI marks them as defaults.
 */
export const DEFAULT_CONSUMPTION: Record<EnergyType, number> = {
  PETROL: 6.5,
  DIESEL: 5.5,
  HYBRID: 4.5,
  ELECTRIC: 18,
};

/** Bounds for user input. Wide enough for vans and small EVs, narrow enough to catch typos. */
export const CONSUMPTION_LIMITS: Record<EnergyType, { min: number; max: number }> = {
  PETROL: { min: 2, max: 30 },
  DIESEL: { min: 2, max: 30 },
  HYBRID: { min: 2, max: 30 },
  ELECTRIC: { min: 8, max: 60 },
};

export function defaultConsumption(energyType: EnergyType | null): number | null {
  return energyType ? DEFAULT_CONSUMPTION[energyType] : null;
}

/** Null when the value fits energyType, otherwise a message for the user. */
export function consumptionError(energyType: EnergyType | null, consumption: number | null): string | null {
  if (consumption === null) return null;
  if (!energyType) return "Velg drivstoff før du oppgir forbruk";
  const { min, max } = CONSUMPTION_LIMITS[energyType];
  if (consumption < min || consumption > max) {
    const unit = energyType === "ELECTRIC" ? "kWh/100 km" : "l/100 km";
    return `Forbruket må være mellom ${min} og ${max} ${unit}`;
  }
  return null;
}
