export type PriceArea = "NO1" | "NO2" | "NO3" | "NO4" | "NO5";

/**
 * How charging at home is paid for. SPOT and NORGESPRIS are the household's
 * own electricity; FIXED and SPOT_MARKUP are a shared charger (borettslag,
 * PlugPay and the like) that bills per kWh.
 */
export type ElectricityPlan = "SPOT" | "NORGESPRIS" | "FIXED" | "SPOT_MARKUP";

/** Wire shape of `GET /settings` and the body of `PATCH /settings`. */
export interface UserSettings {
  /** Strømprisområde for hjemmelading; null means the national average. */
  priceArea: PriceArea | null;
  /** Share of charging done at fast chargers, 0–100. */
  fastChargeShare: number;
  /** SPOT gets strømstøtte; NORGESPRIS pays the fixed state price. */
  electricityPlan: ElectricityPlan;
  /**
   * kr/kWh including mva: the whole price for FIXED, the påslag on top of spot
   * for SPOT_MARKUP. Required for those two plans, ignored otherwise.
   */
  homeChargePrice: number | null;
  /**
   * kr/km the employer pays in kjøregodtgjørelse. Null means statens sats.
   * Only the part up to the skattefrie satsen is tax free.
   */
  employerRate: number | null;
}

export type UpdateUserSettingsDto = Partial<UserSettings>;

export interface PeriodPrice {
  /** YYYY-MM-DD */
  periodStart: string;
  /** YYYY-MM-DD */
  periodEnd: string;
  pricePerUnit: number;
  /** ISO timestamp: when the price was last fetched from its source. */
  fetchedAt: string;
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

/**
 * Estimated energy cost of one trip. Always an estimate: it is computed from
 * distance, the vehicle's consumption and average prices, never from receipts.
 */
export interface TripCost {
  /** kr including mva, rounded to øre. */
  amount: number;
  /** Litres or kWh the trip is estimated to have used. */
  energyUsed: number;
  unit: "l" | "kWh";
  /** kr per unit including mva, after strømstøtte and the fast-charge mix. */
  pricePerUnit: number;
  /**
   * False when a price had to be borrowed from an earlier period because the
   * trip's own month (fuel) or day (spot) is not published yet.
   */
  final: boolean;
  /** False when a hand-kept figure the estimate leans on is not checked. */
  verified: boolean;
  /** True when the vehicle has no consumption of its own. */
  consumptionIsDefault: boolean;
}
