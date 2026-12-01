import { describe, expect, it } from 'vitest';
import {
  buildDoc,
  hsSearch,
  tariffFor,
  HS_DB,
  incotermFor,
  INCOTERMS_2020,
  demurrageCalc,
  CARRIER_FREE_TIME,
  claimsLimit,
  CLAIMS_REGIMES,
  trackingLinks,
  bafCalc,
  dgSegregation,
  DG_CLASSES,
  palletSpec,
  palletPalletFit,
  lcCheck,
  LC_DOCUMENTS,
} from '../src/trade';

// ---- 1. Documents generator ----
describe('buildDoc', () => {
  const baseInput = {
    docNo: 'INV-2026-001', date: '2026-12-01', currency: 'USD',
    shipper: { name: 'ACME', address: '1 St', country: 'US' },
    consignee: { name: 'Globex', address: '2 St', country: 'DE' },
    lines: [
      { description: 'T-shirts', hsCode: '610910', originCountry: 'CN', quantity: 1000, unit: 'PCS', unitPrice: 5, netWeightKg: 200, grossWeightKg: 220 },
    ],
  };
  it('builds a commercial invoice with correct totals', () => {
    const r = buildDoc({ ...baseInput, type: 'commercial-invoice' });
    expect(r.title).toBe('Commercial Invoice');
    expect(r.totals.quantity).toBe(1000);
    expect(r.totals.amount).toBe(5000);
    expect(r.totals.grossWeightKg).toBe(220);
    expect(r.warnings).toHaveLength(0);
  });
  it('warns when a B/L is missing its B/L number', () => {
    const r = buildDoc({ ...baseInput, type: 'bill-of-lading', blNo: '' });
    expect(r.warnings.some((w) => /B\/L number/i.test(w))).toBe(true);
  });
  it('warns when a Certificate of Origin line has no origin country', () => {
    const r = buildDoc({
      ...baseInput, type: 'certificate-of-origin',
      lines: [{ description: 'X', quantity: 1, unit: 'PCS', unitPrice: 10 }],
    });
    expect(r.warnings.some((w) => /country of origin/i.test(w))).toBe(true);
  });
});

// ---- 2. HS code + tariff ----
describe('hs + tariff', () => {
  it('finds smartphones by keyword', () => {
    const r = hsSearch('smartphone');
    expect(r.entry).not.toBeNull();
    expect(r.entry!.hs6).toBe('851713');
  });
  it('finds coffee by HS code fragment', () => {
    const r = hsSearch('0901');
    expect(r.matches.some((m) => m.hs6 === '090121')).toBe(true);
  });
  it('returns an indicative US duty for apparel', () => {
    const r = tariffFor({ hs6: '610910', market: 'us', customsValueUsd: 10000 });
    expect(r.found).toBe(true);
    expect(r.dutyPct).toBe(16.5);
    expect(r.dutyUsd).toBe(1650);
  });
  it('flags duty-free ITA goods (laptops)', () => {
    const r = tariffFor({ hs6: '847130', market: 'eu', customsValueUsd: 100000 });
    expect(r.dutyPct).toBe(0);
    expect(r.dutyUsd).toBe(0);
  });
  it('returns found=false for an unknown HS', () => {
    const r = tariffFor({ hs6: '999999', market: 'us', customsValueUsd: 100 });
    expect(r.found).toBe(false);
  });
  it('carries ≥14 curated HS entries', () => {
    expect(HS_DB.length).toBeGreaterThanOrEqual(14);
  });
});

// ---- 3. Incoterms 2020 ----
describe('incoterms', () => {
  it('returns the 11 Incoterms 2020 rules', () => {
    expect(INCOTERMS_2020.length).toBe(11);
  });
  it('CIF requires the seller to insure', () => {
    const t = incotermFor('CIF')!;
    expect(t.insurance).toBe('seller');
    expect(t.mode).toBe('sea/inland-waterway');
  });
  it('DDP puts import clearance on the seller', () => {
    const t = incotermFor('DDP')!;
    expect(t.importClearance).toBe('seller');
  });
  it('returns null for an unknown term', () => {
    expect(incotermFor('FOB-CIF')).toBeNull();
  });
});

// ---- 4. Demurrage & detention ----
describe('demurrageCalc', () => {
  it('charges nothing within free time', () => {
    const r = demurrageCalc({ carrier: 'Maersk', size: 40, demurrageDays: 3, detentionDays: 3 });
    expect(r.demurrage.chargeableDays).toBe(0);
    expect(r.detention.chargeableDays).toBe(0);
    expect(r.totalUsd).toBe(0);
  });
  it('charges per-day after free time for a 40ft Maersk box', () => {
    const r = demurrageCalc({ carrier: 'Maersk', size: 40, demurrageDays: 6, detentionDays: 6 });
    // free 4 → 2 chargeable days × $115 demurrage + 2 × $95 detention = 230 + 190 = 420
    expect(r.demurrage.chargeableDays).toBe(2);
    expect(r.detention.chargeableDays).toBe(2);
    expect(r.totalUsd).toBe(420);
  });
  it('falls back to a default rule for an unknown carrier', () => {
    const r = demurrageCalc({ carrier: 'Unknown Line', size: 20, demurrageDays: 10, detentionDays: 0 });
    expect(r.rule).toBeNull();
    expect(r.warnings.some((w) => /default/i.test(w))).toBe(true);
    expect(r.totalUsd).toBeGreaterThan(0);
  });
  it('carries the eight major carriers', () => {
    expect(CARRIER_FREE_TIME.length).toBe(8);
  });
});

// ---- 5. Claims limit ----
describe('claimsLimit', () => {
  it('applies the lower of per-package / per-kg under Hague-Visby', () => {
    // 10 packages, 10000 kg: per-pkg = 10×2×1.33 = 26.6 USD; per-kg = 10000×8.33×1.33 ≈ 110,789
    // lower = 26.6 → rounds to 27
    const r = claimsLimit({ regime: 'hague-visby', packages: 10, grossWeightKg: 10000 });
    expect(r.applicableLimitUsd).toBe(27);
    expect(r.regime.sdrPerPackage).toBe(2);
  });
  it('flags a claim that exceeds the limit', () => {
    const r = claimsLimit({ regime: 'hague-visby', packages: 10, grossWeightKg: 10000, lossUsd: 1000 });
    expect(r.withinLimit).toBe(false);
  });
  it('Hamburg rules raise the per-package SDR to 875', () => {
    const r = claimsLimit({ regime: 'hamburg', packages: 1, grossWeightKg: 1 });
    // per-pkg = 1×875×1.33 = 1163.75 → 1164; per-kg = 1×2.5×1.33 = 3.325 → 3; lower = 3
    expect(r.regime.sdrPerPackage).toBe(875);
    expect(r.applicableLimitUsd).toBe(3);
  });
  it('carries the three liability regimes', () => {
    expect(CLAIMS_REGIMES.length).toBe(3);
  });
});

// ---- 6. Carrier tracking aggregator ----
describe('trackingLinks', () => {
  it('builds a deeplink per carrier from one container number', () => {
    const links = trackingLinks('MSCU6639870');
    expect(links.length).toBeGreaterThanOrEqual(10);
    const maersk = links.find((l) => l.carrier === 'maersk')!;
    expect(maersk.url).toContain('MSCU6639870');
    expect(maersk.url).toMatch(/^https:\/\//);
  });
  it('URL-encodes the query', () => {
    const links = trackingLinks('CSQU 3054383');
    expect(links[0]!.url).not.toContain(' ');
  });
});

// ---- 7. Bunker + BAF ----
describe('bafCalc', () => {
  it('computes BAF per TEU and total', () => {
    const r = bafCalc({ bunkerPriceUsdPerT: 600, consumptionPerTeu: 0.4, teu: 100 });
    expect(r.fuelCostUsd).toBe(600 * 0.4 * 100);
    expect(r.bafPerTeuUsd).toBeGreaterThan(0);
    expect(r.bafTotalUsd).toBe(Math.round(r.bafPerTeuUsd * 100));
  });
});

// ---- 8. DG segregation ----
describe('dgSegregation', () => {
  it('separates flammable liquids from oxidizers (seg 2)', () => {
    const r = dgSegregation('3', '5.1');
    expect(r.code).toBe(2);
    expect(r.label).toMatch(/separated from/i);
  });
  it('requires a complete compartment for radioactive vs oxidizer (seg 3)', () => {
    const r = dgSegregation('7', '5.1');
    expect(r.code).toBe(3);
  });
  it('allows same-class stowage', () => {
    const r = dgSegregation('3', '3');
    expect(r.code).toBe(1);
  });
  it('class 9 (misc) is compatible with most', () => {
    const r = dgSegregation('9', '3');
    expect(r.code).toBe(1);
  });
  it('carries the 15 principal DG classes', () => {
    expect(DG_CLASSES.length).toBe(15);
  });
});

// ---- 9. Pallet wizard ----
describe('pallet wizard', () => {
  it('returns the euro pallet spec', () => {
    const p = palletSpec('eur')!;
    expect(p.lmm).toBe(1200);
    expect(p.wmm).toBe(800);
  });
  it('computes boxes per layer + layers for a euro pallet', () => {
    // 600×400 carton on 1200×800 → 2×2 = 4 per layer; cap 1800, pallet 144 → (1800-144)/400 = 4 layers → 16
    const f = palletPalletFit('eur', 600, 400, 400)!;
    expect(f.perLayer).toBe(4);
    expect(f.layers).toBe(4);
    expect(f.total).toBe(16);
    expect(f.layout).toBe('2×2');
  });
  it('returns null for an unknown pallet', () => {
    expect(palletPalletFit('nope', 600, 400, 400)).toBeNull();
  });
});

// ---- 10. L/C checker ----
describe('lcCheck', () => {
  it('flags a missing required document', () => {
    const r = lcCheck({ presented: ['commercial-invoice'], required: ['commercial-invoice', 'bill-of-lading'] });
    expect(r.missing.some((d) => d.id === 'bill-of-lading')).toBe(true);
    expect(r.cleanPresentation).toBe(false);
  });
  it('flags an invoice exceeding the L/C amount', () => {
    const r = lcCheck({
      presented: ['commercial-invoice', 'bill-of-lading'],
      required: ['commercial-invoice', 'bill-of-lading'],
      invoiceAmount: 12000, lcAmount: 10000,
    });
    expect(r.checks.some((c) => !c.ok && /EXCEEDS/.test(c.detail))).toBe(true);
    expect(r.discrepancies).toBeGreaterThan(0);
  });
  it('flags under-insurance (< 110% CIF)', () => {
    const r = lcCheck({
      presented: ['commercial-invoice', 'bill-of-lading', 'insurance-certificate'],
      required: ['commercial-invoice', 'bill-of-lading', 'insurance-certificate'],
      cifValue: 10000, insuranceValue: 10000, // only 100%, not 110%
    });
    expect(r.checks.some((c) => !c.ok && /110%/.test(c.detail))).toBe(true);
  });
  it('a clean presentation has zero discrepancies', () => {
    const r = lcCheck({
      presented: ['commercial-invoice', 'bill-of-lading'],
      required: ['commercial-invoice', 'bill-of-lading'],
      invoiceAmount: 9000, lcAmount: 10000,
    });
    expect(r.discrepancies).toBe(0);
    expect(r.cleanPresentation).toBe(true);
  });
  it('carries the six standard L/C documents', () => {
    expect(LC_DOCUMENTS.length).toBe(6);
  });
});
