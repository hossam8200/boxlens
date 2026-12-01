// Container-tab extensions — pure TypeScript, zero DOM, real public data.
//
// Covers the Container tab extras from the v2.8 roadmap:
//   • ISO 17712 high-security seal validator
//   • ACEP (CSC) 30-month inspection window
//   • Reefer setpoint helper (commodity → temp / humidity / ventilation)
//   • Floor loading limit (kg/m²) from ISO 1496 internal dims
//   • 2D pallet pattern optimizer (mixed-orientation floor packing)
//   • Door clearance / usable volume
//   • IICL damage survey checklist (public IICL-6 survey structure)
//
// All values are public reference figures (ISO 668 / ISO 1496 / ISO 17712 / CSC
// ACEP / IICL Tech 1). Always verify against the CSC plate / door sticker.

import { CONTAINER_DIMS } from './container';

// ---------------------------------------------------------------------------
// 1. ISO 17712 high-security seal validator
// ---------------------------------------------------------------------------
// ISO 17712:2010 freight-container seals are classified H (high-security),
// I (indicative) or S (security). A high-security bolt/cable seal number is
// typically 1–2 letters + 8–11 digits (or all digits), engraved on the body.
// The "H" classification mark is embossed on the seal itself — not part of the
// serial — so here we validate the serial format and classify the seal type
// the user declares.

export type SealClass = 'H' | 'I' | 'S';

export interface SealValidation {
  raw: string;
  ok: boolean;
  normalized: string;
  class: SealClass | null;
  errors: string[];
  /** Length band the serial falls into (informational). */
  lengthBand: string;
}

const SEAL_CLASS_LABEL: Record<SealClass, string> = {
  H: 'High-security (ISO 17712 "H") — accepted as a container door seal',
  I: 'Indicative (ISO 17712 "I") — tamper-evidence only, not load-bearing',
  S: 'Security (ISO 17712 "S") — barrier seal, intermediate strength',
};

/**
 * Validate a freight-container seal serial. Accepts 8–13 alphanumeric chars
 * after stripping spaces/dashes. The class (H/I/S) is taken from `cls` when
 * provided, otherwise inferred from a leading class letter.
 */
export function validateSeal(raw: string, cls?: SealClass | string): SealValidation {
  const errors: string[] = [];
  const s = String(raw ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!s) { errors.push('Seal number is empty.'); }
  else if (s.length < 8) errors.push(`Seal serial too short (${s.length} chars; ISO 17712 high-security serials are ≥ 8).`);
  else if (s.length > 13) errors.push(`Seal serial too long (${s.length} chars; > 13 is unusual — verify).`);

  // Infer class: an explicit leading H/I/S that is NOT followed by a digit-only
  // remainder is treated as a class marker.
  let resolved: SealClass | null = null;
  const explicit = (typeof cls === 'string' ? cls.trim().toUpperCase() : cls) as SealClass | '';
  if (explicit === 'H' || explicit === 'I' || explicit === 'S') resolved = explicit;
  else if (s && /^[HIS]/.test(s) && /\d/.test(s.slice(1))) resolved = s[0] as SealClass;

  const ok = errors.length === 0 && s.length >= 8 && s.length <= 13;
  return {
    raw,
    ok,
    normalized: s,
    class: resolved,
    errors,
    lengthBand: s.length < 8 ? 'too short' : s.length <= 10 ? 'standard (8–10)' : s.length <= 13 ? 'extended (11–13)' : 'too long',
  };
}

export function sealClassLabel(cls: SealClass): string {
  return SEAL_CLASS_LABEL[cls];
}

// ---------------------------------------------------------------------------
// 2. ACEP (CSC Automatic Continuous Examination Programme) — 30-month window
// ---------------------------------------------------------------------------
// Under the CSC / IICL ACEP scheme a container is re-inspected at intervals
// not exceeding 30 months from the last inspection. ACEP marks are formatted
// as "ACEP-<country>-<number>", e.g. ACEP-US-001234.

export interface AcepResult {
  raw: string;
  ok: boolean;
  normalized: string;
  country: string | null;
  number: string | null;
  lastInspection: string | null; // ISO yyyy-mm
  nextInspection: string | null; // ISO yyyy-mm
  monthsWindow: number;
  warnings: string[];
}

export const ACEP_WINDOW_MONTHS = 30;

/** Parse an ACEP mark + last-inspection date and compute the next due window. */
export function acepInspect(mark: string, lastInspection?: string): AcepResult {
  const warnings: string[] = [];
  const raw = String(mark ?? '').toUpperCase().trim();
  const m = raw.match(/^ACEP[-\s]?([A-Z]{2})[-\s]?(\d{1,8})$/);
  let country: string | null = null;
  let number: string | null = null;
  let ok = false;
  let normalized = raw;
  if (m) {
    country = m[1]!;
    number = m[2]!.padStart(6, '0');
    normalized = `ACEP-${country}-${number}`;
    ok = true;
  } else {
    warnings.push('ACEP mark should match "ACEP-<CC>-<number>" (e.g. ACEP-US-001234).');
  }

  let lastISO: string | null = null;
  let nextISO: string | null = null;
  if (lastInspection) {
    const d = parseYearMonth(lastInspection);
    if (d) {
      lastISO = `${d.y}-${String(d.m).padStart(2, '0')}`;
      const next = addMonths(d.y, d.m, ACEP_WINDOW_MONTHS);
      nextISO = `${next.y}-${String(next.m).padStart(2, '0')}`;
    } else {
      warnings.push('Last-inspection date must be YYYY-MM.');
    }
  } else if (ok) {
    warnings.push('No last-inspection date supplied — cannot compute the next due window.');
  }

  // Overdue check vs today.
  if (nextISO) {
    const today = todayYearMonth();
    if (cmpYM(nextISO, today) < 0) warnings.push(`ACEP inspection overdue (due ${nextISO}).`);
  }

  return { raw, ok, normalized, country, number, lastInspection: lastISO, nextInspection: nextISO, monthsWindow: ACEP_WINDOW_MONTHS, warnings };
}

function parseYearMonth(s: string): { y: number; m: number } | null {
  const m = String(s).trim().match(/^(\d{4})-(\d{1,2})$/);
  if (!m) return null;
  const y = +m[1]!; const mo = +m[2]!;
  if (mo < 1 || mo > 12) return null;
  return { y, m: mo };
}
function addMonths(y: number, m: number, add: number): { y: number; m: number } {
  const total = (y * 12 + (m - 1)) + add;
  return { y: Math.floor(total / 12), m: (total % 12) + 1 };
}
function todayYearMonth(): string {
  const d = new Date();
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}
function cmpYM(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

// ---------------------------------------------------------------------------
// 3. Reefer setpoint helper — commodity → recommended carriage conditions
// ---------------------------------------------------------------------------
// Curated from the public USDA Agricultural Marketing Service / USPHS carriage
// guides and the Container Owners Association Reefer Cargo Guidelines. Values
// are the commonly published setpoints; always confirm with the shipper's
// carriage instructions and the commodity's USDA/USPHS sheet.

export interface ReeferSpec {
  setpointC: number;
  humidityPct: number | null; // null = run dry (no humidity control)
  ventilationCbmHr: number | null; // fresh-air ventilation for respiring cargo
  frozen: boolean; // frozen goods run "thermostat off" (setpoint, no ventilation)
  notes: string;
}

export const REEFER_COMMODITIES: Readonly<Record<string, { label: string; spec: ReeferSpec }>> = Object.freeze({
  BANANA: { label: 'Bananas', spec: { setpointC: 13.3, humidityPct: 90, ventilationCbmHr: 25, frozen: false, notes: 'Strict 13.0–13.5 °C window — chilling injury < 13 °C.' } },
  APPLE: { label: 'Apples', spec: { setpointC: -1, humidityPct: 90, ventilationCbmHr: 0, frozen: false, notes: 'Near-freezing; CA/MAP common. Avoid freezing the flesh.' } },
  GRAPE: { label: 'Grapes', spec: { setpointC: -1, humidityPct: 90, ventilationCbmHr: 15, frozen: false, notes: 'SO₂ pads widely used for decay control.' } },
  CITRUS: { label: 'Citrus', spec: { setpointC: 4, humidityPct: 85, ventilationCbmHr: 20, frozen: false, notes: 'Oranges ~4 °C; lemons/limes 8–10 °C.' } },
  TOMATO: { label: 'Tomatoes (mature green)', spec: { setpointC: 13, humidityPct: 85, ventilationCbmHr: 25, frozen: false, notes: 'Chilling injury < 12 °C.' } },
  AVOCADO: { label: 'Avocados', spec: { setpointC: 7, humidityPct: 90, ventilationCbmHr: 20, frozen: false, notes: 'Sensitive to chilling; 5–7 °C for ripe, 7–9 °C unripe.' } },
  MEAT_CHILLED: { label: 'Chilled meat', spec: { setpointC: -1, humidityPct: 85, ventilationCbmHr: 0, frozen: false, notes: 'Beef/pork chilled; use controlled atmosphere for long hauls.' } },
  MEAT_FROZEN: { label: 'Frozen meat', spec: { setpointC: -18, humidityPct: null, ventilationCbmHr: 0, frozen: true, notes: 'Frozen; thermostat controls only, no ventilation.' } },
  FISH_FROZEN: { label: 'Frozen fish', spec: { setpointC: -18, humidityPct: null, ventilationCbmHr: 0, frozen: true, notes: 'Deep-frozen; some sashimi-grade carried at -55 °C.' } },
  DAIRY: { label: 'Dairy / cheese', spec: { setpointC: 2, humidityPct: 85, ventilationCbmHr: 0, frozen: false, notes: 'Cheese 2–6 °C; avoid odour cross-contamination.' } },
  PHARMA: { label: 'Pharmaceuticals (2–8 °C)', spec: { setpointC: 5, humidityPct: 50, ventilationCbmHr: 0, frozen: false, notes: 'GDP-compliant cold chain; loggers mandatory.' } },
  WINE: { label: 'Wine', spec: { setpointC: 12, humidityPct: 70, ventilationCbmHr: 0, frozen: false, notes: 'Avoid > 25 °C shocks; cork integrity needs ≥ 60% RH.' } },
  BEVERAGE: { label: 'Beverages', spec: { setpointC: 15, humidityPct: 65, ventilationCbmHr: 0, frozen: false, notes: 'Canned/bottled; protect from freezing.' } },
  ONION: { label: 'Onions', spec: { setpointC: 0, humidityPct: 70, ventilationCbmHr: 30, frozen: false, notes: 'High ventilation; odour taints other cargo.' } },
  POTATO: { label: 'Potatoes', spec: { setpointC: 4, humidityPct: 90, ventilationCbmHr: 20, frozen: false, notes: 'Curing-cured seed/table stock.' } },
});

export function reeferForCommodity(code: string): { label: string; spec: ReeferSpec } | null {
  const k = String(code ?? '').toUpperCase().trim();
  return REEFER_COMMODITIES[k] ?? null;
}

/** Convert a Celsius setpoint to Fahrenheit (display helper). */
export function cToF(c: number): number {
  return Math.round((c * 9) / 5 + 32);
}

// ---------------------------------------------------------------------------
// 4. Floor loading limit (kg/m²) from ISO 1496 internal dimensions
// ---------------------------------------------------------------------------
// The container floor is rated for a uniformly distributed payload. The
// published ISO 668 test is 266 kg per 30.5 cm of floor length (≈ 872 kg/m²
// for a standard floor) — but the *practical* floor load is max payload ÷
// usable floor area. We report both.

export interface FloorLoadResult {
  dimsKey: string;
  floorAreaM2: number | null;
  maxPayloadKg: number;
  /** Uniformly distributed floor load = max payload ÷ floor area. */
  practicalKgPerM2: number | null;
  /** ISO 668 published test floor load (872 kg/m² nominal). */
  isoTestKgPerM2: number;
  /** Wheeled cargo concentrated-load limit (typical 2,730 kg per 30.5 cm axle). */
  isoConcentratedKg: number;
  warnings: string[];
}

export const ISO_FLOOR_TEST_KG_PER_M2 = 872; // 266 kg / 0.305 m (ISO 668 floor test)
export const ISO_CONCENTRATED_KG = 2730; // per 30.5 cm axle (wheeled cargo)

export function floorLoad(dimsKey: string): FloorLoadResult | null {
  const d = CONTAINER_DIMS[dimsKey];
  if (!d) return null;
  const warnings: string[] = [];
  let area: number | null = null;
  if (d.internalLmm != null && d.internalWmm != null) {
    area = Math.round(((d.internalLmm * d.internalWmm) / 1e6) * 100) / 100;
  } else {
    warnings.push('No box floor for this container type (tank/flatrack).');
  }
  const practical = area != null ? Math.round(d.maxPayload / area) : null;
  return {
    dimsKey,
    floorAreaM2: area,
    maxPayloadKg: d.maxPayload,
    practicalKgPerM2: practical,
    isoTestKgPerM2: ISO_FLOOR_TEST_KG_PER_M2,
    isoConcentratedKg: ISO_CONCENTRATED_KG,
    warnings,
  };
}

// ---------------------------------------------------------------------------
// 5. 2D pallet pattern optimizer (mixed-orientation floor packing)
// ---------------------------------------------------------------------------
// Given the container's internal floor (L×W mm) and a pallet footprint (l×w mm),
// find the best mixed-orientation arrangement: split the floor into two bands
// laid in opposite orientations, and report the layout grid + count + floor
// utilization. This is the classic "pallet loading" row-mixing heuristic —
// it beats a single orientation and is within a few % of optimal for typical
// container/pallet ratios.

export interface PalletPattern {
  count: number;
  /** Human-readable grid, e.g. "11×3 lengthwise + 1×3 rotated = 36". */
  layout: string;
  /** Per-band breakdown. */
  bands: Array<{ orient: 'lengthwise' | 'rotated'; cols: number; rows: number; count: number }>;
  floorUsedPct: number;
}

export function palletPattern(
  floorLmm: number,
  floorWmm: number,
  palletLmm: number,
  palletWmm: number,
): PalletPattern {
  // Single-orientation baselines.
  const lenCols = Math.floor(floorLmm / palletLmm);
  const lenRows = Math.floor(floorWmm / palletWmm);
  const rotCols = Math.floor(floorLmm / palletWmm);
  const rotRows = Math.floor(floorWmm / palletLmm);
  const singleLen = lenCols * lenRows;
  const singleRot = rotCols * rotRows;

  // Mixed: a lengthwise band of width palletLmm, then a rotated band in the
  // remaining floor width; and the mirror (rotated band first). Take the best.
  const mixedLenThenRot = banding(floorLmm, floorWmm, palletLmm, palletWmm, 'len');
  const mixedRotThenLen = banding(floorLmm, floorWmm, palletLmm, palletWmm, 'rot');

  const candidates = [
    { count: singleLen, bands: [{ orient: 'lengthwise' as const, cols: lenCols, rows: lenRows, count: singleLen }] },
    { count: singleRot, bands: [{ orient: 'rotated' as const, cols: rotCols, rows: rotRows, count: singleRot }] },
    mixedLenThenRot,
    mixedRotThenLen,
  ];
  let best = candidates[0]!;
  for (const c of candidates) if (c.count > best.count) best = c;

  const layout = best.bands
    .filter((b) => b.count > 0)
    .map((b) => `${b.cols}×${b.rows} ${b.orient}`)
    .join(' + ');
  const floorArea = floorLmm * floorWmm;
  const used = best.count * palletLmm * palletWmm;
  const pct = floorArea > 0 ? Math.round((used / floorArea) * 100) : 0;
  return {
    count: best.count,
    layout: best.layoutLabel ?? layout + (best.bands.length > 1 ? ` = ${best.count}` : ''),
    bands: best.bands,
    floorUsedPct: pct,
  };
}

interface BandCandidate {
  count: number;
  bands: Array<{ orient: 'lengthwise' | 'rotated'; cols: number; rows: number; count: number }>;
  layoutLabel?: string;
}

/** Split the floor width into a first band (orientation `first`) and a rotated band in the remainder. */
function banding(
  floorL: number,
  floorW: number,
  pL: number,
  pW: number,
  first: 'len' | 'rot',
): BandCandidate {
  const firstL = first === 'len' ? pL : pW;
  const firstW = first === 'len' ? pW : pL;
  const secondL = first === 'len' ? pW : pL;
  const secondW = first === 'len' ? pL : pW;

  const bands: Array<{ orient: 'lengthwise' | 'rotated'; cols: number; rows: number; count: number }> = [];
  // How many full rows of the first orientation fit across the floor width?
  const firstRows = Math.floor(floorW / firstL);
  const usedW = firstRows * firstL;
  const remW = floorW - usedW;
  const firstCols = Math.floor(floorL / firstW);
  const firstCount = firstCols * firstRows;
  if (firstCount > 0) bands.push({ orient: first === 'len' ? 'lengthwise' : 'rotated', cols: firstCols, rows: firstRows, count: firstCount });

  // Second orientation in the remaining width.
  const secondRows = Math.floor(remW / secondL);
  const secondCols = Math.floor(floorL / secondW);
  const secondCount = secondCols * secondRows;
  if (secondCount > 0) bands.push({ orient: first === 'len' ? 'rotated' : 'lengthwise', cols: secondCols, rows: secondRows, count: secondCount });

  const total = firstCount + secondCount;
  return { count: total, bands };
}

// ---------------------------------------------------------------------------
// 6. Door clearance / usable volume
// ---------------------------------------------------------------------------
// The nominal CBM ignores door-header height loss and side-wall corrugation.
// Usable volume ≈ internal L × (internal W − 2×corrugation) × min(internal H,
// door H − header). ISO dry-box corrugation ≈ 50 mm/side; door header ≈ 0.

export interface UsableVolumeResult {
  dimsKey: string;
  nominalCbm: number | null;
  usableCbm: number | null;
  doorClearanceMm: { width: number; height: number } | null;
  lossPct: number;
}

export function usableVolume(dimsKey: string, corrugationMm = 50, headerMm = 0): UsableVolumeResult | null {
  const d = CONTAINER_DIMS[dimsKey];
  if (!d) return null;
  if (d.internalLmm == null || d.internalWmm == null || d.internalHmm == null) {
    return { dimsKey, nominalCbm: d.cbm, usableCbm: null, doorClearanceMm: null, lossPct: 0 };
  }
  const effW = d.internalWmm - 2 * corrugationMm;
  const effH = d.doorHmm != null ? Math.min(d.internalHmm, d.doorHmm - headerMm) : d.internalHmm;
  const usable = (d.internalLmm * effW * effH) / 1e9;
  const nominal = d.cbm ?? (d.internalLmm * d.internalWmm * d.internalHmm) / 1e9;
  const lossPct = nominal > 0 ? Math.round((1 - usable / nominal) * 100) : 0;
  return {
    dimsKey,
    nominalCbm: Math.round(nominal * 10) / 10,
    usableCbm: Math.round(usable * 10) / 10,
    doorClearanceMm: d.doorWmm != null && d.doorHmm != null ? { width: d.doorWmm, height: d.doorHmm } : null,
    lossPct,
  };
}

// ---------------------------------------------------------------------------
// 7. IICL damage survey checklist (public IICL-6 container inspection)
// ---------------------------------------------------------------------------
// The IICL Tech 1 / IICL-6 survey divides the container into 7 zones, each with
// a fixed list of defect families. This is the public checklist structure —
// the surveyor ticks each observed defect with a count + photo reference.

export interface IiclDefectFamily {
  code: string; // e.g. F1
  label: string;
}
export interface IiclZone {
  id: string;
  label: string;
  families: ReadonlyArray<IiclDefectFamily>;
}

export const IICL_ZONES: ReadonlyArray<IiclZone> = Object.freeze([
  { id: 'front', label: 'Front end (bulkhead)', families: [{ code: 'FE', label: 'Front wall dents / holes' }, { code: 'FU', label: 'Front understructure' }] },
  { id: 'rear', label: 'Rear end (doors)', families: [{ code: 'DR', label: 'Door panel dents / holes' }, { code: 'DL', label: 'Door locks / hardware' }, { code: 'DS', label: 'Door gaskets / seals' }] },
  { id: 'sideL', label: 'Left side wall', families: [{ code: 'SW', label: 'Side wall dents / holes / bulges' }, { code: 'SR', label: 'Side wall corrugation damage' }] },
  { id: 'sideR', label: 'Right side wall', families: [{ code: 'SW', label: 'Side wall dents / holes / bulges' }, { code: 'SR', label: 'Side wall corrugation damage' }] },
  { id: 'roof', label: 'Roof', families: [{ code: 'RD', label: 'Roof dents / depressions' }, { code: 'RH', label: 'Roof holes / tears' }] },
  { id: 'floor', label: 'Floor', families: [{ code: 'FD', label: 'Floorboard damage / gaps' }, { code: 'FO', label: 'Floor contamination / oil' }] },
  { id: 'under', label: 'Understructure', families: [{ code: 'CR', label: 'Cross-member damage' }, { code: 'SG', label: 'Sill / gooseneck tunnel' }, { code: 'FR', label: 'Floor-socket / freight bracket' }] },
]);

export interface SurveyEntry {
  zoneId: string;
  familyCode: string;
  count: number;
  photoRef?: string;
  note?: string;
}

export interface SurveyReport {
  containerNo: string;
  surveyDate: string;
  surveyor: string;
  entries: SurveyEntry[];
  totalDefects: number;
  zonesAffected: number;
  pass: boolean; // pass = no defects
}

/** Build a survey report from collected entries (pure). */
export function buildSurvey(input: {
  containerNo: string;
  surveyDate: string;
  surveyor: string;
  entries: SurveyEntry[];
}): SurveyReport {
  const entries = input.entries.filter((e) => e.count > 0);
  const total = entries.reduce((s, e) => s + e.count, 0);
  const zones = new Set(entries.map((e) => e.zoneId));
  return {
    containerNo: input.containerNo,
    surveyDate: input.surveyDate,
    surveyor: input.surveyor,
    entries,
    totalDefects: total,
    zonesAffected: zones.size,
    pass: total === 0,
  };
}
