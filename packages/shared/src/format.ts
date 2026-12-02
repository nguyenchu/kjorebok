/**
 * kr for one trip's cost estimate. Under 10 kr it keeps the øre, since whole
 * kroner would round most short trips to 0 kr. Above that, whole kroner: øre
 * would claim more precision than an estimate has.
 */
export function formatTripCost(amount: number): string {
  const digits = amount < 10 ? 2 : 0;
  return `${amount.toLocaleString("nb-NO", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })} kr`;
}
