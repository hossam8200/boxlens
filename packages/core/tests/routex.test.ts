import { describe, expect, it } from 'vitest';
import {
  ecaAlongRoute,
  ECA_ZONES,
  piracyAlongRoute,
  bunkerConsumption,
  canalFee,
  CANAL_TARIFFS,
  laytimeCalc,
  ciiRating,
  euEtsCost,
  aisEta,
} from '../src/routex';

// ---- ECA checker ----
describe('ecaAlongRoute', () => {
  it('flags the Baltic SECA for a Stockholm → Helsinki transit', () => {
    const r = ecaAlongRoute({ lat: 59.3, lng: 18.1 }, { lat: 60.2, lng: 24.9 });
    expect(r.enters).toBe(true);
    expect(r.zones.some((z) => z.id === 'baltic-sec')).toBe(true);
    expect(r.sulphurLimitPct).toBe(0.10);
  });
  it('flags the North American ECA for LA → Oakland', () => {
    const r = ecaAlongRoute({ lat: 33.7, lng: -118.3 }, { lat: 37.8, lng: -122.3 });
    expect(r.enters).toBe(true);
    expect(r.sulphurLimitPct).toBe(0.10);
  });
  it('returns the global cap for an open-ocean mid-Pacific route', () => {
    const r = ecaAlongRoute({ lat: 20, lng: 160 }, { lat: 25, lng: -160 });
    expect(r.enters).toBe(false);
    expect(r.sulphurLimitPct).toBe(0.50);
    expect(r.note).toMatch(/0.50/);
  });
  it('carries the Mediterranean ECA (from May 2025)', () => {
    expect(ECA_ZONES.some((z) => z.id === 'med-eca')).toBe(true);
  });
});

// ---- Piracy HRA ----
describe('piracyAlongRoute', () => {
  it('flags the Gulf of Aden HRA on a Suez → Djibouti route', () => {
    const r = piracyAlongRoute({ lat: 12.6, lng: 43.4 }, { lat: 11.6, lng: 43.1 });
    expect(r.crosses).toBe(true);
    expect(r.maxLevel).toBe('high');
    expect(r.zones.some((z) => z.id === 'goa')).toBe(true);
  });
  it('passes a clean Atlantic route', () => {
    const r = piracyAlongRoute({ lat: 35, lng: -30 }, { lat: 40, lng: -50 });
    expect(r.crosses).toBe(false);
    expect(r.maxLevel).toBe('none');
  });
  it('flags the elevated Gulf of Guinea', () => {
    const r = piracyAlongRoute({ lat: 3, lng: 5 }, { lat: 5, lng: 8 });
    expect(r.crosses).toBe(true);
    expect(r.zones.some((z) => z.id === 'gog')).toBe(true);
  });
});

// ---- Bunker ----
describe('bunkerConsumption', () => {
  it('applies the speed-cube law: doubling speed → ~8× daily burn', () => {
    const slow = bunkerConsumption({ distanceNm: 1000, speedKn: 12, baseDailyT: 50, designSpeedKn: 24 });
    const fast = bunkerConsumption({ distanceNm: 1000, speedKn: 24, baseDailyT: 50, designSpeedKn: 24 });
    // ratio of dailyT should be ~ (24/12)³ = 8
    expect(fast.dailyT / slow.dailyT).toBeCloseTo(8, 1);
  });
  it('splits cost between VLSFO and ULSFO by the ECA share', () => {
    const r = bunkerConsumption({ distanceNm: 5000, speedKn: 18, baseDailyT: 60, designSpeedKn: 22, ecaShare: 0.2, vlsfoUsdPerT: 600, ulsfoUsdPerT: 850 });
    expect(r.ecaT + r.nonEcaT).toBeCloseTo(r.totalT, 1);
    expect(r.costUsd).toBeGreaterThan(0);
  });
});

// ---- Canal fees ----
describe('canalFee', () => {
  it('computes a Suez transit fee with ballast discount', () => {
    const r = canalFee({ canal: 'suez', netTonnage: 50000, laden: false });
    expect(r.grossUsd).toBeGreaterThan(0);
    expect(r.discountUsd).toBeGreaterThan(0); // 15% ballast discount
    expect(r.totalUsd).toBeLessThan(r.grossUsd);
  });
  it('applies the first-slab + above-slab for Panama', () => {
    const r = canalFee({ canal: 'panama', netTonnage: 50000, laden: true });
    // first 10,000 × 6.15 + 40,000 × 4.05 = 61,500 + 162,000 = 223,500
    expect(r.grossUsd).toBe(223500);
    expect(r.discountUsd).toBe(0); // laden → no discount
  });
  it('carries both canals', () => {
    expect(Object.keys(CANAL_TARIFFS).sort()).toEqual(['panama', 'suez']);
  });
});

// ---- Laytime ----
describe('laytimeCalc', () => {
  it('computes demurrage when laytime is exceeded', () => {
    // NOR Monday, used 6 days later, 3 days laytime, $10k/day, no holidays → 3 days excess = $30k
    const r = laytimeCalc({
      norISO: '2026-06-01T00:00:00Z', laytimeDays: 3, demurragePerDay: 10000,
      usedISO: '2026-06-07T00:00:00Z', clause: 'all-purpose',
    });
    expect(r).not.toBeNull();
    expect(r!.countedHours).toBeCloseTo(6 * 24, 0); // all-purpose = no exclusions
    expect(r!.excessHours).toBeCloseTo(3 * 24, 0);
    expect(r!.demurrageUsd).toBe(30000);
  });
  it('excludes Sundays under SHEX', () => {
    // NOR Monday 2026-06-01, used 14 days later (includes 2 Sundays) → 12 counted days
    const r = laytimeCalc({
      norISO: '2026-06-01T00:00:00Z', laytimeDays: 5, demurragePerDay: 1000,
      usedISO: '2026-06-15T00:00:00Z', clause: 'shex',
    });
    // 14 calendar days, 2 Sundays excluded → 12 counted days → 7 days excess
    expect(r!.countedHours).toBeCloseTo(12 * 24, 0);
    expect(r!.excessHours).toBeCloseTo(7 * 24, 0);
  });
  it('returns null for an invalid date order', () => {
    expect(laytimeCalc({ norISO: '2026-06-10T00:00:00Z', laytimeDays: 3, demurragePerDay: 1, usedISO: '2026-06-01T00:00:00Z', clause: 'all-purpose' })).toBeNull();
  });
  it('awards despatch when laytime is saved', () => {
    const r = laytimeCalc({
      norISO: '2026-06-01T00:00:00Z', laytimeDays: 10, demurragePerDay: 1000,
      usedISO: '2026-06-04T00:00:00Z', clause: 'all-purpose',
    });
    expect(r!.despatchUsd).toBeGreaterThan(0);
    expect(r!.demurrageUsd).toBe(0);
  });
});

// ---- CII ----
describe('ciiRating', () => {
  it('rates A for a vessel well below the reference line', () => {
    const r = ciiRating({ attained: 4, required: 5, year: 2024 });
    // margin = (5-4)/5 = 20% → A
    expect(r.rating).toBe('A');
    expect(r.correctiveAction).toBe(false);
  });
  it('rates E for a vessel far above the reference line (bad)', () => {
    const r = ciiRating({ attained: 7, required: 5, year: 2024 });
    // margin = (5-7)/5 = -40% → E
    expect(r.rating).toBe('E');
    expect(r.correctiveAction).toBe(true);
  });
  it('applies the IMO year-on-year reduction vector', () => {
    const r = ciiRating({ attained: 5, required: 5, year: 2026 });
    expect(r.yoyReductionPct).toBe(-6);
  });
});

// ---- EU ETS ----
describe('euEtsCost', () => {
  it('applies the 40% phase-in for 2024', () => {
    const r = euEtsCost({ co2T: 1000, scopeShare: 1, year: 2024, euaEurPerT: 75 });
    expect(r.phaseInPct).toBe(40);
    expect(r.payableT).toBe(400);
    expect(r.costEur).toBe(30000);
  });
  it('applies 100% from 2026', () => {
    const r = euEtsCost({ co2T: 1000, scopeShare: 1, year: 2026, euaEurPerT: 80 });
    expect(r.phaseInPct).toBe(100);
    expect(r.payableT).toBe(1000);
    expect(r.costEur).toBe(80000);
  });
  it('halves the in-scope share for an extra-EU voyage', () => {
    const r = euEtsCost({ co2T: 1000, scopeShare: 0.5, year: 2026, euaEurPerT: 80 });
    expect(r.payableT).toBe(500);
  });
});

// ---- AIS ETA ----
describe('aisEta', () => {
  it('refines ETA from a position + SOG toward the destination', () => {
    const r = aisEta({ lat: 35, lng: -20, destLat: 40, destLng: -50, sogKn: 18, atISO: '2026-06-01T00:00:00Z' });
    expect(r).not.toBeNull();
    expect(r!.remainingNm).toBeGreaterThan(0);
    expect(r!.etaHours).toBeGreaterThan(0);
    expect(r!.etaISO).toMatch(/^2026-06-/);
  });
  it('returns null for a non-positive SOG', () => {
    expect(aisEta({ lat: 35, lng: -20, destLat: 40, destLng: -50, sogKn: 0, atISO: '2026-06-01T00:00:00Z' })).toBeNull();
  });
});
