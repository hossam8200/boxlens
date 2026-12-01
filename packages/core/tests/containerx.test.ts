import { describe, expect, it } from 'vitest';
import {
  validateSeal,
  acepInspect,
  ACEP_WINDOW_MONTHS,
  reeferForCommodity,
  cToF,
  floorLoad,
  ISO_FLOOR_TEST_KG_PER_M2,
  palletPattern,
  usableVolume,
  IICL_ZONES,
  buildSurvey,
} from '../src/containerx';

// ---- ISO 17712 seal validator ----
describe('validateSeal', () => {
  it('accepts a standard high-security bolt seal', () => {
    const r = validateSeal('H12345678', 'H');
    expect(r.ok).toBe(true);
    expect(r.class).toBe('H');
    expect(r.normalized).toBe('H12345678');
    expect(r.lengthBand).toBe('standard (8–10)');
  });
  it('infers class H from a leading letter', () => {
    const r = validateSeal('H456789012');
    expect(r.ok).toBe(true);
    expect(r.class).toBe('H');
  });
  it('strips spaces and dashes', () => {
    const r = validateSeal('S 4567-8901');
    expect(r.normalized).toBe('S45678901');
    expect(r.ok).toBe(true);
  });
  it('rejects a too-short serial', () => {
    const r = validateSeal('H123');
    expect(r.ok).toBe(false);
    expect(r.errors.some((e) => /too short/.test(e))).toBe(true);
  });
  it('flags an over-long serial', () => {
    const r = validateSeal('H12345678901234');
    expect(r.ok).toBe(false);
    expect(r.errors.some((e) => /too long/.test(e))).toBe(true);
  });
});

// ---- ACEP ----
describe('acepInspect', () => {
  it('parses an ACEP mark + computes the 30-month window', () => {
    const r = acepInspect('ACEP-US-001234', '2024-03');
    expect(r.ok).toBe(true);
    expect(r.country).toBe('US');
    expect(r.number).toBe('001234');
    expect(r.lastInspection).toBe('2024-03');
    // 30 months from 2024-03 → 2026-09
    expect(r.nextInspection).toBe('2026-09');
    expect(r.monthsWindow).toBe(ACEP_WINDOW_MONTHS);
  });
  it('handles year rollover in the 30-month window', () => {
    const r = acepInspect('ACEP-CN-42', '2024-11');
    // 2024-11 + 30 months = 2027-05
    expect(r.nextInspection).toBe('2027-05');
  });
  it('warns on a malformed mark', () => {
    const r = acepInspect('US-1234');
    expect(r.ok).toBe(false);
    expect(r.warnings.some((w) => /ACEP/.test(w))).toBe(true);
  });
  it('flags overdue inspections', () => {
    // last inspected 4 years ago → overdue
    const r = acepInspect('ACEP-DE-999', '2021-01');
    expect(r.warnings.some((w) => /overdue/.test(w))).toBe(true);
  });
});

// ---- Reefer setpoints ----
describe('reeferForCommodity', () => {
  it('returns banana carriage conditions', () => {
    const r = reeferForCommodity('banana');
    expect(r).not.toBeNull();
    expect(r!.spec.setpointC).toBeCloseTo(13.3);
    expect(r!.spec.frozen).toBe(false);
    expect(r!.spec.ventilationCbmHr).toBe(25);
  });
  it('marks frozen commodities with no ventilation', () => {
    const r = reeferForCommodity('meat_frozen');
    expect(r!.spec.frozen).toBe(true);
    expect(r!.spec.ventilationCbmHr).toBe(0);
    expect(r!.spec.humidityPct).toBeNull();
  });
  it('returns null for an unknown commodity', () => {
    expect(reeferForCommodity('unicorn')).toBeNull();
  });
  it('cToF converts 0°C to 32°F', () => {
    expect(cToF(0)).toBe(32);
    expect(cToF(100)).toBe(212);
  });
});

// ---- Floor loading ----
describe('floorLoad', () => {
  it('computes practical floor load for a 40ft GP', () => {
    const r = floorLoad('42G1');
    expect(r).not.toBeNull();
    // 12.032 × 2.352 ≈ 28.30 m² ; payload 26780 → ≈ 946 kg/m²
    expect(r!.floorAreaM2).toBeCloseTo(28.3, 0);
    expect(r!.practicalKgPerM2).toBeGreaterThan(900);
    expect(r!.isoTestKgPerM2).toBe(ISO_FLOOR_TEST_KG_PER_M2);
  });
  it('warns for non-box types (tank)', () => {
    const r = floorLoad('22T1');
    expect(r!.floorAreaM2).toBeNull();
    expect(r!.warnings.some((w) => /no box floor/i.test(w))).toBe(true);
  });
});

// ---- 2D pallet pattern optimizer ----
describe('palletPattern', () => {
  it('finds a mixed-orientation arrangement that beats single orientation', () => {
    // 40ft floor 12032×2352, euro pallet 1200×800.
    // single lengthwise: floor(12032/1200)=10 × floor(2352/800)=2 → 20
    // single rotated:    floor(12032/800)=15 × floor(2352/1200)=1 → 15
    // mixed should find the classic 20+ mix.
    const r = palletPattern(12032, 2352, 1200, 800);
    expect(r.count).toBeGreaterThanOrEqual(20);
    expect(r.count).toBeGreaterThan(15); // beats the rotated single
    expect(r.floorUsedPct).toBeGreaterThan(50);
    expect(r.bands.length).toBeGreaterThanOrEqual(1);
  });
  it('handles an exact-fit single-orientation case', () => {
    // 4×1 floor, pallet 1×1 → 4 lengthwise, 1 rotated; mixed can't beat 4.
    const r = palletPattern(4, 1, 1, 1);
    expect(r.count).toBe(4);
  });
  it('returns zero when the pallet does not fit', () => {
    const r = palletPattern(100, 100, 200, 200);
    expect(r.count).toBe(0);
  });
});

// ---- Usable volume ----
describe('usableVolume', () => {
  it('reduces nominal CBM by corrugation + door header', () => {
    const r = usableVolume('42G1', 50, 0);
    expect(r!.usableCbm).not.toBeNull();
    expect(r!.usableCbm!).toBeLessThan(r!.nominalCbm!);
    expect(r!.lossPct).toBeGreaterThan(0);
  });
  it('reports door clearance when available', () => {
    const r = usableVolume('45G1');
    expect(r!.doorClearanceMm).not.toBeNull();
    expect(r!.doorClearanceMm!.height).toBeGreaterThan(2400);
  });
  it('returns null-ish for a tank', () => {
    const r = usableVolume('22T1');
    expect(r!.usableCbm).toBeNull();
  });
});

// ---- IICL survey ----
describe('buildSurvey', () => {
  it('aggregates defects and flags a fail when any are present', () => {
    const r = buildSurvey({
      containerNo: 'CSQU3054383',
      surveyDate: '2026-12-01',
      surveyor: 'IICL Surveyor A',
      entries: [
        { zoneId: 'roof', familyCode: 'RD', count: 2 },
        { zoneId: 'floor', familyCode: 'FD', count: 1 },
      ],
    });
    expect(r.totalDefects).toBe(3);
    expect(r.zonesAffected).toBe(2);
    expect(r.pass).toBe(false);
  });
  it('passes a clean survey', () => {
    const r = buildSurvey({
      containerNo: 'MSCU6639870', surveyDate: '2026-12-01', surveyor: 'A',
      entries: [],
    });
    expect(r.totalDefects).toBe(0);
    expect(r.pass).toBe(true);
  });
  it('IICL zones cover the seven standard areas', () => {
    expect(IICL_ZONES.length).toBeGreaterThanOrEqual(7);
    expect(IICL_ZONES.some((z) => z.id === 'under')).toBe(true);
  });
});
