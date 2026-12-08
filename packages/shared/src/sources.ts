/**
 * Official sources for the government figures the app shows: statens sats,
 * Skatteetaten's tax-free rate, and Norgespris/strømstøtte. Google Play
 * requires apps that show government information to link the original source
 * and say they do not represent the government, both in the store listing and
 * in the app. The PDF report in the API repeats these URLs inline, since the
 * API cannot load runtime values from this package.
 */
export interface GovernmentSource {
  /** What the source documents, as shown to the user. */
  label: string;
  /** The publishing authority's site, shown next to the label. */
  publisher: string;
  url: string;
}

export const SOURCE_STATE_RATE: GovernmentSource = {
  label: "Statens sats for kjøregodtgjørelse",
  publisher: "regjeringen.no",
  url: "https://www.regjeringen.no/no/dokumenter/saravtale-om-dekning-av-utgifter-til-reise-og-kost-innenlands/id3083006/",
};

export const SOURCE_TAX_FREE_RATE: GovernmentSource = {
  label: "Skattefri sats for bilgodtgjørelse",
  publisher: "Skatteetaten",
  url: "https://www.skatteetaten.no/satser/bilgodtgjorelse-kilometergodtgjorelse/",
};

export const SOURCE_TAX_RETURN: GovernmentSource = {
  label: "Skattemeldingen",
  publisher: "Skatteetaten",
  url: "https://www.skatteetaten.no/person/skatt/skattemelding/",
};

export const SOURCE_ELECTRICITY: GovernmentSource = {
  label: "Norgespris og strømstøtte",
  publisher: "regjeringen.no",
  url: "https://www.regjeringen.no/no/tema/energi/strom/regjeringens-stromtiltak/id2900232/",
};

export const GOVERNMENT_SOURCES: readonly GovernmentSource[] = [
  SOURCE_STATE_RATE,
  SOURCE_TAX_FREE_RATE,
  SOURCE_TAX_RETURN,
  SOURCE_ELECTRICITY,
];

export const GOVERNMENT_DISCLAIMER =
  "Kjørebok er ikke tilknyttet og representerer ikke Skatteetaten, staten eller noen annen offentlig myndighet. " +
  "Satsene er hentet fra kildene under. Sjekk alltid gjeldende satser hos kilden.";
