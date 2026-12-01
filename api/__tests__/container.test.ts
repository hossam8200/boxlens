// Real-data tests for the new @boxlens/core container capacity module.
import { describe, it, expect } from 'vitest';
import { container } from '@boxlens/core';

const {
  cbm,
  palletFit,
  cartonFit,
  volumetricWeight,
  utilization,
  maxPayloadCalc,
  CONTAINER_DIMS,
  listContainerDims,
  PALLETS,
  VOL_WEIGHT_FACTORS,
} = container;

describe('container.cbm — volume from mm dimensions', () => {
  it('computes the 20′DV internal volume (33.196 m³ from 5898×2352×2393 mm)', () => {
    // 5898 × 2352 × 2393 = 33,195,925,728 mm³ → 33.196 m³ (3-dp round)
    expect(cbm(5898, 2352, 2393)).toBe(33.196);
  });
  it('computes a 1 m³ cube from 1000×1000×1000 mm', () => {
    expect(cbm(1000, 1000, 1000)).toBe(1);
  });
  it('computes a 600×400×400 mm carton (0.096 m³)', () => {
    expect(cbm(600, 400, 400)).toBe(0.096);
  });
});

describe('container.palletFit — floor packing', () => {
  it('fits 8 EU pallets in a 20′DV (4×2 lengthwise)', () => {
    const r = palletFit('22G1', 'eu');
    expect(r).not.toBeNull();
    expect(r!.count).toBe(8);
    expect(r!.layout).toContain('4×2');
    expect(r!.floorUsedPct).toBeGreaterThan(50);
  });
  it('fits 20 EU pallets in a 40′DV (simple-pack lower bound)', () => {
    // Simple floor-packing gives 20; pinwheel stowage achieves 24 in practice.
    const r = palletFit('42G1', 'eu');
    expect(r!.count).toBe(20);
  });
  it('returns null for an unknown container key', () => {
    expect(palletFit('ZZZ', 'eu')).toBeNull();
  });
  it('returns count 0 for a non-box container (tank)', () => {
    const r = palletFit('22T1', 'eu');
    expect(r!.count).toBe(0);
  });
});

describe('container.cartonFit — floor × height packing', () => {
  it('fits 500 cartons (600×400×400) in a 40′DV — 100/layer × 5 layers', () => {
    const r = cartonFit('42G1', 600, 400, 400);
    expect(r).not.toBeNull();
    expect(r!.perLayer).toBe(100);
    expect(r!.layers).toBe(5);
    expect(r!.count).toBe(500);
    expect(r!.usedCbm).toBe(48); // 500 × 0.096
    expect(r!.utilizationPct).toBe(71); // 48 / 67.5
  });
  it('returns null when any dimension is zero', () => {
    expect(cartonFit('42G1', 600, 0, 400)).toBeNull();
  });
});

describe('container.volumetricWeight — mode factors', () => {
  it('1 m³ air freight = 167 kg (IATA)', () => {
    expect(volumetricWeight(1000, 1000, 1000, 'air')).toBe(167);
  });
  it('1 m³ sea freight = 1000 kg', () => {
    expect(volumetricWeight(1000, 1000, 1000, 'sea')).toBe(1000);
  });
  it('1 m³ courier = 200 kg (5000 cm³/kg)', () => {
    expect(volumetricWeight(1000, 1000, 1000, 'courier')).toBe(200);
  });
  it('1 m³ road = 333 kg', () => {
    expect(volumetricWeight(1000, 1000, 1000, 'road')).toBe(333);
  });
  it('factors table is complete', () => {
    expect(VOL_WEIGHT_FACTORS.air).toBe(167);
    expect(VOL_WEIGHT_FACTORS.sea).toBe(1000);
    expect(VOL_WEIGHT_FACTORS.road).toBe(333);
    expect(VOL_WEIGHT_FACTORS.courier).toBe(200);
  });
});

describe('container.utilization + maxPayloadCalc', () => {
  it('100% when cargo CBM equals container CBM', () => {
    expect(utilization(33.2, '22G1')).toBe(100);
  });
  it('74% for 50 m³ in a 40′DV (67.5 m³)', () => {
    expect(utilization(50, '42G1')).toBe(74);
  });
  it('caps at 100% for over-fill', () => {
    expect(utilization(100, '42G1')).toBe(100);
  });
  it('maxPayloadCalc = maxGross − tare for 42G1 (26780 kg)', () => {
    expect(maxPayloadCalc('42G1')).toBe(26780);
  });
  it('maxPayloadCalc returns null for unknown key', () => {
    expect(maxPayloadCalc('ZZZ')).toBeNull();
  });
});

describe('container data integrity', () => {
  it('CONTAINER_DIMS has the 8 core types', () => {
    expect(listContainerDims().length).toBe(8);
    expect(Object.keys(CONTAINER_DIMS).sort()).toEqual(
      ['22G1', '22R1', '22T1', '42G1', '42P1', '45G1', '45R1', 'L5G1'].sort(),
    );
  });
  it('every dry/reefer box has non-null internal dimensions', () => {
    for (const d of listContainerDims()) {
      if (d.group === 'dry' || d.group === 'reefer') {
        expect(d.internalLmm).not.toBeNull();
        expect(d.internalWmm).not.toBeNull();
        expect(d.internalHmm).not.toBeNull();
        expect(d.cbm).not.toBeNull();
      }
    }
  });
  it('every container maxGross > tare (maxPayload positive)', () => {
    for (const d of listContainerDims()) {
      expect(d.maxGross).toBeGreaterThan(d.tare);
    }
  });
  it('PALLETS has the 4 standard footprints', () => {
    expect(PALLETS.eu.lmm).toBe(1200);
    expect(PALLETS.us.lmm).toBe(1219);
    expect(PALLETS.iso.lmm).toBe(1140);
    expect(PALLETS.asia.lmm).toBe(1100);
  });
});
