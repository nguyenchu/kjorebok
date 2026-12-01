export type PriceArea = "NO1" | "NO2" | "NO3" | "NO4" | "NO5";

/** Wire shape of `GET /settings` and the body of `PATCH /settings`. */
export interface UserSettings {
  /** Strømprisområde for hjemmelading; null means the national average. */
  priceArea: PriceArea | null;
  /** Share of charging done at fast chargers, 0–100. */
  fastChargeShare: number;
}

export type UpdateUserSettingsDto = Partial<UserSettings>;

export interface PeriodPrice {
  /** YYYY-MM-DD */
  periodStart: string;
  /** YYYY-MM-DD */
  periodEnd: string;
  pricePerUnit: number;
}

export interface ManualPriceInfo {
  year: number;
  /** kr/kWh */
  pricePerKwh: number;
  verified: boolean;
  note: string;
}

/** Wire shape of `GET /prices`: the newest known price of each kind. */
export interface EnergyPrices {
  /** kr/l incl. all taxes, monthly national average. */
  petrol: PeriodPrice | null;
  diesel: PeriodPrice | null;
  /** kr/kWh without mva, nettleie and avgifter; daily average per area. */
  spot: Record<PriceArea, PeriodPrice | null>;
  /** kr/kWh incl. mva. */
  fastCharge: ManualPriceInfo;
  /** kr/kWh before mva, added to spot for home charging. */
  homeElectricityAddon: ManualPriceInfo;
  /** 0.25; not applied in NO4. */
  electricityMva: number;
  sources: { fuel: string; spot: string };
}
