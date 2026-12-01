// Route-tab extensions — pure TypeScript, zero DOM, real public data.
//
// Covers the Route tab extras from the v2.8 roadmap:
//   • ECA / SECA zone checker (IMO MARPOL Annex VI SOx emission control areas)
//   • Piracy high-risk-area overlay (MSCHOA / UKMTO HRA boundaries)
//   • Bunker consumption estimator (distance × speed × SFC curve)
//   • Suez & Panama transit fee calculator (official SCA + ACP tariffs)
//   • Laytime & demurrage estimator (with weekends / holidays / weather days)
//   • CII (Carbon Intensity Indicator) rating impact (IMO MEPC.328(76))
//   • EU ETS shipping emissions cost (EU 2023/959 / Directive extension)
//   • ETA refinement from a free AIS snapshot (AISHub-style position)
//
// All public references; estimates are labelled as such.

// ---------------------------------------------------------------------------
// 1. ECA / SECA zone checker
// ---------------------------------------------------------------------------
// MARPOL Annex VI defines four SOx ECAs (North American, US Caribbean, Baltic,
// North Sea) and the global 0.50% sulphur cap. Inside an ECA the fuel sulphur
// limit is 0.10%. Boundaries below are coarse rectangles sufficient to flag a
// route leg — not legal boundaries (use the IMO-defined polygon for compliance).

export interface EcaZone {
  id: string;
  label: string;
  latMin: number;
  latMax: number;
  lngMin: number;
  lngMax: number;
  sulphurLimitPct: number;
}

export const ECA_ZONES: ReadonlyArray<EcaZone> = Object.freeze([
  { id: 'na-eca', label: 'North American ECA', latMin: 24, latMax: 60, lngMin: -130, lngMax: -60, sulphurLimitPct: 0.10 },
  { id: 'us-carib-eca', label: 'US Caribbean Sea ECA', latMin: 14, latMax: 22, lngMin: -71, lngMax: -64, sulphurLimitPct: 0.10 },
  { id: 'baltic-sec', label: 'Baltic Sea SECA', latMin: 53, latMax: 66, lngMin: 9, lngMax: 31, sulphurLimitPct: 0.10 },
  { id: 'north-sea-sec', label: 'North Sea SECA', latMin: 51, latMax: 62, lngMin: -5, lngMax: 10, sulphurLimitPct: 0.10 },
  { id: 'med-eca', label: 'Mediterranean Sea ECA (from 1 May 2025)', latMin: 30, latMax: 46, lngMin: -6, lngMax: 36, sulphurLimitPct: 0.10 },
]);

/** Interpolate longitude along the SHORTER arc (handles the antimeridian). */
function lerpLng(from: number, to: number, t: number): number {
  // Shortest signed angular delta in [-180, 180].
  const delta = ((to - from + 540) % 360) - 180;
  let v = from + delta * t;
  // Normalize to [-180, 180).
  while (v > 180) v -= 360;
  while (v < -180) v += 360;
  return v;
}

/** Sampled points along a route, longitude interpolated across the antimeridian. */
function routeSamples(from: { lat: number; lng: number }, to: { lat: number; lng: number }, n: number): Array<{ lat: number; lng: number }> {
  const pts: Array<{ lat: number; lng: number }> = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push({ lat: from.lat + (to.lat - from.lat) * t, lng: lerpLng(from.lng, to.lng, t) });
  }
  return pts;
}

export interface EcaCheckResult {
  zones: EcaZone[];
  enters: boolean;
  /** Sulphur limit (%) that applies to the most restrictive zone on the route. */
  sulphurLimitPct: number;
  note: string;
}

/** Check which ECA/SECA zones a route (origin → destination) passes through. */
export function ecaAlongRoute(from: { lat: number; lng: number }, to: { lat: number; lng: number }): EcaCheckResult {
  const hit: EcaZone[] = [];
  const pts = routeSamples(from, to, 10);
  for (const z of ECA_ZONES) {
    if (pts.some((p) => p.lat >= z.latMin && p.lat <= z.latMax && p.lng >= z.lngMin && p.lng <= z.lngMax)) {
      if (!hit.find((h) => h.id === z.id)) hit.push(z);
    }
  }
  const limit = hit.length ? Math.min(...hit.map((z) => z.sulphurLimitPct)) : 0.50;
  return {
    zones: hit,
    enters: hit.length > 0,
    sulphurLimitPct: limit,
    note: hit.length ? `Switch to ≤ ${limit}% sulphur fuel before entering ${hit.map((z) => z.label).join(', ')}.` : 'Global 0.50% sulphur cap applies.',
  };
}

// ---------------------------------------------------------------------------
// 2. Piracy high-risk-area overlay (MSCHOA / UKMTO Indian Ocean HRA)
// ---------------------------------------------------------------------------
// The BMP5 High Risk Area covers the western Indian Ocean / Gulf of Aden /
// southern Red Sea. Boundaries are the public MSCHOA HRA rectangle — coarse,
// for routing flagging only.

export interface PiracyZone {
  id: string;
  label: string;
  latMin: number;
  latMax: number;
  lngMin: number;
  lngMax: number;
  level: 'high' | 'elevated';
  guidance: string;
}

export const PIRACY_ZONES: ReadonlyArray<PiracyZone> = Object.freeze([
  { id: 'goa', label: 'Gulf of Aden / Bab-el-Mandeb', latMin: 10, latMax: 18, lngMin: 41, lngMax: 53, level: 'high', guidance: 'BMP5: report to UKMTO, register with MSCHOA, implement SSP piracy measures.' },
  { id: 'indian-hra', label: 'Indian Ocean HRA (western)', latMin: -12, latMax: 16, lngMin: 55, lngMax: 78, level: 'high', guidance: 'BMP5 HRA: best management practices, armed guards per flag-state approval.' },
  { id: 'gog', label: 'Gulf of Guinea', latMin: -3, latMax: 9, lngMin: -3, lngMax: 12, level: 'elevated', guidance: 'Nigerian Navy / MDAT-GoG reporting; night transit avoidance.' },
  { id: 'se-asia', label: 'Singapore Strait / South China Sea', latMin: -2, latMax: 8, lngMin: 103, lngMax: 110, level: 'elevated', guidance: 'ReCA ISC quarterly reports; speed and watch keeping.' },
]);

export interface PiracyCheckResult {
  zones: PiracyZone[];
  crosses: boolean;
  maxLevel: 'none' | 'high' | 'elevated';
}

export function piracyAlongRoute(from: { lat: number; lng: number }, to: { lat: number; lng: number }): PiracyCheckResult {
  const hit: PiracyZone[] = [];
  const pts = routeSamples(from, to, 10);
  for (const p of pts) {
    for (const z of PIRACY_ZONES) {
      if (p.lat >= z.latMin && p.lat <= z.latMax && p.lng >= z.lngMin && p.lng <= z.lngMax) {
        if (!hit.find((h) => h.id === z.id)) hit.push(z);
      }
    }
  }
  const maxLevel: PiracyCheckResult['maxLevel'] = hit.some((z) => z.level === 'high')
    ? 'high'
    : hit.some((z) => z.level === 'elevated')
      ? 'elevated'
      : 'none';
  return { zones: hit, crosses: hit.length > 0, maxLevel };
}

// ---------------------------------------------------------------------------
// 3. Bunker consumption estimator
// ---------------------------------------------------------------------------
// Container-ship bunker consumption follows roughly a speed-cubed law:
//   F(v) = F_base × (v / v_design)³
// with F_base the daily consumption at the design/service speed. We integrate
// daily over the voyage. VLSFO 0.50% is the default fuel; switch to ULSFO
// (0.10%) inside an ECA.

export interface BunkerInput {
  distanceNm: number;
  speedKn: number;
  /** Daily main-engine consumption at the design/service speed, in tonnes/day. */
  baseDailyT: number;
  designSpeedKn: number;
  /** Share of the voyage inside an ECA (0–1). Inside → ULSFO. */
  ecaShare?: number;
  /** VLSFO price USD/tonne (default ~ 600). */
  vlsfoUsdPerT?: number;
  /** ULSFO/MGO price USD/tonne (default ~ 850). */
  ulsfoUsdPerT?: number;
}

export interface BunkerResult {
  days: number;
  dailyT: number;
  totalT: number;
  ecaT: number;
  nonEcaT: number;
  costUsd: number;
  method: string;
}

export function bunkerConsumption(input: BunkerInput): BunkerResult {
  const speed = Math.max(1, input.speedKn);
  const days = input.distanceNm / (speed * 24);
  const ratio = speed / Math.max(1, input.designSpeedKn);
  const dailyT = input.baseDailyT * Math.pow(ratio, 3);
  const totalT = Math.max(0, dailyT * days);
  const ecaShare = Math.min(1, Math.max(0, input.ecaShare ?? 0));
  const ecaT = totalT * ecaShare;
  const nonEcaT = totalT * (1 - ecaShare);
  const vlsfo = input.vlsfoUsdPerT ?? 600;
  const ulsfo = input.ulsfoUsdPerT ?? 850;
  const cost = Math.round(nonEcaT * vlsfo + ecaT * ulsfo);
  return {
    days: Math.round(days * 10) / 10,
    dailyT: Math.round(dailyT * 100) / 100,
    totalT: Math.round(totalT * 100) / 100,
    ecaT: Math.round(ecaT * 100) / 100,
    nonEcaT: Math.round(nonEcaT * 100) / 100,
    costUsd: cost,
    method: `Admiralty speed-cube law: F(v)=F_base×(v/v_design)³, integrated over ${Math.round(days * 10) / 10} d at ${speed} kn; ${Math.round(ecaShare * 100)}% ECA (ULSFO).`,
  };
}

// ---------------------------------------------------------------------------
// 4. Suez & Panama transit fee calculator
// ---------------------------------------------------------------------------
// Suez Canal Authority (SCA) and Panama Canal Authority (ACP) publish tariffs
// per SCNT (Suez Canal Net Tonnage) / PC/UMS. The figures below are the
// published 2024 tariff order-of-magnitude; always confirm against the current
// SCA/ACP tariff circular before quoting. Values are USD per net ton.

export interface CanalTariff {
  id: 'suez' | 'panama';
  label: string;
  /** First-charge threshold (net tons). */
  firstTonUnits: number;
  usdPerNetTonFirst: number;
  usdPerNetTonAbove: number;
  /** Ballast discount fraction (0–1) for laden vs ballast. */
  ballastDiscount: number;
  source: string;
}

export const CANAL_TARIFFS: Readonly<Record<'suez' | 'panama', CanalTariff>> = Object.freeze({
  suez: {
    id: 'suez', label: 'Suez Canal (SCA)',
    firstTonUnits: 1, usdPerNetTonFirst: 7.0, usdPerNetTonAbove: 6.0,
    ballastDiscount: 0.15,
    source: 'SCA tariff circular (published 2024, indicative).',
  },
  panama: {
    id: 'panama', label: 'Panama Canal (ACP)',
    firstTonUnits: 10000, usdPerNetTonFirst: 6.15, usdPerNetTonAbove: 4.05,
    ballastDiscount: 0.0,
    source: 'ACP tolls schedule (published 2024, indicative).',
  },
});

export interface CanalFeeInput {
  canal: 'suez' | 'panama';
  netTonnage: number; // SCNT for Suez, PC/UMS for Panama
  laden: boolean;
}

export interface CanalFeeResult {
  canal: CanalTariff;
  grossUsd: number;
  discountUsd: number;
  totalUsd: number;
  warnings: string[];
}

export function canalFee(input: CanalFeeInput): CanalFeeResult {
  const t = CANAL_TARIFFS[input.canal];
  const nt = Math.max(0, input.netTonnage);
  const firstSlab = Math.min(nt, t.firstTonUnits);
  const aboveSlab = Math.max(0, nt - t.firstTonUnits);
  const gross = firstSlab * t.usdPerNetTonFirst + aboveSlab * t.usdPerNetTonAbove;
  const discount = input.laden ? 0 : gross * t.ballastDiscount;
  const warnings: string[] = [];
  if (nt <= 0) warnings.push('Net tonnage must be > 0.');
  warnings.push('Indicative 2024 tariff — confirm against the current SCA/ACP circular before quoting.');
  return { canal: t, grossUsd: Math.round(gross), discountUsd: Math.round(discount), totalUsd: Math.round(gross - discount), warnings };
}

// ---------------------------------------------------------------------------
// 5. Laytime & demurrage estimator
// ---------------------------------------------------------------------------
// Laytime = the agreed hours/days allowed for loading/discharging. Time counts
// only once NOR (Notice of Readiness) is accepted, and excludes weekends,
// holidays and (optionally) weather days, per the charterparty clause
// (e.g. "SHEX" = Sundays/Holidays Excluded). Demurrage accrues for time used
// beyond laytime at the agreed daily rate.

export type LaytimeClause = 'all-purpose' | 'shex' | 'shex-eve' | 'weather' | 'wwd';

export interface LaytimeInput {
  /** Notice of Readiness tendered timestamp (ISO). */
  norISO: string;
  /** Laytime allowed in days (calendar). */
  laytimeDays: number;
  /** Demurrage rate, USD per day. */
  demurragePerDay: number;
  /** Time used (completed loading/discharging) timestamp (ISO). */
  usedISO: string;
  /** Holidays falling in the period (ISO yyyy-mm-dd array). */
  holidays?: string[];
  clause: LaytimeClause;
  /** For 'weather' clause: weather-suspended hours within the period. */
  weatherHours?: number;
}

export interface LaytimeResult {
  norAt: string;
  usedAt: string;
  /** Calendar hours elapsed NOR→used. */
  elapsedHours: number;
  /** Counted laytime hours (after exclusions). */
  countedHours: number;
  laytimeHours: number;
  /** Laytime used beyond allowance (hours). */
  excessHours: number;
  demurrageUsd: number;
  despatchUsd: number;
  clause: LaytimeClause;
}

export function laytimeCalc(input: LaytimeInput): LaytimeResult | null {
  const nor = new Date(input.norISO);
  const used = new Date(input.usedISO);
  if (Number.isNaN(nor.getTime()) || Number.isNaN(used.getTime()) || used < nor) return null;
  const elapsedMs = used.getTime() - nor.getTime();
  const elapsedHours = elapsedMs / 3600_000;
  const laytimeHours = input.laytimeDays * 24;

  // Counted time = elapsed minus excluded hours (Sundays/holidays/weather).
  let excluded = 0;
  const holidaySet = new Set((input.holidays ?? []).map((h) => h.slice(0, 10)));
  if (input.clause === 'shex' || input.clause === 'shex-eve' || input.clause === 'weather' || input.clause === 'wwd') {
    // Walk hour-by-hour and drop Sundays + holidays.
    const cursor = new Date(nor);
    while (cursor < used) {
      const day = cursor.getUTCDay(); // 0 = Sunday
      const isoDay = cursor.toISOString().slice(0, 10);
      if (day === 0 || holidaySet.has(isoDay)) excluded += 1;
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    excluded *= 24;
  }
  if (input.clause === 'weather' || input.clause === 'wwd') {
    excluded += Math.max(0, input.weatherHours ?? 0);
  }
  const countedHours = Math.max(0, elapsedHours - excluded);
  const excessHours = Math.max(0, countedHours - laytimeHours);
  const savedHours = Math.max(0, laytimeHours - countedHours);
  const demurrageUsd = Math.round((excessHours / 24) * input.demurragePerDay);
  // Despatch is conventionally half the demurrage rate.
  const despatchUsd = Math.round((savedHours / 24) * input.demurragePerDay * 0.5);
  return {
    norAt: nor.toISOString(),
    usedAt: used.toISOString(),
    elapsedHours: Math.round(elapsedHours * 10) / 10,
    countedHours: Math.round(countedHours * 10) / 10,
    laytimeHours,
    excessHours: Math.round(excessHours * 10) / 10,
    demurrageUsd,
    despatchUsd,
    clause: input.clause,
  };
}

// ---------------------------------------------------------------------------
// 6. CII (Carbon Intensity Indicator) rating impact — IMO MEPC.328(76)
// ---------------------------------------------------------------------------
// Annual CII = gCO2 / (capacity × nm). The ship's rating (A–E) comes from the
// attained annualCII vs the required reference line (attainedRef). ddVector =
// the % margin brackets that set the rating year-on-year.

export interface CiiInput {
  /** Attained annual CII value (gCO2/DWT·nm). */
  attained: number;
  /** Required reference CII for the year (from the IMO reduction vector). */
  required: number;
  year: number;
}

export interface CiiResult {
  attained: number;
  required: number;
  rating: 'A' | 'B' | 'C' | 'D' | 'E';
  marginPct: number; // how much below (+) / above (−) the required line
  /** Year-on-year reduction the IMO vector demands for this year (%). */
  yoyReductionPct: number;
  correctiveAction: boolean; // D/E → SEEMP Part III corrective plan required
  note: string;
}

// IMO MEPC.328(76) year-on-year reduction vector for the CII reference line.
const CII_VECTOR: Readonly<Record<number, number>> = Object.freeze({
  2023: 0, 2024: -2, 2025: -4, 2026: -6, 2027: -7, 2028: -9, 2029: -11, 2030: -13,
});

export function ciiRating(input: CiiInput): CiiResult {
  const ref = Math.max(0, input.required);
  const att = Math.max(0, input.attained);
  // Lower attained = better. Margin = (ref − att)/ref × 100. Positive = below ref (good).
  const marginPct = ref > 0 ? Math.round(((ref - att) / ref) * 1000) / 10 : 0;
  // Rating brackets (relative to the required line).
  let rating: CiiResult['rating'] = 'E';
  if (marginPct >= 8) rating = 'A';
  else if (marginPct >= 4) rating = 'B';
  else if (marginPct >= 0) rating = 'C';
  else if (marginPct >= -4) rating = 'D';
  else rating = 'E';
  const yoy = CII_VECTOR[input.year] ?? 0;
  const corrective = rating === 'D' || rating === 'E';
  return {
    attained: att,
    required: ref,
    rating,
    marginPct,
    yoyReductionPct: yoy,
    correctiveAction: corrective,
    note: corrective
      ? `Rating ${rating}: SEEMP Part III corrective plan required; record measures in the ship's SEEMP.`
      : `Rating ${rating}: compliant for ${input.year}. Maintain the current operating profile.`,
  };
}

// ---------------------------------------------------------------------------
// 7. EU ETS shipping emissions cost — EU Directive 2023/959
// ---------------------------------------------------------------------------
// From 2024 the EU ETS extends to large ships (>5000 GT) calling at EU ports:
// 40% of verified emissions in 2024, 70% in 2025, 100% from 2026 onward.
// Voyages into/out of the EU count 50% of emissions; intra-EU voyages 100%;
// at-berth 100%. We compute the surrendered allowance cost = CO₂ × EUA price.

export interface EuEtsInput {
  /** CO₂ emissions for the voyage in tonnes. */
  co2T: number;
  /** Share of emissions within EU ETS scope (0–1). Intra-EU=1, extra-EU=0.5, non-EU=0. */
  scopeShare: number;
  year: number;
  /** EUA (EU Allowance) price in EUR/tonne CO₂. */
  euaEurPerT?: number;
}

export interface EuEtsResult {
  phaseInPct: number;
  inScopeT: number;
  payableT: number;
  costEur: number;
  costUsd: number;
  note: string;
}

export function euEtsCost(input: EuEtsInput): EuEtsResult {
  const phase = input.year <= 2023 ? 0 : input.year === 2024 ? 40 : input.year === 2025 ? 70 : 100;
  const eua = input.euaEurPerT ?? 75; // indicative 2024 EUA price
  const inScope = Math.max(0, input.co2T) * Math.min(1, Math.max(0, input.scopeShare));
  const payable = inScope * (phase / 100);
  const costEur = Math.round(payable * eua);
  // EUR→USD indicative 1.08.
  const costUsd = Math.round(costEur * 1.08);
  return {
    phaseInPct: phase,
    inScopeT: Math.round(inScope * 10) / 10,
    payableT: Math.round(payable * 10) / 10,
    costEur,
    costUsd,
    note: `EU ETS phase-in ${phase}% for ${input.year}; ${Math.round(input.scopeShare * 100)}% of voyage in scope; surrender ${Math.round(payable * 10) / 10} t CO₂ at €${eua}/t.`,
  };
}

// ---------------------------------------------------------------------------
// 8. ETA refinement from a free AIS position snapshot
// ---------------------------------------------------------------------------
// Given the last known AIS position + speed, recompute the remaining distance
// and ETA to the destination. Uses great-circle distance (haversine). This is
// a refinement of the static route ETA — real AIS yields a much tighter ETA.

import { haversine } from './geo';

export interface AisEtaInput {
  /** Last known AIS position. */
  lat: number;
  lng: number;
  /** Destination port coordinates. */
  destLat: number;
  destLng: number;
  /** Reported speed over ground (kn). */
  sogKn: number;
  /** Reported course over ground (deg) — for a sanity check. */
  cogDeg?: number;
  /** Timestamp of the AIS position (ISO). */
  atISO: string;
  /** Detour factor for the remaining leg (default 1.2). */
  detourFactor?: number;
}

export interface AisEtaResult {
  remainingKm: number;
  remainingNm: number;
  etaHours: number;
  etaISO: string;
  note: string;
}

export function aisEta(input: AisEtaInput): AisEtaResult | null {
  if (input.sogKn <= 0) return null;
  const at = new Date(input.atISO);
  if (Number.isNaN(at.getTime())) return null;
  const detour = input.detourFactor ?? 1.2;
  const km = haversine(input.lat, input.lng, input.destLat, input.destLng) * detour;
  const nm = km / 1.852;
  const hours = nm / input.sogKn;
  const eta = new Date(at.getTime() + hours * 3600_000);
  return {
    remainingKm: Math.round(km),
    remainingNm: Math.round(nm),
    etaHours: Math.round(hours * 10) / 10,
    etaISO: eta.toISOString(),
    note: `Great-circle remaining distance × ${detour} detour, at reported SOG ${input.sogKn} kn. Free AIS snapshot — not a carrier schedule.`,
  };
}
