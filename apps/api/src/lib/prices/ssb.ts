/**
 * Monthly pump prices from Statistics Norway, table 09654 ("Priser på
 * drivstoff"): national averages in kr/l including all taxes. SSB publishes a
 * month a few weeks after it ends, so the newest trips are always ahead of it.
 */

const TABLE_URL = "https://data.ssb.no/api/v0/no/table/09654";

/** SSB's codes for the two products in the table. */
const PRODUCT_CODES = { PETROL: "031", DIESEL: "035" } as const;

export type FuelKind = keyof typeof PRODUCT_CODES;

export interface MonthlyFuelPrice {
  kind: FuelKind;
  /** First day of the month, UTC midnight. */
  periodStart: Date;
  /** Last day of the month, UTC midnight. */
  periodEnd: Date;
  pricePerLitre: number;
}

/** The parts of a json-stat2 response this module reads. */
interface JsonStat2 {
  id: string[];
  size: number[];
  dimension: Record<string, { category: { index: Record<string, number> } }>;
  value: (number | null)[];
}

/** "2026M10" → 1 October 2026 and 31 October 2026, both UTC midnight. */
export function parseSsbMonth(code: string): { start: Date; end: Date } {
  const match = /^(\d{4})M(\d{2})$/.exec(code);
  if (!match) throw new Error(`Uventet månedskode fra SSB: ${code}`);
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  return {
    start: new Date(Date.UTC(year, month, 1)),
    end: new Date(Date.UTC(year, month + 1, 0)),
  };
}

/**
 * Reads a json-stat2 answer from table 09654. Values are laid out row-major in
 * the order of `id`, so the position of each cell is computed from the sizes
 * rather than assuming SSB keeps the current dimension order.
 */
export function parseSsbFuelPrices(data: JsonStat2): MonthlyFuelPrice[] {
  const productDim = data.dimension.PetroleumProd?.category.index;
  const timeDim = data.dimension.Tid?.category.index;
  if (!productDim || !timeDim) throw new Error("SSB-svaret mangler PetroleumProd eller Tid");

  const strides = data.size.map((_, i) => data.size.slice(i + 1).reduce((a, b) => a * b, 1));
  const positionOf = (dimension: string, index: number) => strides[data.id.indexOf(dimension)] * index;

  const prices: MonthlyFuelPrice[] = [];
  for (const [kind, code] of Object.entries(PRODUCT_CODES) as [FuelKind, string][]) {
    const productIndex = productDim[code];
    if (productIndex === undefined) continue;
    for (const [month, timeIndex] of Object.entries(timeDim)) {
      // Any other dimension (ContentsCode) has a single value, so its index is 0.
      const value = data.value[positionOf("PetroleumProd", productIndex) + positionOf("Tid", timeIndex)];
      if (value === null || value === undefined || !Number.isFinite(value)) continue;
      const { start, end } = parseSsbMonth(month);
      prices.push({ kind, periodStart: start, periodEnd: end, pricePerLitre: value });
    }
  }
  return prices;
}

/** The newest `months` months SSB has published, for both products. */
export async function fetchSsbFuelPrices(months: number): Promise<MonthlyFuelPrice[]> {
  const response = await fetch(TABLE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      query: [
        {
          code: "PetroleumProd",
          selection: { filter: "item", values: Object.values(PRODUCT_CODES) },
        },
        { code: "Tid", selection: { filter: "top", values: [String(months)] } },
      ],
      response: { format: "json-stat2" },
    }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`SSB svarte ${response.status}`);
  return parseSsbFuelPrices((await response.json()) as JsonStat2);
}
