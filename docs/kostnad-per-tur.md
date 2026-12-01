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

**Gjort.** Bygget slik:

Modellen `EnergyPrice` lagrer én pris per type, område og periode
(`@@unique([kind, area, periodStart])`):

| Felt | Merknad |
|---|---|
| `kind` | `PETROL`, `DIESEL`, `ELECTRICITY_SPOT` |
| `area` | `"NO"` for drivstoff, `NO1`–`NO5` for strøm |
| `periodStart`, `periodEnd` | Måned for drivstoff, døgn for strøm |
| `pricePerUnit` | Drivstoff: kr/l inkl. alt. Spot: kr/kWh **uten** mva, nettleie og avgifter |
| `source` | `SSB` eller `SPOT` |

Kilder (alle kontrollert mot de ekte API-ene 2026-12-01):

1. **Bensin og diesel:** SSB tabell 09654 (bekreftet), bensin 95 og
   avgiftspliktig diesel, kr/l, nasjonalt månedssnitt. Hentes via PxWebApi v0
   ([ssb.ts](../apps/api/src/lib/prices/ssb.ts)). De siste 24 månedene hentes
   hver gang og skrives over, siden SSB kan revidere tall. SSB ligger om lag en
   måned bak.
2. **Spotpris:** hvakosterstrommen.no, åpent og gratis, ber om kreditering der
   prisene vises offentlig. Historikk fra 1. desember 2021
   ([spot.ts](../apps/api/src/lib/prices/spot.ts)). Lagres som tidsvektet
   døgnsnitt per område, så både timepriser og 15-minutterspriser blir riktige.
   Fyller fra siste lagrede dag til i morgen, 90 dager tilbake første gang.
3. **Hurtiglading, nettleie og elavgift:** faste anslag i
   [manual.ts](../apps/api/src/lib/prices/manual.ts) med `verified: false`
   (5 kr/kWh hurtiglading, 0,50 kr/kWh påslag hjemme). Mva 25 %, ikke i NO4.

Oppdatering: [refresh.ts](../apps/api/src/lib/prices/refresh.ts) kjører i
API-prosessen 30 sekunder etter oppstart og deretter hver sjette time. Slås av
med `PRICE_REFRESH=off`. Manuelt, også for lengre historikk:

```
pnpm --filter @kjorebok/api prices:refresh --days 400
```

API:

- `GET /prices` (åpen): nyeste pris av hver type og de faste anslagene.
- `GET /settings` og `PATCH /settings`: `priceArea` (NO1–NO5 eller tom for
  landssnitt) og `fastChargeShare` (0–100, standard 20).
- Innstillingene vises på kjøretøysiden på web og mobil når minst ett kjøretøy
  er elbil.

Ikke tatt hensyn til ennå: **Norgespris** (fast strømpris mange husstander har
valgt) og strømstøtte. Begge gjør spotprisen feil for hjemmelading. Det bør bli
et valg i innstillingene i fase 3.

## Fase 3 – Beregning

**Gjort.** Ren funksjon i [tripCost.ts](../apps/api/src/lib/tripCost.ts),
testet i `test/tripCost.test.ts`:

```ts
calculateTripCost(trip, vehicle, settings, prices): TripCost | null
// TripCost = { amount, energyUsed, unit, pricePerUnit, final, verified, consumptionIsDefault }
```

- `null` for turer som ikke er med bil, kjøretøy uten `energyType`, eller når
  ingen pris finnes.
- Turens dato regnes i norsk tid (en tur 00:30 hører til den dagen).
- **Drivstoff:** SSB-pris for turens måned. Mangler den, brukes nyeste måned
  inntil ett år tilbake, og `final` blir `false`. Hybrid regnes som bensin.
- **Strøm hjemme, spot:** dagens spotpris for prisområdet (snittet av
  områdene uten valgt område), minus strømstøtte (90 % over terskelen),
  pluss nettleie og elavgift, pluss mva (ikke NO4). Mangler dagen, brukes
  nærmeste tidligere dag inntil 31 dager tilbake.
- **Strøm hjemme, Norgespris:** fast 40 øre/kWh uten mva, pluss nettleie og
  mva. Trenger ingen spotpris.
- **Hurtiglading** blandes inn etter brukerens andel.
- **Årstidsfaktor** på forbruket: elbil +25 % i desember–februar, +15 % i mars
  og november, +5 % i april og oktober. Drivstoff +10 % om vinteren.
- `verified: false` når et anslag som er lagt inn for hånd og ikke kontrollert,
  inngår (nettleie, hurtiglading, Norgespris, terskelen for strømstøtte).

[snapshot.ts](../apps/api/src/lib/prices/snapshot.ts) henter alle prisene en
periode trenger i to spørringer, så en rapport med mange turer ikke spør per
tur.

Brukeren kan velge strømavtale (`electricityPlan`: `SPOT` eller `NORGESPRIS`)
i innstillingene for strømpris på web og mobil.

Kjente forenklinger: strømstøtte regnes mot døgnsnittet, ikke time for time,
så den blir litt for lav på dager med høye topper. Norgespris brukes også for
turer før ordningen startet 1.10.2025.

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
