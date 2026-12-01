import { describe, expect, it } from 'vitest';
import {
  buildVermas,
  compareMethods,
  tankMethod2,
  buildAuditEntry,
  verifyAuditEntry,
  fnv1a,
  reconcileBl,
  computeCutOff,
  TERMINAL_CUTOFFS,
  buildSignedDeclaration,
} from '../src/vgmx';

// ---- VERMAS ----
describe('buildVermas', () => {
  it('emits a minimal valid VERMAS EDIFACT message', () => {
    const r = buildVermas({
      containerNo: 'CSQU3054383', sizeType: '42G1', bookingNo: 'BK-123',
      blNo: 'BL-2026-001', vgmKg: 29700, method: 2, weighDate: '2026-12-01',
      shipperCode: 'ACME', carrierCode: 'MAEU', weighingParty: 'Weighbridge A',
    });
    expect(r.warnings).toHaveLength(0);
    expect(r.text).toContain('UNH+');
    expect(r.text).toContain('VERMAS:D:96A:UN');
    expect(r.text).toContain('CSQU3054383');
    expect(r.text).toContain('MEA+AAJ+VGM+KGM:29700');
    expect(r.text).toContain('FTX+AAI+++AAC'); // Method 2 = calculated (AAC)
    expect(r.text).toMatch(/UNT\+\d+\+VGMCSQU3054383/);
    expect(r.segments).toBeGreaterThan(5);
  });
  it('uses AAB qualifier for Method 1 (weighed)', () => {
    const r = buildVermas({ containerNo: 'MSCU6639870', vgmKg: 30100, method: 1, weighDate: '2026-12-01' });
    expect(r.text).toContain('FTX+AAI+++AAB');
  });
  it('warns on a missing container number', () => {
    const r = buildVermas({ containerNo: '', vgmKg: 1000, method: 2, weighDate: '2026-12-01' });
    expect(r.warnings.some((w) => /container/i.test(w))).toBe(true);
  });
});

// ---- Method 1 vs 2 ----
describe('compareMethods', () => {
  it('flags a > 2% divergence', () => {
    const r = compareMethods(30000, 29200); // diff 800 / 30000 ≈ 2.67%
    expect(r.withinTolerance).toBe(false);
    expect(r.diffPct).toBeGreaterThan(2);
    expect(r.verdict).toMatch(/exceeds/);
  });
  it('passes a small divergence within tolerance', () => {
    const r = compareMethods(30000, 29500); // 500/30000 ≈ 1.67%
    expect(r.withinTolerance).toBe(true);
    expect(r.diffPct).toBeLessThanOrEqual(2);
  });
  it('handles one missing method', () => {
    const r = compareMethods(30000, 0);
    expect(r.verdict).toMatch(/one method/i);
  });
});

// ---- Tank hydrostatic Method 2 ----
describe('tankMethod2', () => {
  it('computes VGM = tare + volume×density(temp) + residue', () => {
    // 24000 L gasoil at 0.84 kg/l @ 15°C, carried at 25°C → density drops.
    const r = tankMethod2({
      tareKg: 3650, volumeLitres: 24000, density15: 0.84, tempC: 25, residueKg: 0, maxGrossKg: 30480,
    });
    expect(r.densityAtTemp).toBeLessThan(0.84); // expanded with heat
    const expectedCargo = Math.round(24000 * r.densityAtTemp);
    expect(r.cargoKg).toBe(expectedCargo);
    expect(r.vgm).toBe(3650 + expectedCargo);
    expect(r.within).toBe(true);
  });
  it('flags VGM over max gross', () => {
    const r = tankMethod2({
      tareKg: 3650, volumeLitres: 30000, density15: 1.5, tempC: 15, maxGrossKg: 30480,
    });
    expect(r.vgm).toBeGreaterThan(30480);
    expect(r.within).toBe(false);
    expect(r.warnings.some((w) => /max gross/.test(w))).toBe(true);
  });
});

// ---- Audit log ----
describe('audit entry', () => {
  it('builds a fingerprinted entry that verifies', () => {
    const e = buildAuditEntry({
      containerNo: 'CSQU3054383', vgmKg: 29700, method: 2,
      deviceId: 'WB-A-001', weigher: 'Port Weighbridge A', facility: 'RTM',
      weighedAt: '2026-12-01T10:00:00.000Z',
    });
    expect(e.id).toBe('AUD-CSQU3054383-2026-12-01T10:00:00.000Z');
    expect(e.fingerprint).toHaveLength(8);
    expect(verifyAuditEntry(e)).toBe(true);
  });
  it('detects tampering (changing the VGM must break the fingerprint)', () => {
    const e = buildAuditEntry({
      containerNo: 'MSCU6639870', vgmKg: 30100, method: 1,
      deviceId: 'WB-A-002', weigher: 'B', facility: 'SIN',
    });
    const tampered = { ...e, vgmKg: 99999 };
    expect(verifyAuditEntry(tampered)).toBe(false);
  });
  it('fnv1a is deterministic', () => {
    expect(fnv1a('BoxLens')).toBe(fnv1a('BoxLens'));
    expect(fnv1a('')).toBe('811c9dc5'.slice(0, 8)); // FNV offset basis result
  });
});

// ---- B/L reconciliation ----
describe('reconcileBl', () => {
  it('flags when B/L cargo + tare exceeds VGM (under-declared VGM)', () => {
    const r = reconcileBl(29000, 26000, 3700); // 26000+3700=29700 > 29000
    expect(r.impliedPackingKg).toBeLessThan(0);
    expect(r.verdict).toMatch(/under-declared/i);
    expect(r.warnings.length).toBeGreaterThan(0);
  });
  it('is consistent for a clean declaration', () => {
    const r = reconcileBl(29700, 25000, 3700); // implied packing = 1000
    expect(r.impliedPackingKg).toBe(1000);
    expect(r.verdict).toMatch(/consistent/i);
  });
  it('warns on unusually high implied packing', () => {
    // tare 2000, implied packing 1500 → 75% of tare
    const r = reconcileBl(28500, 25000, 2000); // implied = 1000, that's 50% — borderline
    // implied = 28500-2000-25000 = 1500
    expect(r.impliedPackingKg).toBe(1500);
    expect(r.warnings.some((w) => /high/i.test(w))).toBe(true);
  });
});

// ---- SOLAS terminal cut-off ----
describe('computeCutOff', () => {
  it('computes the deadline hours before the basis milestone', () => {
    const r = computeCutOff('RTM-ECT', '2026-12-05T08:00:00Z');
    expect(r).not.toBeNull();
    // 24h before 2026-12-05T08 → 2026-12-04T08
    expect(r!.deadlineAt).toBe('2026-12-04T08:00:00.000Z');
    expect(r!.status).toBe('pending');
  });
  it('flags a late filing', () => {
    const r = computeCutOff('RTM-ECT', '2026-12-05T08:00:00Z', '2026-12-04T10:00:00Z');
    expect(r!.status).toBe('late');
    expect(r!.penaltyUsd).toBe(75);
  });
  it('passes an on-time filing', () => {
    const r = computeCutOff('RTM-ECT', '2026-12-05T08:00:00Z', '2026-12-03T10:00:00Z');
    expect(r!.status).toBe('on-time');
    expect(r!.penaltyUsd).toBe(0);
  });
  it('returns null for an unknown terminal', () => {
    expect(computeCutOff('NOPE', '2026-12-05T08:00:00Z')).toBeNull();
  });
  it('carries the seven major terminals', () => {
    expect(TERMINAL_CUTOFFS.length).toBe(7);
  });
});

// ---- Signed declaration composition ----
describe('buildSignedDeclaration', () => {
  it('pairs a SOLAS declaration with a verifying audit entry', () => {
    const s = buildSignedDeclaration({
      shipper: 'ACME', bookingNo: 'BK1', blNo: 'BL1', containerNo: 'CSQU3054383',
      sizeType: '42G1', vgm: 29700, method: 2, weigher: 'WB A',
      weighDate: '2026-12-01', signature: 'WB A',
    }, 'WB-A-001');
    expect(s.declaration.containerNo).toBe('CSQU3054383');
    expect(s.audit.deviceId).toBe('WB-A-001');
    expect(verifyAuditEntry(s.audit)).toBe(true);
  });
});
