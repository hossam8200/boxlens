// VGM (Verified Gross Mass) Method 2 — SOLAS regulation VI/2.
// Method 2: VGM = tare + (cargo + packing + dunnage). Here `cargo` carries the
// combined cargo + packing + dunnage weight, as in the production UI.

import type { VgmResult } from './types';

/** Compute the Method 2 VGM from tare and combined cargo weight. */
export function computeMethod2(tare: number, cargo: number): number {
  return tare + cargo;
}

/**
 * Check a computed VGM against the container's limits. Returns warning strings
 * (empty array = within limits). Checks max gross (VGM) and max payload (cargo).
 */
export function checkLimits(
  vgm: number,
  cargo: number,
  maxGross: number,
  maxPayload: number,
): string[] {
  const w: string[] = [];
  if (vgm > maxGross) w.push(`VGM (${vgm}) exceeds max gross mass (${maxGross}).`);
  if (cargo > maxPayload) w.push(`Cargo (${cargo}) exceeds max payload (${maxPayload}).`);
  return w;
}

/** Combined Method 2 computation + limit check. */
export function evaluate(
  tare: number,
  cargo: number,
  maxGross: number,
  maxPayload: number,
): VgmResult {
  const vgm = computeMethod2(tare, cargo);
  const warnings = checkLimits(vgm, cargo, maxGross, maxPayload);
  return { tare, cargo, vgm, within: warnings.length === 0, warnings };
}

// ---- Method 1 (weigh the packed container) ----

/** Compute the Method 1 VGM from a weighbridge / axle-weigher scale reading. */
export function computeMethod1(scaleReadingKg: number): number {
  if (!Number.isFinite(scaleReadingKg) || scaleReadingKg < 0) return 0;
  return scaleReadingKg;
}

// ---- Cargo line-item totals (Method 2 helper) ----

export interface CargoItem {
  description: string;
  pieces: number;
  unitWeightKg: number;
}

export interface LineItemTotals {
  totalKg: number;
  totalPieces: number;
  lineCount: number;
}

/** Sum cargo weight across line items (each line = pieces × unit weight). */
export function lineItemTotals(items: readonly CargoItem[]): LineItemTotals {
  let totalKg = 0;
  let totalPieces = 0;
  for (const it of items) {
    const pieces = Math.max(0, Math.floor(it.pieces) || 0);
    const unit = Math.max(0, it.unitWeightKg) || 0;
    totalKg += pieces * unit;
    totalPieces += pieces;
  }
  return {
    totalKg: Math.round(totalKg * 100) / 100,
    totalPieces,
    lineCount: items.length,
  };
}

// ---- SOLAS declaration ----

export interface VgmDeclarationInput {
  shipper: string;
  bookingNo: string;
  blNo: string;
  containerNo: string;
  sizeType: string;
  vgm: number;
  method: 1 | 2;
  weigher: string;
  weighDate: string; // ISO yyyy-mm-dd
  signature: string;
}

export interface VgmDeclaration extends VgmDeclarationInput {
  id: string;
  unit: 'kg';
  maxGross?: number;
  withinLimits: boolean;
  warnings: string[];
  issuedAt: string; // ISO timestamp
}

/** Build a SOLAS VI/2 VGM declaration record (with limit check when maxGross given). */
export function buildDeclaration(
  input: VgmDeclarationInput,
  maxGross?: number,
): VgmDeclaration {
  const warnings: string[] = [];
  if (!input.containerNo) warnings.push('Container number is required.');
  if (!input.vgm || input.vgm <= 0) warnings.push('VGM must be a positive mass.');
  if (!input.weigher) warnings.push('Weigher / authorised party is required.');
  if (!input.weighDate) warnings.push('Weigh date is required.');
  let withinLimits = true;
  if (maxGross && maxGross > 0) {
    if (input.vgm > maxGross) {
      withinLimits = false;
      warnings.push(`VGM (${input.vgm} kg) exceeds max gross mass (${maxGross} kg).`);
    }
  }
  const id = `VGM-${input.containerNo}-${input.weighDate}-${Math.round(input.vgm)}`;
  return {
    ...input,
    id,
    unit: 'kg',
    maxGross,
    withinLimits,
    warnings,
    issuedAt: new Date().toISOString(),
  };
}

// ---- Weighing-method metadata ----

export const WEIGHING_METHODS: ReadonlyArray<{
  id: 1 | 2;
  label: string;
  desc: string;
  requires: string[];
}> = Object.freeze([
  {
    id: 2,
    label: 'Method 2 — Calculation',
    desc: 'Sum of all cargo + packing + dunnage + certified tare. Requires a documented tare for the container.',
    requires: ['tare', 'cargo'],
  },
  {
    id: 1,
    label: 'Method 1 — Weighing',
    desc: 'Weigh the packed, sealed container on a calibrated weighbridge (or axle weigher).',
    requires: ['scaleReading'],
  },
]);

// ---- CSV bulk VGM upload ----

export interface VgmCsvRow {
  containerNo: string;
  vgm: number;
  method: 1 | 2;
  tare?: number;
  cargo?: number;
  raw: string;
}

export interface VgmCsvResult {
  rows: VgmCsvRow[];
  errors: string[];
}

/**
 * Parse a bulk VGM CSV. Expected header: containerNo,vgm,method,tare,cargo
 * (tare/cargo optional; method is 1 or 2). Returns one row per good line and a
 * list of human-readable errors (1-indexed line numbers) for bad ones. Blank
 * lines + the header row are skipped.
 */
export function parseVgmCsv(text: string): VgmCsvResult {
  const rows: VgmCsvRow[] = [];
  const errors: string[] = [];
  const lines = String(text ?? '').split(/\r?\n/);
  let headerSeen = false;
  for (let i = 0; i < lines.length; i++) {
    const lineNo = i + 1;
    const raw = lines[i]!.trim();
    if (!raw) continue;
    const cells = raw.split(',').map((c) => c.trim());
    // Skip a header row (first non-blank line containing "container").
    if (!headerSeen && /container/i.test(cells[0] ?? '')) {
      headerSeen = true;
      continue;
    }
    headerSeen = true;
    const [c, v, m, t, cg] = cells;
    if (!c) { errors.push(`Line ${lineNo}: missing container number.`); continue; }
    const vgmVal = Number(v);
    const methodVal = Number(m);
    if (!Number.isFinite(vgmVal) || vgmVal <= 0) {
      errors.push(`Line ${lineNo}: invalid VGM for ${c} ("${v ?? ''}").`);
      continue;
    }
    if (methodVal !== 1 && methodVal !== 2) {
      errors.push(`Line ${lineNo}: method must be 1 or 2 for ${c} ("${m ?? ''}").`);
      continue;
    }
    rows.push({
      containerNo: c.toUpperCase(),
      vgm: Math.round(vgmVal),
      method: methodVal as 1 | 2,
      tare: t && Number.isFinite(Number(t)) ? Number(t) : undefined,
      cargo: cg && Number.isFinite(Number(cg)) ? Number(cg) : undefined,
      raw,
    });
  }
  return { rows, errors };
}
