// BoxLens "Features & Capabilities" page — a modern single-page overview of
// everything the app does: the eight dashboards, the six data-class badges,
// the keyless data sources, the $0 platform architecture, and a data-provenance
// & compliance section. Rendered as the #/features route inside the dashboards
// shell. Pure DOM (jsdom-testable), no fetch.
import { el } from './framework/components';
import { DASHBOARD_CATALOG } from './framework/registry';
import { DATA_CLASSES, DATA_CLASS_META } from './framework/dataClass';
import type { DashboardId } from './framework/types';

interface SourceInfo {
  name: string;
  cls: string;
  badgeCls: string;
  limit: string;
  note: string;
}

const SOURCES: ReadonlyArray<SourceInfo> = [
  { name: 'Open-Meteo Marine', cls: 'DAILY', badgeCls: 'dc-daily', limit: '9,000/day', note: 'Wind, wave & swell per port. Keyless.' },
  { name: 'NASA EONET', cls: 'LIVE', badgeCls: 'dc-live', limit: '2,000/day', note: 'Storm, fire & volcano events. Keyless.' },
  { name: 'USGS Earthquakes', cls: 'LIVE', badgeCls: 'dc-live', limit: '2,000/day', note: 'M≥4.5 quakes worldwide. Keyless.' },
  { name: 'Frankfurter (ECB FX)', cls: 'DAILY', badgeCls: 'dc-daily', limit: '1,000/day', note: 'ECB reference exchange rates. Keyless.' },
  { name: 'Nager.Date', cls: 'DAILY', badgeCls: 'dc-daily', limit: '1,000/day', note: 'Public holidays per country. Keyless.' },
  { name: 'World Bank', cls: 'ANNUAL', badgeCls: 'dc-annual', limit: '4,000/day', note: 'Trade % GDP, port throughput, LPI. Keyless.' },
  { name: 'NGA World Port Index', cls: 'ANNUAL', badgeCls: 'dc-annual', limit: 'embedded', note: 'Pub 150: 5,410 ports — depth, harbor size, max vessel, tidal range. Embedded fixture.' },
  { name: 'OpenStreetMap Overpass', cls: 'UNAVAILABLE', badgeCls: 'dc-unavailable', limit: '500/day', note: 'Nearby terminals & depots. Public instances block cloud IPs — set OVERPASS_URL.' },
  { name: 'aisstream.io', cls: 'UNAVAILABLE', badgeCls: 'dc-unavailable', limit: '200/day', note: 'Live AIS positions. Needs API key + cron.' },
];

interface ToolInfo {
  icon: string;
  name: string;
  badge: string;
  badgeCls: string;
  body: string;
}

const TOOLS: ReadonlyArray<ToolInfo> = [
  { icon: '🔢', name: 'ISO 6346 check digit', badge: 'OFFLINE', badgeCls: 'dc-live', body: 'Validate any 11-character container number (4 owner letters + 6 serial + 1 check digit) under the authoritative ISO 6346 algorithm, with a one-click suggested correction. CSQU3054383 anchors the Wikipedia worked example.' },
  { icon: '🔡', name: 'Size/type decoder', badge: 'OFFLINE', badgeCls: 'dc-live', body: 'Decode any 4-character ISO 6346 size/type code (e.g. 22G1 → 20 ft, 8\u20326\u2033, general-purpose) into length, height, type group and category, with ISO 668 nominal tare / max-gross / payload. Pure offline lookup, no network.' },
  { icon: '⚖️', name: 'VGM Method 2 (SOLAS)', badge: 'DRAFT', badgeCls: 'dc-estimate', body: 'Compute VGM = tare + cargo + packing + dunnage and check it against the container\u2019s max gross and max payload. Labelled a draft — never a certification; the shipper keeps the legal SOLAS VI/2 responsibility.' },
  { icon: '🏷️', name: 'BIC owner lookup', badge: 'PARTIAL', badgeCls: 'dc-sample', body: 'Resolve a 4-letter owner code to its shipping line (curated subset of the public BIC BoxTech register). Production wires the live BIC Codes API with per-prefix IndexedDB caching.' },
  { icon: '🗺️', name: 'Port & country filter', badge: 'LIVE', badgeCls: 'dc-daily', body: 'Full UN/LOCODE sea-port search with a cascading country \u2192 port filter — selecting a country narrows the port list to that country only.' },
  { icon: '🧭', name: 'Sea route & rough ETA', badge: 'ESTIMATE', badgeCls: 'dc-estimate', body: 'Chokepoint-aware great-circle estimate between two ports: the direct arc is tested against a coarse landmass mask and rerouted via Suez / Panama / Cape of Good Hope / Cape Horn when it would cross a continent. Distance × detour factor, ETA from an explicit assumed speed. Pure offline — verify against the carrier schedule.' },
  { icon: '⚓', name: 'Port characteristics (NGA Pub 150)', badge: 'ANNUAL', badgeCls: 'dc-annual', body: 'Real physical characteristics for every port in scope — channel / cargo-pier / anchorage depth, tidal range, harbor size, max vessel size and entrance restrictions (swell, ice, tide) — from NGA Publication 150 (5,410 ports), matched to each port by nearest coordinate. Embedded fixture, no API key. Verify against current Pub 150 / port notices before navigation.' },
  { icon: '🏭', name: 'Nearby terminals & depots (OSM)', badge: 'PARTIAL', badgeCls: 'dc-sample', body: 'Real nearby container terminals, depots and port-industrial sites within 15 km of the representative port, queried from OpenStreetMap via the Overpass API (© OSM contributors, ODbL). Nodes-only, cached 24 h. ⚠️ The public Overpass instances rate-limit shared cloud egress IPs, so this widget renders UNAVAILABLE on the free Vercel deploy — set OVERPASS_URL to a self-hosted Overpass endpoint for live data. OSM coverage is uneven — empty = not mapped, not absent.' },
  { icon: '📦', name: 'Container capacity & loading', badge: 'OFFLINE', badgeCls: 'dc-live', body: 'CBM volume, pallet fit (EU/US/ISO/Asia footprints), carton-fit × height stacking, volumetric weight (air/sea/road/courier factors) and volume utilisation — all from real ISO 668 internal dimensions. Pure @boxlens/core.' },
  { icon: '📐', name: 'Dimension cheatsheet', badge: 'OFFLINE', badgeCls: 'dc-live', body: 'Reference table for the eight common container types (20′/40′/40′HC/45′HC dry, 20′/40′HC reefer, 20′ tank, 40′ flatrack) — internal L×W×H, door opening, CBM, tare, max gross and max payload, sourced from ISO 668 nominal internals.' },
  { icon: '⚖️', name: 'VGM Method 1 (weighing)', badge: 'DRAFT', badgeCls: 'dc-estimate', body: 'Compute VGM from a calibrated weighbridge / axle-weigher scale reading, with an optional max-gross limit check. SOLAS Method 1 — the packed, sealed container is weighed whole.' },
  { icon: '📝', name: 'Cargo line-item builder', badge: 'OFFLINE', badgeCls: 'dc-live', body: 'Sum cargo weight across a packing list: each line is pieces × unit weight, with a running total of pieces and lines. Feeds the Method 2 calculation.' },
  { icon: '📊', name: 'Bulk VGM (CSV)', badge: 'OFFLINE', badgeCls: 'dc-live', body: 'Paste a containerNo,vgm,method,tare,cargo CSV and parse it into a validated table — one row per container, with per-line errors for bad masses or methods other than 1/2.' },
  { icon: '📄', name: 'SOLAS declaration + PDF', badge: 'DRAFT', badgeCls: 'dc-estimate', body: 'Build a VGM declaration record (shipper, B/L, container, VGM, method, weigher, date) with a max-gross limit check, then print / save-as-PDF a carrier-ready certificate from the browser.' },
  { icon: '💾', name: 'VGM history (local)', badge: 'OFFLINE', badgeCls: 'dc-live', body: 'Saved VGM declarations persist in the browser (localStorage) — searchable list with a one-click PDF re-print per row. Up to 50 records, never leaves the device.' },
  { icon: '📅', name: 'ETA calculator', badge: 'OFFLINE', badgeCls: 'dc-live', body: 'Departure date + transit days → arrival date (calendar days, as carriers quote). Handles Date or ISO-string input and clamps negative transit to zero.' },
  { icon: '🔀', name: 'Route comparison', badge: 'ESTIMATE', badgeCls: 'dc-estimate', body: 'Every routing option for a port pair side by side — direct arc, via Suez, via Panama, via Cape of Good Hope, via Cape Horn — with distance, ETA and viability. Shortest viable option is flagged BEST. Settles the Suez-vs-Cape question.' },
  { icon: '🌱', name: 'Carbon emissions estimate', badge: 'ESTIMATE', badgeCls: 'dc-estimate', body: 'CO₂e estimate for a lane: distance × TEU × the Clean Cargo Working Group fleet-average factor (0.040 kg/TEU·km) → tonnes. Planning estimate only — verify against the carrier’s verified emissions report.' },
  { icon: '🔒', name: 'ISO 17712 seal validator', badge: 'OFFLINE', badgeCls: 'dc-live', body: 'Validate a high-security bolt/cable seal serial + class (H/I/S). Strips spaces/dashes, infers the class from a leading letter, and flags too-short/too-long serials.' },
  { icon: '🔧', name: 'ACEP (CSC) inspection window', badge: 'OFFLINE', badgeCls: 'dc-live', body: 'Parse an ACEP mark (ACEP-CC-NNNNNN) + last-inspection date and compute the next CSC 30-month re-inspection due date — with an overdue flag.' },
  { icon: '❄️', name: 'Reefer setpoint helper', badge: 'OFFLINE', badgeCls: 'dc-live', body: 'Recommended carriage conditions by commodity (bananas, apples, pharma, frozen meat…) — setpoint °C/°F, humidity %, ventilation CBM/h and notes, from USDA/USPHS/COA public guides.' },
  { icon: '🧱', name: 'Floor loading limit (kg/m²)', badge: 'OFFLINE', badgeCls: 'dc-live', body: 'Uniform distributed floor load = max payload ÷ internal floor area, plus the ISO 668 test floor load (872 kg/m²) and the wheeled concentrated-load limit (2,730 kg / 30.5 cm).' },
  { icon: '▦', name: '2D pallet pattern optimizer', badge: 'OFFLINE', badgeCls: 'dc-live', body: 'Mixed-orientation floor packing: splits the container floor into bands laid in opposite orientations to beat a single-orientation layout and report per-band grids + utilization.' },
  { icon: '🚪', name: 'Door clearance & usable volume', badge: 'OFFLINE', badgeCls: 'dc-live', body: 'Nominal CBM ignores side-wall corrugation + door-header height loss. Adjusted usable volume accounts for both, with the door-opening dimensions.' },
  { icon: '🔎', name: 'IICL damage survey', badge: 'OFFLINE', badgeCls: 'dc-live', body: 'Build an IICL-6 container inspection survey — tick defect families per zone, get a pass/fail summary + a per-zone defect table.' },
  { icon: '📨', name: 'VERMAS UN/EDIFACT export', badge: 'OFFLINE', badgeCls: 'dc-live', body: 'Emit a minimal VERMAS message (D.96A) for transmitting a VGM to the carrier/terminal — UNH/BGM/DTM/RFF/NAD/EQD/MEA/FTX/UNT segments, ready for an EDI translator.' },
  { icon: '⚖️', name: 'Method 1 vs Method 2 check', badge: 'OFFLINE', badgeCls: 'dc-live', body: 'When both VGM methods are recorded, flag a divergence > 2% (the common terminal/line tolerance) — a signal of a tare / dunnage / weighbridge error to investigate before filing.' },
  { icon: '🛢', name: 'Tank hydrostatic Method 2', badge: 'DRAFT', badgeCls: 'dc-estimate', body: 'For ISO tank containers: VGM = tare + (loaded volume × density at carriage temp) + residue. Density corrected from 15 °C by a thermal-expansion coefficient.' },
  { icon: '🧾', name: 'B/L cargo weight reconciliation', badge: 'OFFLINE', badgeCls: 'dc-live', body: 'VGM − tare − B/L cargo = implied packing + dunnage. A negative value flags an under-declared VGM or over-declared cargo — do not file.' },
  { icon: '⏱', name: 'SOLAS VGM submission cut-off', badge: 'OFFLINE', badgeCls: 'dc-live', body: 'Per-terminal VGM cut-off: hours before gate-in / cargo-receipt. Computes the deadline + flags late filings with the published penalty (7 major terminals curated).' },
  { icon: '🌫', name: 'ECA / SECA zone checker', badge: 'OFFLINE', badgeCls: 'dc-live', body: 'MARPOL Annex VI: which SOx emission control areas does a route cross? Inside an ECA the sulphur cap is 0.10%; includes the Mediterranean ECA from May 2025. Antimeridian-aware.' },
  { icon: '🛡', name: 'Piracy high-risk-area overlay', badge: 'OFFLINE', badgeCls: 'dc-live', body: 'MSCHOA/UKMTO HRA boundaries (Gulf of Aden, western Indian Ocean, Gulf of Guinea, Singapore Strait) for BMP5 routing flagging + guidance per zone.' },
  { icon: '⛽', name: 'Bunker consumption estimator', badge: 'ESTIMATE', badgeCls: 'dc-estimate', body: 'Speed-cube law: F(v)=F_base×(v/v_design)³. Splits VLSFO (0.50%) vs ULSFO (0.10%) by the ECA share of the voyage and prices the fuel cost.' },
  { icon: '🚢', name: 'Suez &amp; Panama transit fees', badge: 'ESTIMATE', badgeCls: 'dc-estimate', body: 'Official SCA / ACP tariff order-of-magnitude (2024, indicative). Suez ballast gets a 15% rebate; Panama uses first-slab + above-slab. Confirm against the current circular before quoting.' },
  { icon: '📅', name: 'Laytime &amp; demurrage', badge: 'OFFLINE', badgeCls: 'dc-live', body: 'Counted laytime = NOR → used minus excluded hours (SHEX/holidays/weather). Demurrage accrues beyond the allowance; despatch = ½ rate on saved time.' },
  { icon: '🌱', name: 'CII rating impact (IMO MEPC.328)', badge: 'ESTIMATE', badgeCls: 'dc-estimate', body: 'Attained CII vs the required reference line → A–E rating with the IMO year-on-year reduction vector. D/E require a SEEMP Part III corrective plan.' },
  { icon: '💶', name: 'EU ETS emissions cost', badge: 'ESTIMATE', badgeCls: 'dc-estimate', body: 'EU Directive 2023/959: large ships calling at EU ports surrender allowances. Phase-in 40% (2024) → 70% (2025) → 100% (2026+); intra-EU 100% in scope, extra-EU 50%.' },
  { icon: '🛰', name: 'ETA refinement (free AIS snapshot)', badge: 'ESTIMATE', badgeCls: 'dc-estimate', body: 'From a last-known AIS position + speed over ground, recompute remaining great-circle distance + ETA to the destination port — a refinement of the static route ETA.' },
  { icon: '🔁', name: 'Honest degradation', badge: 'RULE', badgeCls: 'dc-daily', body: 'Every value keeps a provenance badge (source, fetched-at, status). AIS shows vessels not containers; ETAs are estimates with method and age; missing means missing — never fabricated.' },
];

const TRADE_TOOLS: ReadonlyArray<ToolInfo> = [
  { icon: '📄', name: 'Shipping Documents Generator', badge: 'OFFLINE', badgeCls: 'dc-live', body: 'Build a Commercial Invoice, Packing List, Bill of Lading, Shipper’s Letter of Instruction or Certificate of Origin — parties, line items, totals — and print/save a carrier-ready PDF.' },
  { icon: '🔢', name: 'HS Code + Tariff Lookup', badge: 'OFFLINE', badgeCls: 'dc-live', body: 'Search a curated HS-6 commodity set (WTO harmonized) and get indicative MFN ad-valorem duties for US (HTSUS), EU (TARIC), China, Japan — with the computed duty in USD.' },
  { icon: '⚖️', name: 'Incoterms 2020 Risk Matrix', badge: 'OFFLINE', badgeCls: 'dc-live', body: 'The 11 Incoterms 2020 rules with risk/cost transfer points, who pays the main carriage, insurance and import clearance — plus a side-by-side matrix highlighting the picked term.' },
  { icon: '⏱', name: 'Demurrage & Detention Calculator', badge: 'OFFLINE', badgeCls: 'dc-live', body: 'Free-time + per-day charges for 8 major carriers (Maersk, MSC, CMA CGM, Hapag-Lloyd, ONE, COSCO, Evergreen, ZIM) by 20/40 ft — separate demurrage (full) and detention (empty).' },
  { icon: '⚖️', name: 'Cargo Claims Limit Calculator', badge: 'OFFLINE', badgeCls: 'dc-live', body: 'Hague-Visby / Hamburg / Rotterdam liability limits — the lower of SDR per package or SDR per kg, converted at the IMF SDR→USD rate, with a loss-vs-limit verdict.' },
  { icon: '🛰', name: 'Carrier Tracking Aggregator', badge: 'LINKS', badgeCls: 'dc-daily', body: 'One container / B/L number → opens every major carrier’s official public tracking page (Maersk, MSC, CMA CGM, Hapag-Lloyd, ONE, COSCO, Evergreen, OOCL, ZIM, Yang Ming, HMM, PIL). No scraping.' },
  { icon: '⛽', name: 'Bunker + BAF Calculator', badge: 'OFFLINE', badgeCls: 'dc-live', body: 'Bunker fuel cost for a lane + the trade-formula Bunker Adjustment Factor (BAF) per TEU and total — using a published-style price factor.' },
  { icon: '☣️', name: 'Cargo Compatibility Checker (DG)', badge: 'OFFLINE', badgeCls: 'dc-live', body: 'IMDG segregation between two dangerous-goods classes (1–9) — segregation code 1–4 with the stowage rule (may-stow / separated-from / complete compartment / longitudinally separated).' },
  { icon: '📦', name: 'Pallet & Packaging Wizard', badge: 'OFFLINE', badgeCls: 'dc-live', body: 'Standard pallet specs (Euro, US GMA, ISO 1/2, Australian) + boxes-per-layer / layers / total carton fit, with the floor layout grid and stack height used.' },
  { icon: '📋', name: 'Letter of Credit Document Checker', badge: 'OFFLINE', badgeCls: 'dc-live', body: 'UCP 600 presentation checker — presented vs required documents (field 46A), with automatic discrepancy tests for invoice ≤ L/C amount and insurance ≥ 110% CIF.' },
];

const FEAT_BLURB: Record<DashboardId, string> = {
  executive: 'Top KPIs, 30-day check trend, pass/warn/fail mix, top failing rules and active ports.',
  compliance: 'Per-rule pass/warn/fail, ISO 6346 / VGM / BIC coverage, owner-code stats and batch drill-down.',
  weather: 'Open-Meteo Marine wind/wave/swell per port, holiday calendar and a documented operational-risk score.',
  chokepoints: 'NASA EONET storms and USGS quakes on a world map; IMF PortWatch transit KPIs shown as UNAVAILABLE.',
  trade: 'World Bank trade % of GDP, container-port throughput and LPI per country (annual refresh).',
  cost: 'Frankfurter ECB reference FX rates, USD freight index estimate and per-TEU cost conversions.',
  vessel: 'Live AIS positions require an aisstream.io key + cron. Renders UNAVAILABLE without a key.',
  health: 'Admin view: per-provider budget used, cache hit-rate, breaker state and API error rate.',
  'classic-analytics': 'The seven legacy views from the classic VGM tool — shipment compliance, data coverage, gate & operations, facility map, arrivals, combo and exec — rebuilt on real Open-Meteo Marine, World Bank, NASA EONET, USGS, Nager.Date and BoxLens risk-engine data. No SAMPLE fixtures.',
};

const ARCH: ReadonlyArray<{ icon: string; title: string; body: string }> = [
  { icon: '💸', title: '$0 recurring cost', body: 'Vercel Hobby hosting, six keyless public-data providers, and an in-memory stale-while-revalidate cache. No paid API keys required to run.' },
  { icon: '⚡', title: 'Serverless /api/v1', body: 'Keyless provider adapters behind a per-provider quota, a circuit breaker, and a SWR cache with stale fallback — a failing source never breaks the page.' },
  { icon: '🏷️', title: 'Honest data-class badges', body: 'Every value is labelled LIVE, DAILY, ANNUAL, ESTIMATE, SAMPLE or UNAVAILABLE, with its source and age. Estimates and missing data are never shown as live.' },
  { icon: '🧭', title: 'Modern, fast UX', body: 'Hash-routed, lazy-loaded dashboard chunks (each dashboard is its own JS file), responsive tile gallery, dark/light theme and RTL support.' },
  { icon: '🔁', title: 'Degradation, not failure', body: 'On a fetch error the last good value is served with a "stale" flag; if there is none, an explicit UNAVAILABLE state explains why — never an empty chart.' },
  { icon: '📤', title: 'Export ready', body: 'Charts export to PNG; tables and KPI series export to CSV for downstream spreadsheets and reports.' },
];

export function renderFeatures(root: HTMLElement, onSelect: (id: DashboardId) => void): void {
  root.innerHTML = '';

  // ---- Hero ----
  const hero = el('div', { class: 'glass feat-hero' });
  hero.innerHTML =
    '<div class="feat-hero-eyebrow">BoxLens · v2.8</div>' +
    '<h1>Features &amp; Capabilities</h1>' +
    '<p class="muted">A single application for container-compliance, port intelligence and trade operations — nine dashboards, ' +
    'nine data sources (seven keyless APIs + the embedded NGA World Port Index + AIS with a key), an ISO 6346 + size/type + VGM Method 2 toolset ' +
    'extended with seal/ACEP, reefer setpoints, VERMAS EDI, ECA/piracy, canal fees, CII &amp; EU ETS, plus ten standalone Trade Tools ' +
    '(documents, tariffs, Incoterms, demurrage, claims, tracking, BAF, DG segregation, packaging, L/C) — honest data-class labelling, ' +
    'and a $0 recurring-cost platform. Everything below is reachable from this one URL.</p>';
  root.appendChild(hero);

  // ---- Nine dashboards ----
  root.appendChild(sectionHead('Nine dashboards', 'Each is a lazy-loaded view — click a card to open it.'));
  const dgrid = el('div', { class: 'tile-grid feat-tile-grid' });
  for (const d of DASHBOARD_CATALOG) {
    const meta = DATA_CLASS_META[d.dataClass];
    const tile = el('button', { class: 'tile', 'aria-label': `Open ${d.title}` });
    tile.innerHTML =
      `<div class="tile-icon">${d.icon}</div>` +
      `<div class="tile-body">` +
      `<div class="tile-title">${esc(d.title)}</div>` +
      `<div class="tile-blurb muted small">${esc(FEAT_BLURB[d.id])}</div>` +
      `</div>` +
      `<div class="tile-foot">` +
      `<span class="dc-badge ${meta.cls}" title="${esc(meta.hint)}"><span class="dot"></span>${meta.label}</span>` +
      `<span class="status-hint">Open →</span>` +
      `</div>`;
    tile.addEventListener('click', () => onSelect(d.id));
    dgrid.appendChild(tile);
  }
  root.appendChild(dgrid);

  // ---- Data-class legend ----
  root.appendChild(sectionHead('Data-class badges', 'Every widget carries one. It tells you exactly how authoritative the number is.'));
  const dleg = el('div', { class: 'glass feat-legend' });
  for (const c of DATA_CLASSES) {
    const m = DATA_CLASS_META[c];
    const row = el('div', { class: 'feat-legend-row' });
    row.innerHTML =
      `<span class="dc-badge ${m.cls}"><span class="dot"></span>${m.label}</span>` +
      `<span class="muted small">${esc(m.hint)}</span>`;
    dleg.appendChild(row);
  }
  root.appendChild(dleg);

  // ---- Data sources ----
  root.appendChild(sectionHead('Data sources', 'Seven keyless public APIs plus the embedded NGA World Port Index (5,410 ports) power the live, daily and annual widgets. OpenStreetMap Overpass (nearby terminals) is wired + tested but the public instances block cloud egress IPs — set OVERPASS_URL for live data.'));
  const sgrid = el('div', { class: 'feat-source-grid' });
  for (const s of SOURCES) {
    const card = el('div', { class: 'glass feat-source' });
    card.innerHTML =
      `<div class="feat-source-head"><span class="dc-badge ${s.badgeCls}"><span class="dot"></span>${s.cls}</span>` +
      `<span class="tiny muted mono">${esc(s.limit)}</span></div>` +
      `<div class="feat-source-name">${esc(s.name)}</div>` +
      `<div class="muted small">${esc(s.note)}</div>`;
    sgrid.appendChild(card);
  }
  root.appendChild(sgrid);

  // ---- Container & VGM tools ----
  root.appendChild(sectionHead('Container & VGM tools', 'The native VGM & Container view (no iframe) — three tabs (Container · VGM · Route) extended in v2.8 with seal/ACEP, reefer setpoints, VERMAS EDI, ECA/piracy, canal fees, CII & EU ETS. Pure @boxlens/core, free and offline.'));
  const tgrid = el('div', { class: 'feat-arch-grid' });
  for (const t of TOOLS) {
    const card = el('div', { class: 'glass feat-arch' });
    card.innerHTML =
      `<div class="feat-arch-icon">${t.icon}</div>` +
      `<div><div class="feat-arch-title">${esc(t.name)} <span class="dc-badge ${t.badgeCls}"><span class="dot"></span>${t.badge}</span></div>` +
      `<div class="muted small">${esc(t.body)}</div></div>`;
    tgrid.appendChild(card);
  }
  root.appendChild(tgrid);

  // ---- Trade Tools (the ten standalone §B calculators) ----
  root.appendChild(sectionHead('Trade Tools', 'A dedicated #/tools route — ten standalone shipping & trade calculators. Documents, tariffs, Incoterms, demurrage, claims, carrier tracking, bunker/BAF, DG segregation, packaging and L/C checking. All offline, all free.'));
  const tradGrid = el('div', { class: 'feat-arch-grid' });
  for (const t of TRADE_TOOLS) {
    const card = el('div', { class: 'glass feat-arch' });
    card.innerHTML =
      `<div class="feat-arch-icon">${t.icon}</div>` +
      `<div><div class="feat-arch-title">${esc(t.name)} <span class="dc-badge ${t.badgeCls}"><span class="dot"></span>${t.badge}</span></div>` +
      `<div class="muted small">${esc(t.body)}</div></div>`;
    tradGrid.appendChild(card);
  }
  root.appendChild(tradGrid);

  // ---- Platform architecture ----
  root.appendChild(sectionHead('Platform architecture', 'Built to run for free, degrade honestly, and stay fast.'));
  const agrid = el('div', { class: 'feat-arch-grid' });
  for (const a of ARCH) {
    const card = el('div', { class: 'glass feat-arch' });
    card.innerHTML =
      `<div class="feat-arch-icon">${a.icon}</div>` +
      `<div><div class="feat-arch-title">${esc(a.title)}</div>` +
      `<div class="muted small">${esc(a.body)}</div></div>`;
    agrid.appendChild(card);
  }
  root.appendChild(agrid);

  // ---- Data provenance & compliance ----
  root.appendChild(sectionHead('Data provenance & compliance', 'How BoxLens stays trustworthy enough to use on real work.'));
  const prov = el('div', { class: 'glass feat-prov' });
  prov.innerHTML =
    `<p>Every number in BoxLens carries a <b>data-class badge</b>, its <b>source</b>, and its <b>age</b>. ` +
    `Estimates and missing data are always labelled — never presented as official facts.</p>` +
    `<p>BoxLens is a <b>decision-support tool</b>: it assists with data and calculations, but it does <b>not certify ` +
    `a Verified Gross Mass (VGM)</b> and does not replace the shipper's legal responsibility under ` +
    `<b>SOLAS regulation VI/2</b>. Tare weight and third-party data may be stale or partial — verify against the ` +
    `authoritative source before relying on it for a declaration.</p>` +
    `<p class="muted small">Set <code class="mono">UPSTASH_REDIS_REST_URL</code> + <code class="mono">UPSTASH_REDIS_REST_TOKEN</code> ` +
    `to share cache and quota across serverless instances; set <code class="mono">AISSTREAM_KEY</code> (plus a cron) to ` +
    `activate the Vessel Activity dashboard.</p>`;
  root.appendChild(prov);
}

function sectionHead(title: string, sub: string): HTMLElement {
  const h = el('div', { class: 'feat-section-head' });
  h.innerHTML = `<h2>${esc(title)}</h2><p class="muted small">${esc(sub)}</p>`;
  return h;
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
