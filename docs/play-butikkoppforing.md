# Kjørebok – Google Play: butikkoppføring og erklæringer

Pakkenavn: `com.nguyenchu.kjorebok`. Språk: norsk (bokmål). Gratis app med abonnement i appen.
Grensene er Plays: tittel 30 tegn, kort beskrivelse 80, full beskrivelse 4000.

## Tittel (30)
Kjørebok: automatisk kjørelogg

## Kort beskrivelse (80)
Registrerer turene dine automatisk. Kjørebok for jobb, skatt og godtgjørelse.

## Full beskrivelse
Kjørebok fører kjøreboken for deg. Appen oppdager når du begynner å kjøre, registrerer turen med rute, start og slutt, og samler alt i en oversikt du kan levere til arbeidsgiver eller bruke i skattemeldingen.

Merk: Kjørebok er ikke tilknyttet og representerer ikke Skatteetaten, staten eller noen annen offentlig myndighet. Satsene i appen er hentet fra offentlige kilder, som er lenket til nederst i beskrivelsen.

AUTOMATISK REGISTRERING
• Turene starter og slutter av seg selv når du kjører
• Fungerer også når appen er lukket
• Bevegelsessensor og kobling til bilen gjør at GPS bare er på når du faktisk kjører
• Start og stopp manuelt når du vil

FOR JOBB, SKATT OG GODTGJØRELSE
• Merk hver tur som jobb eller privat, og legg til kunde og formål
• Kilometerstand ved start og slutt
• Se kjøregodtgjørelse regnet ut fra statens sats, eller satsen arbeidsgiveren din faktisk betaler
• Ruten vises på kart, rullet sammen og glattet slik at støy i GPS-en ikke teller med

FLERE BILER
• Legg inn privatbil, firmabil og yrkesbil
• Elbil og bensin/diesel: se anslått kostnad per tur, også ladekostnad hjemme og på hurtiglader

RAPPORTER
• Kjørebok per måned eller år, filtrert på bil og formål
• Last ned som PDF eller CSV

KILDER FOR SATSER
• Statens sats for kjøregodtgjørelse: Særavtale om dekning av utgifter til reise og kost innenlands, regjeringen.no: https://www.regjeringen.no/no/dokumenter/saravtale-om-dekning-av-utgifter-til-reise-og-kost-innenlands/id3083006/
• Skattefri sats for bilgodtgjørelse: Skatteetaten: https://www.skatteetaten.no/satser/bilgodtgjorelse-kilometergodtgjorelse/
• Om skattemeldingen: Skatteetaten: https://www.skatteetaten.no/person/skatt/skattemelding/
Sjekk alltid gjeldende satser hos kilden. Kjørebok er ikke en offentlig tjeneste og leverer ingenting til Skatteetaten på dine vegne.

PERSONVERN
Posisjonen din brukes bare til å registrere turene dine. Den deles ikke med andre og brukes ikke til annonser. Du kan slette kontoen og alle turene fra appen når som helst.

Kjørebok er laget i Norge av en enkeltperson. Tilbakemeldinger er velkomne.

> Legg til dette avsnittet først når Pro er i salg:
> GRATIS OG PRO
> Gratisversjonen har 20 turer i måneden. Med Pro får du ubegrenset antall turer, automatisk registrering og nedlasting av rapporter.

## Grafikk Play krever
- Ikon 512×512 (finnes: `apps/mobile/assets/android-launcher-icon.png`, sjekk størrelsen)
- Funksjonsgrafikk 1024×500
- Minst 2 skjermbilder av telefon (anbefalt 4–8): turliste, tur med kart, rapport, kjøretøy, sporing

## Erklæring om bakgrunnsposisjon (Policy → Appinnhold)
Appen bruker `ACCESS_BACKGROUND_LOCATION`, og Google ber om en begrunnelse og en kort video.

Begrunnelse (kopier):
> Kjørebok er en digital kjørebok. Kjernefunksjonen er å registrere kjøreturer automatisk når brukeren kjører, uten at brukeren må åpne appen og starte opptak. Da må appen få posisjon i bakgrunnen, også når den er lukket. Posisjonen brukes bare til å lage turen (rute, start, slutt og avstand) i brukerens egen kjørebok. Den deles ikke med tredjepart og brukes ikke til annonser. GPS slås på bare når bevegelsessensoren eller bilens Bluetooth tilsier at brukeren kjører.

Videoen (ca. 30–60 sek) må vise: (1) hvor appen ber om posisjon og forklarer hvorfor, (2) at brukeren velger «Tillat hele tiden», (3) en tur som starter automatisk, (4) turen i listen.

## Andre tillatelser Google kan spørre om
| Tillatelse | Brukes til |
|---|---|
| `FOREGROUND_SERVICE_LOCATION` | Holder registreringen i gang mens en tur pågår (varsel vises) |
| `ACTIVITY_RECOGNITION` | Oppdager at brukeren sitter i bil, så GPS bare er på under kjøring |
| `BLUETOOTH_CONNECT` | Kobler en tur til riktig bil når telefonen kobler til bilens Bluetooth |
| `POST_NOTIFICATIONS` | Varsler om at tur er startet/avsluttet |

## Datasikkerhet
| Data | Samles inn | Deles | Formål | Valgfri |
|---|---|---|---|---|
| Nøyaktig posisjon (også i bakgrunnen) | Ja | Nei | Appfunksjonalitet | Nei, kjernefunksjon |
| Navn og e-post | Ja | Nei | Kontoadministrasjon, appfunksjonalitet | Nei |
| Passord | Ja (lagres hashet) | Nei | Kontoadministrasjon | Nei |
| Turer, adresser, kjøretøy (registreringsnummer) | Ja | Nei | Appfunksjonalitet | Nei |

- Data krypteres under overføring (HTTPS): ja
- Brukeren kan be om sletting: ja (Profil → Slett konto sletter konto og alle turer)
- Ingen annonser, ingen analyse-SDK i appen (kontroller før innsending)

Krav fra Google: en **nettadresse for sletting av konto** må oppgis: https://kjorebok.nguyenchu.com/slett-konto (siden finnes i koden og må være deployet før innsending).

## Innholdsvurdering og målgruppe
- Målgruppe: 18 år og eldre
- Ingen annonser
- Kategori: Verktøy (alternativt Bedrift)
- Kontakt: velg en e-postadresse du vil gi ut offentlig, og personvernerklæring: https://kjorebok.nguyenchu.com/privacy

## Utgivelse
1. Bygg `.aab`: `eas build --platform android --profile production` (produksjonsprofilen er `app-bundle`)
2. Last opp til **Intern testing** først, installer fra Play på egen telefon, og test automatisk registrering
3. Så Produksjon. Første gjennomgang av en app med bakgrunnsposisjon kan ta flere dager.
4. Opplastingsnøkkelen Play forventer har SHA1 `50:4D:82:35:F6:17:4B:1E:7F:98:F4:02:AC:3A:07:AD:69:FF:C7:98`. EAS genererte sin egen nøkkel (`71:68:5D:…`), og bygg signert med den avvises. Derfor må `upload.keystore` legges inn i EAS (se under).
5. Merk: Play App Signing er på for nye apper. Nåværende APK på nettsiden er signert med en annen nøkkel, så Play-versjonen og nedlastet APK kan ikke oppdatere hverandre. Brukere som allerede har APK-en må avinstallere først.

## Automatisk opplasting (GitHub Actions + EAS)
`.github/workflows/android-play.yml` bygger på EAS og sender bygget til **intern testing** (`eas build --auto-submit`, submit-profilen `production` i `apps/mobile/eas.json`). Flytt bygget videre til produksjon i Play Console når det er testet.

Engangsoppsett, gjøres av deg (hemmelighetene skal ikke i repoet):
1. **Opplastingsnøkkel i EAS:** `cd apps/mobile; npx eas-cli credentials -p android` → `production` → *Keystore* → last opp `~/.kjorebok-keys/upload.keystore` med passordet derfra.
2. **Tjenestekonto for Play:** lag en tjenestekonto og en JSON-nøkkel i Google Cloud. Inviter tjenestekontoens e-post i Play Console (*Brukere og tillatelser*) med tilgang til å lage utgivelser for Kjørebok. Last opp JSON-nøkkelen i samme `eas credentials`-meny (*Google Service Account*).
3. **EXPO_TOKEN:** lag et tilgangstoken på expo.dev (*Account settings → Access tokens*) og legg det inn som hemmelighet `EXPO_TOKEN` i GitHub-miljøet `production`.

Ny utgivelse:
1. Øk `version` og `android.versionCode` i `apps/mobile/app.json` (versionCode må være høyere enn alt som er lastet opp til Play), og merge til main.
2. `git tag android-v<versjon>` på main og `git push origin android-v<versjon>`. Workflowen stopper hvis taggen ikke stemmer med `app.json`.
3. Følg bygget på expo.dev. Når det er ferdig, sender EAS det til intern testing.
