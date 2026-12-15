# Deploy gratis: web på Vercel, API + database på gratisnivå

> Denne guiden er skrevet ut fra koden i repoet (`apps/web`, `apps/api`, `deploy/`).
> Stegene er ikke kjørt ende-til-ende. Prod kjører i dag på egen server med nginx og
> systemd (se [deploy/README.md](../deploy/README.md)); dette er et gratisalternativ.

## Oversikt

Web-appen (Next.js) kan ikke deployes alene. Den snakker med API-et (Fastify + Prisma +
PostgreSQL) via `NEXT_PUBLIC_API_URL`. Du trenger derfor tre deler:

| Del | Forslag (gratisnivå) | Merknad |
|---|---|---|
| Database | [Neon](https://neon.tech) eller [Supabase](https://supabase.com) | Postgres 16-kompatibel |
| API | [Render](https://render.com) web service (eller Fly.io) | Gratisnivået går i dvale etter inaktivitet; første kall kan ta ~30–60 s |
| Web | [Vercel](https://vercel.com) Hobby | Kun til ikke-kommersiell bruk |

Sjekk gjeldende vilkår og grenser hos hver leverandør før du setter opp; de endrer seg.

## 1. Database

1. Opprett et Postgres-prosjekt og kopier tilkoblingsstrengen (`postgresql://…`).
   Bruk gjerne `?sslmode=require` hvis leverandøren krever det.
2. Kjør migreringene mot den fra egen maskin (én gang, og ved nye migreringer):
   ```bash
   corepack pnpm install
   DATABASE_URL="postgresql://…" corepack pnpm --filter @kjorebok/api exec prisma migrate deploy
   ```
   Bruk `migrate deploy` (ikke `migrate dev`) mot en delt database.

## 2. API (Render)

Opprett en **Web Service** fra GitHub-repoet `nguyenchu/kjorebok`:

- **Runtime:** Node 22 (repoet har `.node-version` = 22)
- **Build command:**
  ```bash
  corepack enable && pnpm install --frozen-lockfile && pnpm --filter @kjorebok/api db:generate && pnpm --filter @kjorebok/api build
  ```
- **Start command:** `pnpm --filter @kjorebok/api start`
- **Health check path:** `/api/health` (returnerer `{ "ok": true }`)
- **Miljøvariabler:**

| Variabel | Verdi |
|---|---|
| `DATABASE_URL` | Tilkoblingsstrengen fra steg 1 |
| `JWT_SECRET` | Lang tilfeldig streng (`openssl rand -hex 32`) |
| `JWT_REFRESH_SECRET` | En annen lang tilfeldig streng |
| `API_PREFIX` | `/api` (web-appen forventer dette; samme som i prod) |
| `BILLING_ENFORCED` | `false` (se `apps/api/.env.example`) |

`PORT` settes av Render; API-et leser `process.env.PORT`. Ikke bruk eksempelverdiene fra
`.env.example` som hemmeligheter.

CORS er åpent (`origin: true` i `apps/api/src/index.ts`), så ingen ekstra CORS-oppsett trengs
for å få Vercel-domenet til å fungere. Vurder å stramme det inn senere.

Når tjenesten er oppe: åpne `https://<din-api>.onrender.com/api/health`.

## 3. Web (Vercel)

1. Importer samme GitHub-repo i Vercel.
2. **Root Directory:** `apps/web`. Slå på «Include source files outside of the Root Directory»,
   siden web importerer `@kjorebok/shared` fra `packages/shared` (workspace-pakke).
3. Framework: Next.js (oppdages automatisk). Vercel oppdager pnpm via `pnpm-lock.yaml`.
4. **Miljøvariabel:**

| Variabel | Verdi |
|---|---|
| `NEXT_PUBLIC_API_URL` | `https://<din-api>.onrender.com/api` |

   Uten denne peker web-appen i produksjon mot `https://kjorebok.nguyenchu.com/api`
   (standardverdien i `apps/web/src/lib/config.ts`). `NEXT_PUBLIC_*` bakes inn ved bygg,
   så du må redeploye etter å ha endret den.
5. Valgfritt: `NEXT_PUBLIC_GA_ID` (ellers brukes standard-ID-en i `layout.tsx`, så sett en
   tom eller egen verdi hvis du ikke vil sende statistikk til den) og
   `NEXT_PUBLIC_ANDROID_DOWNLOAD_URL` (ellers peker nedlastingslenken til prod-serveren).
6. Deploy. Prøv `/demo` først; den bruker ikke API-et. Test deretter registrering og innlogging.

## 4. Mobilappen

Mobilappen (Expo) bygges separat via EAS og er ikke en del av denne guiden. Den må
peke på det nye API-et dersom du vil bruke det i stedet for prod.

## Kjente fallgruver

- **Dvale på API-et:** gratis web services våkner langsomt. Første innlogging etter pause kan
  time ut. Vurder en ekstern helsesjekk-ping hvis du skal vise frem appen.
- **Kart:** Leaflet henter fliser fra OpenStreetMap; ingen nøkkel trengs, men følg
  bruksvilkårene ved mye trafikk.
- **Eksisterende deploy-workflow:** `.github/workflows/deploy.yml` deployer til egen server ved
  push til `main`. Den påvirkes ikke av oppsettet over.
- **Hemmeligheter:** legg aldri `JWT_SECRET` eller `DATABASE_URL` i repoet.

## Sjekkliste

- [ ] Database opprettet, `prisma migrate deploy` kjørt
- [ ] API deployet, `/api/health` svarer `{"ok":true}`
- [ ] `NEXT_PUBLIC_API_URL` satt i Vercel, web redeployet
- [ ] Registrering, innlogging og én tur fungerer mot det nye API-et
