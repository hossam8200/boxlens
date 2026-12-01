// Real-data tests for the extended @boxlens/core VGM module (Method 1, line
// items, SOLAS declaration, CSV bulk parse, weighing-method metadata).
import { describe, it, expect } from 'vitest';
import { vgm } from '@boxlens/core';

const {
  computeMethod1,
  computeMethod2,
  lineItemTotals,
  buildDeclaration,
  parseVgmCsv,
  WEIGHING_METHODS,
} = vgm;

describe('vgm.computeMethod1 — weigh the packed container', () => {
  it('returns the scale reading for a valid mass', () => {
    expect(computeMethod1(30000)).toBe(30000);
    expect(computeMethod1(29847.5)).toBe(29847.5);
  });
  it('returns 0 for negative / non-finite input', () => {
    expect(computeMethod1(-5)).toBe(0);
    expect(computeMethod1(NaN)).toBe(0);
    expect(computeMethod1(Infinity)).toBe(0);
  });
});

describe('vgm.computeMethod2 — still works (regression)', () => {
  it('tare + cargo = VGM', () => {
    expect(computeMethod2(3700, 26000)).toBe(29700);
  });
});

describe('vgm.lineItemTotals', () => {
  it('sums pieces × unit weight across lines', () => {
    const r = lineItemTotals([
      { description: 'Pallets', pieces: 10, unitWeightKg: 1200 },
      { description: 'Cartons', pieces: 50, unitWeightKg: 8 },
    ]);
    expect(r.totalKg).toBe(12400); // 12000 + 400
    expect(r.totalPieces).toBe(60);
    expect(r.lineCount).toBe(2);
  });
  it('handles empty list', () => {
    const r = lineItemTotals([]);
    expect(r.totalKg).toBe(0);
    expect(r.totalPieces).toBe(0);
    expect(r.lineCount).toBe(0);
  });
  it('treats negative pieces as zero (no negative weight)', () => {
    const r = lineItemTotals([{ description: 'x', pieces: -5, unitWeightKg: 100 }]);
    expect(r.totalKg).toBe(0);
    expect(r.totalPieces).toBe(0);
  });
});

describe('vgm.buildDeclaration — SOLAS VI/2 record', () => {
  const baseInput = {
    shipper: 'ACME Logistics',
    bookingNo: 'BK-1001',
    blNo: 'BL-2026-001',
    containerNo: 'CSQU3054383',
    sizeType: '42G1',
    vgm: 29700,
    method: 2 as const,
    weigher: 'Port Weighbridge A',
    weighDate: '2026-12-01',
    signature: 'J. Shipper',
  };
  it('produces a within-limits declaration when VGM ≤ maxGross', () => {
    const d = buildDeclaration(baseInput, 30480);
    expect(d.withinLimits).toBe(true);
    expect(d.warnings).toHaveLength(0);
    expect(d.unit).toBe('kg');
    expect(d.maxGross).toBe(30480);
    expect(d.id).toContain('CSQU3054383');
    expect(d.id).toContain('2026-12-01');
    expect(d.id).toContain('29700');
    expect(d.issuedAt).toBeTruthy();
  });
  it('flags over-limit when VGM exceeds maxGross', () => {
    const d = buildDeclaration({ ...baseInput, vgm: 31000 }, 30480);
    expect(d.withinLimits).toBe(false);
    expect(d.warnings.some((w) => w.includes('exceeds max gross'))).toBe(true);
  });
  it('warns on missing required fields', () => {
    const d = buildDeclaration({ ...baseInput, containerNo: '', weigher: '', vgm: 0 }, 30480);
    expect(d.warnings.some((w) => w.includes('Container number'))).toBe(true);
    expect(d.warnings.some((w) => w.includes('Weigher'))).toBe(true);
    expect(d.warnings.some((w) => w.includes('VGM must be'))).toBe(true);
  });
});

describe('vgm.parseVgmCsv — bulk upload', () => {
  it('parses a clean CSV with header', () => {
    const csv = 'containerNo,vgm,method\nCSQU3054383,29700,2\nMSCU6639870,30100,1';
    const r = parseVgmCsv(csv);
    expect(r.rows).toHaveLength(2);
    expect(r.errors).toHaveLength(0);
    expect(r.rows[0]!.containerNo).toBe('CSQU3054383');
    expect(r.rows[0]!.vgm).toBe(29700);
    expect(r.rows[0]!.method).toBe(2);
    expect(r.rows[1]!.method).toBe(1);
  });
  it('uppercases container numbers', () => {
    const r = parseVgmCsv('csqu3054383,29700,2');
    expect(r.rows[0]!.containerNo).toBe('CSQU3054383');
  });
  it('captures tare/cargo when present (Method 2 rows)', () => {
    const r = parseVgmCsv('CSQU3054383,29700,2,3700,26000');
    expect(r.rows[0]!.tare).toBe(3700);
    expect(r.rows[0]!.cargo).toBe(26000);
  });
  it('reports an error for non-numeric VGM', () => {
    const r = parseVgmCsv('CSQU3054383,abc,2');
    expect(r.rows).toHaveLength(0);
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0]).toContain('invalid VGM');
  });
  it('reports an error for method other than 1 or 2', () => {
    const r = parseVgmCsv('CSQU3054383,29700,3');
    expect(r.errors[0]).toContain('method must be 1 or 2');
  });
  it('skips blank lines without erroring', () => {
    const r = parseVgmCsv('\nCSQU3054383,29700,2\n\nMSCU6639870,30100,1\n');
    expect(r.rows).toHaveLength(2);
    expect(r.errors).toHaveLength(0);
  });
});

describe('vgm.WEIGHING_METHODS metadata', () => {
  it('lists both SOLAS methods', () => {
    expect(WEIGHING_METHODS).toHaveLength(2);
    const ids = WEIGHING_METHODS.map((m) => m.id).sort();
    expect(ids).toEqual([1, 2]);
  });
  it('Method 1 requires a scale reading; Method 2 requires tare + cargo', () => {
    const m1 = WEIGHING_METHODS.find((m) => m.id === 1)!;
    const m2 = WEIGHING_METHODS.find((m) => m.id === 2)!;
    expect(m1.requires).toContain('scaleReading');
    expect(m2.requires).toContain('tare');
    expect(m2.requires).toContain('cargo');
  });
});
