import type { CSSProperties } from "react";
import type { EnergyPrices, PriceArea } from "@kjorebok/shared";
import { describePriceFetch } from "@kjorebok/shared";

/** When the prices behind the cost estimates were fetched, with a warning when they are old. */
export function PriceFetchNote({
  prices,
  fuel,
  electricity,
  area,
  style,
}: {
  prices: EnergyPrices | null;
  fuel: boolean;
  electricity: boolean;
  area?: PriceArea | null;
  style?: CSSProperties;
}) {
  const info = prices && describePriceFetch(prices, { fuel, electricity, area });
  if (!info) return null;
  return (
    <div style={{ color: "var(--text-muted)", fontSize: "0.78rem", lineHeight: 1.6, ...style }}>
      {info.text}
      {info.warning && <div style={{ color: "#b45309", fontWeight: 600 }}>{info.warning}</div>}
    </div>
  );
}
