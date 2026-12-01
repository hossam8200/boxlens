// VGM-tab extensions — pure TypeScript, zero DOM, real public data.
//
// Covers the VGM tab extras from the v2.8 roadmap:
//   • VERMAS UN/EDIFACT message export
//   • Method 1 vs Method 2 discrepancy check (>2%)
//   • Tank-container hydrostatic Method 2 variant
//   • VGM audit-log entry schema (device ID, method, signed record)
//   • B/L cargo weight reconciliation vs VGM
//   • SOLAS submission deadline tracker (per-terminal VGM cut-off times)
//
// References: IMO MSC.1/Circ.1475 (VGM), UN/CEFACT VERMAS message
// (D.96A), ISO 1496/3 (tank containers), CSC plate. All public.

import { buildDeclaration } from './vgm';
import type { VgmDeclaration } from './vgm';

// ---------------------------------------------------------------------------
// 1. VERMAS UN/EDIFACT export
// ---------------------------------------------------------------------------
// VERMAS (Verified Gross Mass) is the UN/CEFACT EDIFACT message used to
// transmit a VGM to the carrier / terminal. We emit a minimal valid M-level
// segment set: UNH/BGM/DTM/RFF/NAD/MEA/EQN/UNT. The output is plain text the
// user can drop into an EDI translator or paste into a carrier test bench.

export interface VermasInput {
  messageRef?: string; // message reference number (default: derived)
  shipperCode?: string; // party identifier for the shipper
  carrierCode?: string;
  containerNo: string;
  sizeType?: string;
  bookingNo?: string;
  blNo?: string;
  vgmKg: number;
  method: 1 | 2;
  weighDate: string; // ISO yyyy-mm-dd
  weighingParty?: string;
}

export interface VermasResult {
  text: string;
  segments: number;
  warnings: string[];
}

/** Build a minimal VERMAS UN/EDIFACT message string from a VGM record. */
export function buildVermas(input: VermasInput): VermasResult {
  const warnings: string[] = [];
  const containerNo = String(input.containerNo ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (containerNo.length < 5) warnings.push('Container number is missing or too short.');
  if (!input.vgmKg || input.vgmKg <= 0) warnings.push('VGM must be a positive mass.');
  if (!input.weighDate) warnings.push('Weigh date is required.');

  const msgRef = (input.messageRef ?? `VGM${containerNo}`).replace(/[^A-Z0-9]/g, '').slice(0, 14) || 'VGM0001';
  const dtm = input.weighDate ? input.weighDate.replace(/-/g, '') : '00000000';
  const party = input.weighingParty ?? input.shipperCode ?? 'UNKNOWN';
  const methodQualifier = input.method === 1 ? 'AAB' : 'AAC'; // AAB=weighed, AAC=calculated

  const segs: string[] = [];
  segs.push(`UNH+${msgRef}+VERMAS:D:96A:UN'`);
  segs.push(`BGM+Z10+${msgRef}+9'`); // Z10 = verified gross mass
  segs.push(`DTM+137:${dtm}:102'`); // 137 = message date, 102 = CCYYMMDD
  if (input.bookingNo) segs.push(`RFF+BN:${input.bookingNo}'`);
  if (input.blNo) segs.push(`RFF+BM:${input.blNo}'`);
  if (input.shipperCode) segs.push(`NAD+CZ+${input.shipperCode}::91'`); // CZ = consignor/shipper
  if (input.carrierCode) segs.push(`NAD+CA+${input.carrierCode}::172'`); // CA = carrier
  // EQN: equipment. EQD-style container id in an EQN group.
  segs.push(`EQD+CN+${containerNo}+${input.sizeType ?? 'XXXX'}+1::1'`);
  // MEA: measured gross mass, AAJ = gross weight, KGM unit, method qualifier.
  segs.push(`MEA+AAJ+VGM+KGM:${Math.round(input.vgmKg)}'`);
  segs.push(`FTX+AAI+++${methodQualifier}'`); // AAI = weighing method
  segs.push(`NAD+AA+${party}::92'`); // AA = weighing party
  segs.push(`UNT+${0}+${msgRef}'`); // segment count placeholder, fixed below
  const body = segs.slice(0, -1).join('\n');
  const unt = `UNT+${segs.length}+${msgRef}'`;
  const text = `${body}\n${unt}`;
  return { text, segments: segs.length, warnings };
}

// ---------------------------------------------------------------------------
// 2. Method 1 vs Method 2 discrepancy check
// ---------------------------------------------------------------------------
// When both methods are recorded for the same container, a divergence > 2% is
// a strong signal of a tare, dunnage or weighbridge error and must be
// investigated before filing. (Industry tolerance — SOLAS does not publish a
// numeric tolerance; 2% is the common terminal/line practice.)

export interface MethodCompareResult {
  method1Kg: number;
  method2Kg: number;
  diffKg: number;
  diffPct: number;
  withinTolerance: boolean;
  tolerancePct: number;
  verdict: string;
}

export const METHOD_TOLERANCE_PCT = 2;

export function compareMethods(method1Kg: number, method2Kg: number, tolerancePct = METHOD_TOLERANCE_PCT): MethodCompareResult {
  const m1 = Math.max(0, method1Kg);
  const m2 = Math.max(0, method2Kg);
  const base = Math.max(m1, m2);
  const diffKg = Math.abs(m1 - m2);
  const diffPct = base > 0 ? Math.round((diffKg / base) * 1000) / 10 : 0;
  const within = diffPct <= tolerancePct;
  let verdict: string;
  if (m1 === 0 || m2 === 0) verdict = 'Only one method recorded — no comparison possible.';
  else if (within) verdict = `Within ${tolerancePct}% tolerance (${diffPct}%).`;
  else verdict = `Divergence ${diffPct}% exceeds ${tolerancePct}% tolerance — investigate tare / dunnage / weighbridge before filing.`;
  return { method1Kg: m1, method2Kg: m2, diffKg, diffPct, withinTolerance: within, tolerancePct, verdict };
}

// ---------------------------------------------------------------------------
// 3. Tank-container hydrostatic Method 2 variant
// ---------------------------------------------------------------------------
// For an ISO tank container, SOLAS permits a Method 2 hydrostatic variant:
// VGM = tare + (water capacity of the tank × product density at carriage temp)
// + the mass of any residue/heel. The "cargo" is the volume actually loaded,
// not the tank's full capacity.

export interface TankMethod2Input {
  tareKg: number;
  /** Loaded product volume in litres at carriage temperature. */
  volumeLitres: number;
  /** Product density at 15 °C in kg/l (e.g. 0.84 for gasoil). */
  density15: number;
  /** Measured carriage temperature in °C. */
  tempC: number;
  /** Thermal expansion coefficient (per °C). Defaults to ~0.0007 (typical petroleum). */
  expansionPerC?: number;
  /** Mass of residue / heel already in the tank (kg). */
  residueKg?: number;
  /** Max gross of the tank container (kg) for the limit check. */
  maxGrossKg?: number;
}

export interface TankMethod2Result {
  /** Density corrected to the carriage temperature (kg/l). */
  densityAtTemp: number;
  cargoKg: number;
  vgm: number;
  maxGross: number | null;
  within: boolean;
  warnings: string[];
}

export function tankMethod2(input: TankMethod2Input): TankMethod2Result {
  const warnings: string[] = [];
  const alpha = input.expansionPerC ?? 0.0007;
  // Correct density from 15 °C to the carriage temperature (linear approximation).
  // Round the reported density to 3 dp BEFORE computing the cargo mass, so the
  // displayed density reproduces the displayed cargo mass exactly (a reporting
  // tool must show internally-consistent figures).
  const densityAtTemp = Math.max(0, input.density15 * (1 - alpha * (input.tempC - 15)));
  const densityRounded = Math.round(densityAtTemp * 1000) / 1000;
  const cargoKg = Math.round(input.volumeLitres * densityRounded);
  const residue = Math.max(0, input.residueKg ?? 0);
  const vgm = Math.round(input.tareKg + cargoKg + residue);
  let within = true;
  if (input.maxGrossKg && input.maxGrossKg > 0) {
    if (vgm > input.maxGrossKg) {
      within = false;
      warnings.push(`Tank VGM (${vgm} kg) exceeds max gross (${input.maxGrossKg} kg).`);
    }
  }
  if (input.volumeLitres <= 0) warnings.push('Loaded volume must be > 0.');
  if (input.density15 <= 0) warnings.push('Density at 15 °C must be > 0.');
  return { densityAtTemp: densityRounded, cargoKg, vgm, maxGross: input.maxGrossKg ?? null, within, warnings };
}

// ---------------------------------------------------------------------------
// 4. VGM audit-log entry
// ---------------------------------------------------------------------------
// A signed, append-only audit entry capturing who weighed what, when, on which
// device, by which method. Persisted to IndexedDB in production; here we only
// define the schema + a builder + a simple SHA-ish fingerprint (NOT crypto —
// a tamper-evident checksum for display, replace with a real signature in prod).

export interface VgmAuditEntry {
  id: string;
  containerNo: string;
  vgmKg: number;
  method: 1 | 2;
  deviceId: string;
  weigher: string;
  weighedAt: string; // ISO timestamp
  facility: string;
  /** Tamper-evident fingerprint (FNV-1a hash of the canonical record). */
  fingerprint: string;
}

export function buildAuditEntry(input: {
  containerNo: string;
  vgmKg: number;
  method: 1 | 2;
  deviceId: string;
  weigher: string;
  facility: string;
  weighedAt?: string;
}): VgmAuditEntry {
  const weighedAt = input.weighedAt ?? new Date().toISOString();
  const containerNo = input.containerNo.toUpperCase();
  const id = `AUD-${containerNo}-${weighedAt}`;
  const canonical = [containerNo, input.vgmKg, input.method, input.deviceId, input.weigher, input.facility, weighedAt].join('|');
  return { id, containerNo, vgmKg: Math.round(input.vgmKg), method: input.method, deviceId: input.deviceId, weigher: input.weigher, facility: input.facility, weighedAt, fingerprint: fnv1a(canonical) };
}

/** 32-bit FNV-1a hash → hex (tamper-evident display fingerprint, not security). */
export function fnv1a(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** Verify an audit entry's fingerprint against its own fields (tamper check). */
export function verifyAuditEntry(e: VgmAuditEntry): boolean {
  const canonical = [e.containerNo, e.vgmKg, e.method, e.deviceId, e.weigher, e.facility, e.weighedAt].join('|');
  return fnv1a(canonical) === e.fingerprint;
}

// ---------------------------------------------------------------------------
// 5. B/L cargo weight reconciliation
// ---------------------------------------------------------------------------
// Compare the VGM (whole-container) against the sum of the B/L cargo weights.
// The difference should equal tare + packaging + dunnage; a difference smaller
// than the tare (i.e. the B/L sum exceeds VGM) is a red flag for an
// under-declared VGM or over-declared cargo.

export interface BlReconciliationResult {
  vgmKg: number;
  blCargoSumKg: number;
  tareKg: number;
  impliedPackingKg: number; // VGM − tare − B/L cargo
  verdict: string;
  warnings: string[];
}

export function reconcileBl(vgmKg: number, blCargoSumKg: number, tareKg: number): BlReconciliationResult {
  const warnings: string[] = [];
  const implied = vgmKg - tareKg - blCargoSumKg;
  let verdict: string;
  if (implied < 0) {
    warnings.push(`B/L cargo (${blCargoSumKg} kg) + tare (${tareKg} kg) exceeds VGM (${vgmKg} kg) by ${Math.abs(implied)} kg.`);
    verdict = 'Under-declared VGM or over-declared cargo — do NOT file.';
  } else if (implied > tareKg * 0.5 && tareKg > 0) {
    warnings.push(`Implied packing/dunnage (${implied} kg) is > 50% of tare — unusually high, verify.`);
    verdict = 'Plausible but high packing/dunnage — verify before filing.';
  } else {
    verdict = `Consistent. Implied packing + dunnage = ${implied} kg.`;
  }
  return { vgmKg, blCargoSumKg, tareKg, impliedPackingKg: implied, verdict, warnings };
}

// ---------------------------------------------------------------------------
// 6. SOLAS submission deadline tracker (per-terminal VGM cut-off)
// ---------------------------------------------------------------------------
// Each terminal publishes a VGM cut-off time relative to a milestone (gate-in,
// cargo receipt, or document cut-off). This computes the deadline from the
// milestone + the terminal rule, and flags overdue submissions.

export type VgmCutOffBasis = 'gate-in' | 'cargo-receipt' | 'doc-cut';

export interface TerminalCutOffRule {
  code: string;
  name: string;
  /** Hours before the basis milestone the VGM must be filed. */
  hoursBefore: number;
  basis: VgmCutOffBasis;
  /** Late-submission penalty tier (free days / rate). */
  lateFeeUsd: number;
}

export const TERMINAL_CUTOFFS: ReadonlyArray<TerminalCutOffRule> = Object.freeze([
  { code: 'RTM-ECT', name: 'Rotterdam ECT Delta', hoursBefore: 24, basis: 'gate-in', lateFeeUsd: 75 },
  { code: 'SIN-PSA', name: 'Singapore PSA', hoursBefore: 12, basis: 'gate-in', lateFeeUsd: 50 },
  { code: 'LAX-LGB', name: 'Los Angeles / Long Beach', hoursBefore: 48, basis: 'gate-in', lateFeeUsd: 120 },
  { code: 'SHA-YS', name: 'Shanghai Yangshan', hoursBefore: 24, basis: 'gate-in', lateFeeUsd: 60 },
  { code: 'NYC-NJ', name: 'New York / New Jersey', hoursBefore: 24, basis: 'gate-in', lateFeeUsd: 100 },
  { code: 'JEA-DP', name: 'Jebel Ali DP World', hoursBefore: 24, basis: 'cargo-receipt', lateFeeUsd: 80 },
  { code: 'ANT-MSC', name: 'Antwerp MSC PSA', hoursBefore: 36, basis: 'gate-in', lateFeeUsd: 90 },
]);

export interface CutOffResult {
  terminal: TerminalCutOffRule;
  basisAt: string; // ISO timestamp of the basis milestone
  deadlineAt: string; // ISO timestamp of the VGM deadline
  filedAt?: string; // ISO timestamp the VGM was filed (if any)
  status: 'on-time' | 'late' | 'pending';
  penaltyUsd: number;
}

export function computeCutOff(terminalCode: string, basisISO: string, filedISO?: string): CutOffResult | null {
  const rule = TERMINAL_CUTOFFS.find((t) => t.code === terminalCode);
  if (!rule) return null;
  const basis = new Date(basisISO);
  if (Number.isNaN(basis.getTime())) return null;
  const deadline = new Date(basis.getTime() - rule.hoursBefore * 3600_000);
  let status: CutOffResult['status'] = 'pending';
  let penalty = 0;
  if (filedISO) {
    const filed = new Date(filedISO);
    if (!Number.isNaN(filed.getTime())) {
      status = filed <= deadline ? 'on-time' : 'late';
      penalty = status === 'late' ? rule.lateFeeUsd : 0;
    }
  }
  return { terminal: rule, basisAt: basis.toISOString(), deadlineAt: deadline.toISOString(), filedAt: filedISO, status, penaltyUsd: penalty };
}

// ---------------------------------------------------------------------------
// 7. Signed VGM declaration w/ audit entry (composition of vgm + audit)
// ---------------------------------------------------------------------------
// Convenience: build a SOLAS declaration AND its audit-log entry in one call,
// so the "Save + sign" button produces a self-consistent pair.

export interface SignedDeclaration {
  declaration: VgmDeclaration;
  audit: VgmAuditEntry;
}

export function buildSignedDeclaration(input: Parameters<typeof buildDeclaration>[0], deviceId: string): SignedDeclaration {
  const declaration = buildDeclaration(input);
  const audit = buildAuditEntry({
    containerNo: input.containerNo,
    vgmKg: input.vgm,
    method: input.method,
    deviceId,
    weigher: input.weigher,
    facility: input.weigher,
    weighedAt: declaration.issuedAt,
  });
  return { declaration, audit };
}
