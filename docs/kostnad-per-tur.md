# Plan: estimert kostnad per tur

Mål: vise hva hver tur har kostet i drivstoff eller strøm, uten at brukeren
registrerer tankinger, ladinger eller kvitteringer. Kostnaden regnes ut fra
data appen allerede har (km, tidspunkt, kjøretøy) og åpne prisdata.

```
kostnad = km × forbruk (justert for årstid) × pris i perioden turen ble kjørt
```

Det eneste brukeren gjør, er å fylle ut bilen én gang, slik som i dag.

## Prinsipper

- **Beregnes ved lesing, lagres ikke.** Samme tankegang som for `processTrack`:
  bedre priser eller forbruk kan rette gamle turer i ettertid.
- **Alltid merket som estimat.** Hvert beløp har en kilde og et flagg for om
  prisen er endelig eller foreløpig, slik `verified` brukes i
  [rates.ts](../apps/api/src/lib/rates.ts).
- **Holdes utenfor den offisielle kjøreboka.** PDF og CSV i
  [kjorebokReport.ts](../apps/api/src/lib/kjorebokReport.ts) er
  dokumentasjon til Skatteetaten. Kostnad vises i appen og eventuelt i en egen,
  tydelig merket seksjon, men endrer ikke tabellen over kjøregodtgjørelse.

## Fase 1 – Energiprofil på kjøretøyet

Utvid `Vehicle` (Prisma, `packages/shared/src/types/vehicle.ts`, ruten
`apps/api/src/routes/vehicles.ts`, siden `apps/web/src/app/vehicles` og
mobilskjemaet):

**Gjort.** Bygget slik:

| Felt | Type | Merknad |
|---|---|---|
| `energyType` | enum `PETROL`, `DIESEL`, `HYBRID`, `ELECTRIC`, valgfri | Uten den vises ingen kostnad |
| `consumption` | Float, valgfri | l/100 km eller kWh/100 km etter `energyType`; `null` betyr standardverdi |

- Standardverdier og gyldige intervaller ligger i
  [energy.ts](../apps/api/src/lib/energy.ts). API-et sender med
  `defaultConsumption`, så web og mobil slipper egne kopier.
- Bytter man `energyType` uten nytt forbruk, nullstilles forbruket, siden liter
  og kWh er ulike enheter.
- `consumptionSource` ble droppet: `null` betyr standard, alt annet er
  brukerens tall. Legges til når Vegvesen-oppslaget kommer.
- `HYBRID` er vanlig hybrid (liter). Ladbar hybrid er utsatt.
- Web har drivstoff og forbruk i skjemaet. Mobil har det i skjemaet for nye
  kjøretøy, og et valg av drivstoff på kortet til eksisterende kjøretøy
  (forbruk redigeres på web).

**Senere i fasen:** oppslag mot Statens vegvesens API for tekniske
kjøretøyopplysninger med registreringsnummeret. Må avklares først:

- Om svaret faktisk inneholder WLTP-forbruk (søk fant bare motor, vekt og mål;
  sjekk Swagger-dokumentasjonen).
- API-nøkkel krever BankID, og en virksomhet trenger rollen «Kjøretøyoppslag» i
  Altinn. For en offentlig app med flere brukere må det avklares om en personlig
  nøkkel holder.
- Grense på 50 000 kall per døgn er rikelig, men svaret bør lagres på kjøretøyet.

## Fase 2 – Prisdata

Ny modell `EnergyPrice`:

| Felt | Merknad |
|---|---|
| `energyType` | `PETROL`, `DIESEL`, `ELECTRICITY_HOME`, `ELECTRICITY_FAST` |
| `area` | Prisområde `NO1`–`NO5` for strøm, `null` for drivstoff |
| `periodStart`, `periodEnd` | Måned for drivstoff, døgn eller måned for strøm |
| `pricePerUnit` | kr per liter eller kWh, inkl. mva |
| `source` | `SSB`, `SPOT`, `MANUAL` |
| `final` | `false` for foreløpige eller anslåtte priser |

Kilder:

1. **Bensin og diesel:** SSBs månedlige snittpriser, tabell 09654 ifølge
   tredjepartskilder (bekreftes på ssb.no). Hentes via SSBs PxWebApi av en jobb
   én gang i uka. SSB publiserer med forsinkelse, så siste kjente måned brukes
   for nyere turer, med `final: false`.
2. **Strøm hjemme:** Spotpris per prisområde og døgn fra hvakosterstrommen.no
   (vilkår for bruk må sjekkes), pluss et fast påslag for nettleie og avgifter
   som innstilling. Månedssnitt holder til å begynne med, siden appen ikke vet
   når bilen ble ladet.
3. **Hurtiglading:** Fast pris per kWh i kode, som `MILEAGE_RATES`, oppdatert
   for hånd. Byttes mot AFIR-data fra det nasjonale tilgangspunktet når det
   finnes.

Brukerinnstillinger (på `User`): `priceArea` (NO1–NO5) og
`fastChargeShare` (0–100 %, standard 20 %).

## Fase 3 – Beregning

Ren funksjon i `apps/api/src/lib/tripCost.ts`, testet som `rates`:

```ts
calculateTripCost(trip, vehicle, prices, settings): TripCost | null
// TripCost = { amount, energyUsed, unit, pricePerUnit, sources, final }
```

- `null` når bilen mangler `energyType` eller turen ikke er en biltur
  (`mode !== CAR`).
- Årstidsfaktor på forbruket, sterkest for elbil (for eksempel +25 % i
  desember–februar), som en konstant tabell til å begynne med.
- Typer i `packages/shared/src/types` slik at web og mobil viser det samme.

## Fase 4 – Visning

- Turdetaljer: «Estimert kostnad: 48 kr».
- Rapportsiden (`apps/web/src/app/rapport`): sum for perioden, fordelt på jobb
  og privat, og for jobbturer **kostnad mot kjøregodtgjørelse** («Godtgjørelse
  265 kr, estimert kostnad 112 kr»). Dette er hovedpoenget med funksjonen.
- Mobil: samme tall i turlisten og ukeoversikten (`packages/shared/src/week.ts`).

## Fase 5 – Senere: faktiske tall uten registrering

- Ladeøkter fra bilens API eller fra laderen hjemme (faktiske kWh og tidspunkt,
  så timepris kan brukes). Avhenger av bilmerke og lader.
- Åpne ladepriser via AFIR når tilgangspunktet er på plass.

## Åpne spørsmål

1. Skal prisområde utledes fra et lagret sted (`Place` merket «Hjem») i stedet
   for å være en innstilling?
2. Skal PHEV være med i første versjon?
3. Skal kostnad være med i CSV-eksporten, eller bare i appen?
