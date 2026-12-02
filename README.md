# BoxLens — Container Compliance &amp; Port Intelligence

BoxLens is an enterprise container-compliance &amp; port-intelligence product for
the shipping supply chain — forwarders, shippers, agents, terminals, depots and
hauliers — that helps avoid rejected gate-ins, weight errors, EDI exceptions and
surprise delays by unifying open industry data behind one clean product.

The live site is a **Vite + TypeScript SPA** (`app/`) with a **serverless API**
(`api/v1/`) and a pure-TypeScript core library ([`packages/core`](packages/core)).
It is **not** a single-file demo: it has a real build step, makes **live external
calls** to six keyless data providers, and ships **457 automated tests**
(235 app/api + 222 core). Total recurring cost: **$0** on free tiers.

> ⚠ **Legal positioning.** BoxLens assists with data and calculations only. It
> does **not** certify a VGM, does not replace the shipper's legal responsibility
> under SOLAS VI/2, and must never present estimates or missing data as official
> facts. Disclaimers appear in the UI, PDFs and API docs.

---

## What's live on the deployed site

| URL | What |
| --- | --- |
| `https://boxlens.vercel.app/` | Marketing landing — `boxlens-features.html`, a scroll-snap tour of every capability. |
| `https://boxlens.vercel.app/dashboards` | The SPA. Eight dashboards + Container/VGM/Route tools + **Trade Tools** (`#/tools`). |
| `https://boxlens.vercel.app/#/tools` | Directly loadable from the root domain (a head script routes hash-app URLs into the SPA). |
| `https://boxlens.vercel.app/api/v1/validate/{container}` | **Public read-only ISO 6346 validator** — free, CORS-enabled, no key. |
| `https://boxlens.vercel.app/api/v1/health` | Platform health + free-tier budget snapshot. |
| `https://boxlens.vercel.app/api/v1/ports/search?q=` | UN/LOCODE seaport search. |
| `https://boxlens.vercel.app/api/v1/dashboards/{id}` | Full widget payload for a dashboard. |

---

## Honesty-first provenance (the core differentiator)

Every number on every widget carries a **data-class badge** — `LIVE`, `DAILY`,
`ANNUAL`, `ESTIMATE`, `SAMPLE`, or `UNAVAILABLE` — plus its **source** and
**age**. Every external call goes through a quota manager + cache + circuit
breaker; every failure degrades to a stale value or an explicit `UNAVAILABLE`,
never an empty chart or a fabricated figure.

On money-sensitive figures the provenance is explicit in the UI:

- **MFN tariffs / duties** — labelled *"Indicative MFN … as of 2024, source: WTO
  MFN applied rates"* + the per-market official schedule to confirm against
  (HTSUS / TARIC / China Customs / Japan Customs).
- **Demurrage &amp; detention (8 carriers)** — a prominent `INDICATIVE` banner +
  result stamp: *"curated 2024 public schedule; confirm the live carrier tariff
  before quoting."* Free time depends on contracts, so it is never presented as
  authoritative.
- **EU ETS / CII / canal fees** — carry a source + *"indicative 2024 tariff"*
  warning (SCA/ACP circulars).
- **WPI port data** — labelled *"NGA Publication 150, World Port Index (2019
  edition)"* next to port depths, because depth gets used for berthing decisions.
- **BIC Codes / BoxTech** — a **curated subset** of the public register
  (`bic-boxtech.org`), not a scraper. No scraping automation; provider terms
  respected; attribution shown in UI and exports.
- **VERMAS EDIFACT / ISO 17712 / UCP 600** — validated against published worked
  examples. The ISO 6346 algorithm is anchored to `CSQU3054383` (the Wikipedia
  worked example, check digit 3) via a golden test that runs on every CI build
  and on page load.

---

## Core package (`packages/core`)

Pure-TypeScript, strict, DOM-free, fully tested (222 tests).

| Module | Exports | Notes |
| --- | --- | --- |
| `iso6346` | `checkDigit`, `validate`, `normalize`, `suggestCorrected`, `LETTER_VALUES`, `GOLDEN`, `runGoldenTests` | Authoritative ISO 6346 algorithm; `CSQU3054383` golden test. |
| `vgm` | `computeMethod2`, `checkLimits`, `evaluate` | SOLAS VI/2 Method 2: tare + cargo, max-gross / max-payload checks. |
| `vgmx` | VERMAS EDIFACT build/parse, tank hydrostatic | VERMAS fixture `CSQU3054383`. |
| `container` | `cbm`, `palletFit`, `cartonFit`, `volumetricWeight`, `maxPayloadCalc`, `CONTAINER_DIMS` | Container capacity &amp; pallet fit. |
| `trade` | `tariffFor`, `demurrageCalc`, `claimsLimit`, `bafCalc`, `INCOTERMS_2020`, `CARRIER_FREE_TIME`, `CLAIMS_REGIMES` | Tariff, demurrage, claims, BAF, Incoterms 2020. |
| `seaway` | `seaway` | SCA/ACP canal tolls + transit. |
| `rules` | `RULES`, `evaluate` | Compliance engine: pass/warn/fail/nodata. |
| `geo` | `haversine` | Great-circle distance. |
| `congestion` | `score` | Port congestion 0–100. |
| `provenance` | `qualityBadgeParts`, `provenanceClass`, `QUALITY_STATES` | ok/partial/missing/stale/conflict. |

```bash
cd packages/core
npm install
npm test            # vitest — 222 tests
npm run typecheck   # tsc --noEmit (strict)
npm run build       # esbuild -> dist/boxlens-core.umd.js (window.BoxLensCore)
```

---

## The product surface

### Eight dashboards (`/dashboards`)
Executive, Compliance, Port Weather &amp; Operational Risk, Chokepoints &amp;
Disruptions, Trade &amp; Port Context, Cost &amp; Currency, Vessel Activity (AIS),
Platform Health — each a lazy-loaded chunk, each widget badged with source + age.

### Container / VGM / Route tools (`/dashboards#/vgm`)
ISO 6346 check-digit validation + owner/BoxTech lookup, VGM Method 2 (draft
declaration, never certified), ISO 17712 seal check, ACEP, reefer setpoint,
VERMAS EDIFACT, ECA, route comparison + ETA + carbon.

### Trade Tools (`/dashboards#/tools`) — ten standalone calculators
1. Shipping Documents Generator · 2. HS Code + Tariff Lookup · 3. Incoterms 2020
Risk Matrix · 4. Demurrage &amp; Detention · 5. Cargo Claims Limit · 6. Bunker + BAF
Calculator · 7. Letter of Credit Checker (UCP 600) · 8. Carrier Tracking
Aggregator · 9. DG Compatibility Checker (IMDG) · 10. Pallet &amp; Packaging Wizard.

Key fields (shipper, country, port, currency, Incoterms, carrier, HS) autocomplete
as you type. All client-side, all offline-capable.

### Public read-only API (`/api/v1`)
- `GET /api/v1/validate/{container}` — ISO 6346 check-digit validation, CORS `*`,
  5-min cache. Returns `{ valid, checkDigit, expected, suggested, errors }`.
  Embeddable in forwarder websites.
- `GET /api/v1/health`, `/api/v1/ports/search`, `/api/v1/dashboards/{id}`.

### Data sources (six keyless + embedded)
Open-Meteo Marine (DAILY), NASA EONET (LIVE), USGS earthquakes (LIVE),
Frankfurter/ECB FX (DAILY), Nager.Date holidays (DAILY), World Bank (ANNUAL),
NGA World Port Index (ANNUAL, embedded, **5,410 ports**). AIS (aisstream.io) and
Overpass stay `UNAVAILABLE` without a key + cron — shown honestly, not faked.

---

## PWA, SEO &amp; analytics

- **PWA / offline**: a `manifest.webmanifest` + a conservative **service worker**
  (`/sw.js`) precache the app shell. Network-first for navigation (online users
  always see the latest deploy), stale-while-revalidate for hashed assets. The
  "offline" claim is now backed by a real SW, so yard/gate staff can install it
  on a phone.
- **SEO / Open Graph**: dynamic-friendly `<title>`/`<meta description>` + OG/Twitter
  cards on both the marketing landing and the SPA, so sharing a tool or dashboard
  produces a rich preview.
- **Privacy-friendly analytics**: [Plausible](https://plausible.io) (GDPR-compliant,
  cookieless) is wired but **opt-in** — set `VITE_PLAUSIBLE_DOMAIN` at build time
  to enable; it is a no-op otherwise. No GA, no third-party trackers by default.

---

## Run locally, test, build

```bash
npm install
npm run dev          # Vite dev server
npm run typecheck    # tsc strict — app + api
npm test             # vitest — 235 app/api tests
npm --prefix packages/core test   # 222 core tests
npm run ci           # lint + typecheck + test + build
npm run build        # Vite -> app/dist (served at /dashboards)
```

457 tests total (235 app/api + 222 core). The ISO 6346 golden test
(`CSQU3054383`) runs in the core suite on every push.

---

## Deploy

The app is a Vite SPA + Vercel serverless functions; **Vercel is the primary
host** (`vercel.json` rewrites `/` → `boxlens-features.html`, `/dashboards` → the
SPA, `/assets/*` → built assets).

```bash
npx vercel --prod --token $VERCEL_TOKEN
```

GitHub Pages (`.github/workflows/deploy-pages.yml`, `VITE_BASE=/boxlens/`),
Netlify (`netlify.toml`), and Surge are also configured via `deploy.sh`.

---

## CI

`.github/workflows/ci.yml` runs two jobs on every PR and push to `main`:
- **core** — lint, typecheck, test (incl. the ISO 6346 golden test), build.
- **dashboards** — lint, typecheck (app+api), test, build (Vite → `app/dist`).

---

## Honesty rules (non-negotiable)

1. Never fabricate or silently fill data. Missing means missing.
2. Never present assistance as certification.
3. Respect provider terms and rate limits; the quota manager is mandatory.
4. No hard-coded secrets, no unbounded external calls, no unvalidated input.
5. Every external failure degrades gracefully with a visible state.
6. Keep code typed, tested, linted and documented.
7. AIS shows vessels, not containers — never claim container-level location.
8. ETAs are estimates with method and age, not facts.

---

## Project layout

```
app/                     Vite + TypeScript SPA (dashboards, tools, vgm, features)
api/v1/                  Vercel serverless functions (validate, health, ports, dashboards)
api/_lib/                shared API helpers (http, cache, quota, providers, widgets)
packages/core/           pure-TS library: iso6346, vgm, trade, seaway, rules, geo…
boxlens-features.html    marketing landing (served at /)
classic.html             legacy single-file app (kept for reference; iframed in #/classic)
manifest.webmanifest  sw.js  icon.svg    PWA manifest + service worker + icon
vercel.json  netlify.toml  deploy.sh     hosting configs + helper
.github/workflows/       ci.yml (lint/typecheck/test/build) + deploy-pages.yml
ARCHITECTURE.md  CHANGELOG.md  DATA_SOURCES.md   design + history + source terms
```

## License

MIT — see [LICENSE](LICENSE). Data sources are credited per
[DATA_SOURCES.md](DATA_SOURCES.md); BoxLens is not affiliated with or endorsed
by BIC, aisstream.io, Open-Meteo, Nager.Date, UNECE, the ECB, the NGA or the
World Bank.
