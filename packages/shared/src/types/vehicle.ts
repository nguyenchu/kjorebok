export type VehicleType = "PRIVATE" | "COMPANY" | "WORK";

/** What the vehicle runs on. HYBRID is an ordinary hybrid, not a plug-in. */
export type EnergyType = "PETROL" | "DIESEL" | "HYBRID" | "ELECTRIC";

export interface Vehicle {
  id: string;
  label: string;
  registration: string;
  type: VehicleType;
  isDefault: boolean;
  energyType: EnergyType | null;
  /** l/100 km for fuel, kWh/100 km for ELECTRIC, as the user entered it. */
  consumption: number | null;
  /**
   * What cost estimates use when `consumption` is null. Sent by the API so the
   * clients can show it without keeping their own copy of the defaults.
   */
  defaultConsumption: number | null;
}

export interface CreateVehicleDto {
  label: string;
  registration: string;
  type?: VehicleType;
  isDefault?: boolean;
  energyType?: EnergyType | null;
  consumption?: number | null;
}

export interface UpdateVehicleDto {
  label?: string;
  registration?: string;
  type?: VehicleType;
  isDefault?: boolean;
  energyType?: EnergyType | null;
  /** Cleared automatically when energyType changes and this is left out. */
  consumption?: number | null;
}
