// Real-data tests for the extended @boxlens/core seaway module (ETA from date,
// route comparison across chokepoints, carbon emissions).
import { describe, it, expect } from 'vitest';
import { seaway } from '@boxlens/core';

const { etaFromDate, compareRoutes, carbonEmissions, CCWG_FACTOR_KG_PER_TEU_KM } = seaway;

const RTM = { lat: 51.95, lng: 4.07 }; // Rotterdam
const SHA = { lat: 31.22, lng: 121.48 }; // Shanghai
const NYC = { lat: 40.67, lng: -74.04 }; // New York

describe('seaway.etaFromDate — calendar-day ETA', () => {
  it('adds transit days to the ETD', () => {
    const eta = etaFromDate(20, '2026-12-01');
    expect(eta.toISOString().slice(0, 10)).toBe('2026-12-21');
  });
  it('0 days returns the same date', () => {
    const eta = etaFromDate(0, '2026-12-01');
    expect(eta.toISOString().slice(0, 10)).toBe('2026-12-01');
  });
  it('accepts a Date object', () => {
    const eta = etaFromDate(10, new Date('2026-01-01T00:00:00Z'));
    expect(eta.toISOString().slice(0, 10)).toBe('2026-01-11');
  });
  it('returns Invalid Date for a bad input', () => {
    const eta = etaFromDate(10, 'not-a-date');
    expect(Number.isNaN(eta.getTime())).toBe(true);
  });
  it('clamps negative transit days to 0', () => {
    const eta = etaFromDate(-5, '2026-12-01');
    expect(eta.toISOString().slice(0, 10)).toBe('2026-12-01');
  });
});

describe('seaway.compareRoutes — all chokepoint options', () => {
  it('returns 5 options (direct + 4 canals/capes)', () => {
    const r = compareRoutes(RTM, SHA, { speedKn: 18 });
    expect(r.options).toHaveLength(5);
    const ids = r.options.map((o) => o.id).sort();
    expect(ids).toEqual(['cape-hope', 'cape-horn', 'direct', 'panama', 'suez']);
  });
  it('Rotterdam → Shanghai: direct is not viable (crosses Asia), best is via Suez', () => {
    const r = compareRoutes(RTM, SHA, { speedKn: 18 });
    const direct = r.options.find((o) => o.id === 'direct')!;
    expect(direct.viable).toBe(false);
    expect(r.best.id).toBe('suez');
    expect(r.best.viable).toBe(true);
    expect(r.best.distanceKm).toBeGreaterThan(10000);
  });
  it('Rotterdam → New York: direct is viable (Atlantic), best is direct', () => {
    const r = compareRoutes(RTM, NYC, { speedKn: 18 });
    const direct = r.options.find((o) => o.id === 'direct')!;
    expect(direct.viable).toBe(true);
    expect(r.best.id).toBe('direct');
  });
  it('via Cape of Good Hope is longer than via Suez for RTM→SHA', () => {
    const r = compareRoutes(RTM, SHA);
    const suez = r.options.find((o) => o.id === 'suez')!;
    const cape = r.options.find((o) => o.id === 'cape-hope')!;
    expect(cape.distanceKm).toBeGreaterThan(suez.distanceKm);
  });
  it('ETA scales inversely with speed (faster ship → fewer days)', () => {
    const slow = compareRoutes(RTM, SHA, { speedKn: 14 });
    const fast = compareRoutes(RTM, SHA, { speedKn: 22 });
    expect(fast.best.etaDays).toBeLessThan(slow.best.etaDays);
  });
  it('honours a custom detour factor', () => {
    const r = compareRoutes(RTM, SHA, { detourFactor: 1.0 });
    expect(r.detourFactor).toBe(1.0);
    // No detour → shorter than the default 1.2 detour for the same lane.
    const def = compareRoutes(RTM, SHA);
    expect(r.best.distanceKm).toBeLessThan(def.best.distanceKm);
  });
});

describe('seaway.carbonEmissions — CCWG estimate', () => {
  it('20000 km × 1000 TEU × 0.040 kg/TEU-km = 800 tonnes', () => {
    // 20000 × 1000 × 0.040 = 800,000 kg = 800 t
    expect(carbonEmissions(20000, 1000)).toBe(800);
  });
  it('uses the published CCWG factor by default', () => {
    expect(CCWG_FACTOR_KG_PER_TEU_KM).toBe(0.04);
    expect(carbonEmissions(10000, 1)).toBeCloseTo(0.4, 2); // 10000 × 1 × 0.04 / 1000 = 0.4 t
  });
  it('accepts a custom factor', () => {
    expect(carbonEmissions(10000, 1000, 0.05)).toBe(500); // 10000×1000×0.05/1000
  });
  it('returns 0 for zero distance / zero TEU', () => {
    expect(carbonEmissions(0, 1000)).toBe(0);
    expect(carbonEmissions(20000, 0)).toBe(0);
  });
  it('returns 0 for non-finite input', () => {
    expect(carbonEmissions(NaN, 1000)).toBe(0);
    expect(carbonEmissions(20000, Infinity)).toBe(0);
  });
});
