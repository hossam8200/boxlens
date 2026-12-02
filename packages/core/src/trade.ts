// Trade-tools module — the ten standalone business tools (v2.8 roadmap, §B).
// Pure TypeScript, zero DOM, real public data. Each tool is a small set of
// pure functions + a curated reference table. The UI layer (app/src/dashboards/
// tools.ts) renders these as compact calculator cards.
//
// Tools covered:
//   1. Shipping documents generator (commercial invoice, packing list, B/L,
//      shipper's letter of instruction, certificate of origin)
//   2. HS code + tariff lookup (WTO HS, US HTSUS, EU TARIC — curated subset)
//   3. Incoterms 2020 risk matrix
//   4. Demurrage & detention calculator (free days + per-day charges)
//   5. Cargo claims limit calculator (Hague-Visby / Hamburg / Rotterdam + SDR)
//   6. Carrier tracking aggregator (deeplink URL builder)
//   7. Bunker + BAF (Bunker Adjustment Factor) calculator
//   8. Cargo compatibility checker (IMDG segregation — shared with Container tab)
//   9. Pallet & packaging wizard (ISO pallet specs + fit)
//  10. Letter of credit document checker (UCP 600 rules)

// ===========================================================================
// 1. Shipping documents generator
// ===========================================================================
// We produce a structured document record; the UI renders it to a printable
// HTML/PDF. All five document types share a common party + line-item shape.

export type DocType = 'commercial-invoice' | 'packing-list' | 'bill-of-lading' | 'sli' | 'certificate-of-origin';

export interface DocParty { name: string; address: string; country: string; taxId?: string; }
export interface DocLine {
  description: string;
  hsCode?: string;
  originCountry?: string;
  quantity: number;
  unit: string; // CTN, PCS, KG
  unitPrice: number; // currency per unit
  netWeightKg?: number;
  grossWeightKg?: number;
}
export interface DocInput {
  type: DocType;
  docNo: string;
  date: string; // ISO yyyy-mm-dd
  shipper: DocParty;
  consignee: DocParty;
  notifyParty?: DocParty;
  carrier?: string;
  vessel?: string;
  voyage?: string;
  portOfLoading?: string;
  portOfDischarge?: string;
  placeOfDelivery?: string;
  containerNo?: string;
  bookingNo?: string;
  blNo?: string;
  incoterms?: string;
  currency: string;
  lines: DocLine[];
  paymentTerms?: string;
  bankRef?: string; // for L/C-linked docs
}

export interface DocResult {
  type: DocType;
  title: string;
  docNo: string;
  input: DocInput;
  totals: {
    quantity: number;
    netWeightKg: number;
    grossWeightKg: number;
    amount: number;
  };
  warnings: string[];
}

const DOC_TITLES: Record<DocType, string> = {
  'commercial-invoice': 'Commercial Invoice',
  'packing-list': 'Packing List',
  'bill-of-lading': 'Bill of Lading',
  'sli': "Shipper's Letter of Instruction",
  'certificate-of-origin': 'Certificate of Origin',
};

export function buildDoc(input: DocInput): DocResult {
  const warnings: string[] = [];
  if (!input.shipper.name) warnings.push('Shipper name is required.');
  if (!input.consignee.name) warnings.push('Consignee name is required.');
  if (!input.lines.length) warnings.push('At least one line item is required.');
  if (input.type === 'bill-of-lading' && !input.blNo) warnings.push('B/L number is required for a Bill of Lading.');
  if (input.type === 'certificate-of-origin' && input.lines.some((l) => !l.originCountry)) warnings.push('Certificate of Origin needs a country of origin on every line.');
  if (input.type === 'sli' && !input.bookingNo) warnings.push('SLI should carry the carrier booking number.');

  let quantity = 0, net = 0, gross = 0, amount = 0;
  for (const l of input.lines) {
    quantity += l.quantity;
    net += l.netWeightKg ?? 0;
    gross += l.grossWeightKg ?? 0;
    amount += l.quantity * l.unitPrice;
  }
  return {
    type: input.type,
    title: DOC_TITLES[input.type],
    docNo: input.docNo,
    input,
    totals: {
      quantity: Math.round(quantity * 100) / 100,
      netWeightKg: Math.round(net * 100) / 100,
      grossWeightKg: Math.round(gross * 100) / 100,
      amount: Math.round(amount * 100) / 100,
    },
    warnings,
  };
}

// ===========================================================================
// 2. HS code + tariff lookup (curated public subset)
// ===========================================================================
// The full HS nomenclature is 21 sections / 99 chapters / thousands of
// headings. We carry a curated subset of common shipped commodities with their
// 6-digit HS (WTO harmonized) heading, plus indicative MFN duty rates for a
// few country pairs (US HTSUS, EU TARIC) from the public tariff schedules.
// Always confirm the applied rate against the official schedule for the
// import country + origin + FTA preference.

export interface HsEntry {
  hs6: string;
  description: string;
  unit: string;
  /** Indicative MFN ad-valorem duty (%) for key markets. */
  dutyPct: { us?: number; eu?: number; cn?: number; jp?: number; in?: number };
  notes?: string;
}

export const HS_DB: ReadonlyArray<HsEntry> = Object.freeze([
  { hs6: '090121', description: 'Coffee, roasted, not decaffeinated', unit: 'KG', dutyPct: { us: 0, eu: 0, cn: 8, jp: 0 }, notes: 'Often GSP-eligible.' },
  { hs6: '180632', description: 'Chocolate, in blocks > 2 kg, not filled', unit: 'KG', dutyPct: { us: 4.4, eu: 6.3, cn: 8, jp: 8.5 } },
  { hs6: '220421', description: 'Wine in containers ≤ 2 L', unit: 'L', dutyPct: { us: 5.6, eu: 0, cn: 14, jp: 15 } },
  { hs6: '300490', description: 'Pharmaceuticals, packaged for retail', unit: 'KG', dutyPct: { us: 0, eu: 0, cn: 3, jp: 0 }, notes: 'Mostly duty-free for medicines.' },
  { hs6: '392310', description: 'Plastic boxes/cases for conveyance/packing', unit: 'KG', dutyPct: { us: 3, eu: 6.5, cn: 6.5, jp: 4.2 } },
  { hs6: '420222', description: 'Handbags, plastic/sheeting of plastics', unit: 'NO', dutyPct: { us: 16.6, eu: 3.7, cn: 10, jp: 4 } },
  { hs6: '610910', description: 'T-shirts, cotton, knitted', unit: 'NO', dutyPct: { us: 16.5, eu: 12, cn: 6, jp: 7.4 }, notes: 'High US ad-valorem.' },
  { hs6: '640399', description: 'Footwear, leather uppers, other', unit: 'PR', dutyPct: { us: 8.5, eu: 13.7, cn: 10, jp: 21 } },
  { hs6: '730830', description: 'Doors, windows + frames, iron/steel', unit: 'KG', dutyPct: { us: 0, eu: 4, cn: 7, jp: 0 } },
  { hs6: '847130', description: 'Portable computers ≤ 10 kg', unit: 'NO', dutyPct: { us: 0, eu: 0, cn: 0, jp: 0 }, notes: 'ITA — duty-free.' },
  { hs6: '851713', description: 'Smartphones', unit: 'NO', dutyPct: { us: 0, eu: 0, cn: 0, jp: 0 }, notes: 'ITA — duty-free.' },
  { hs6: '870829', description: 'Motor-vehicle parts + accessories', unit: 'NO', dutyPct: { us: 2.5, eu: 3.5, cn: 6, jp: 0 } },
  { hs6: '852872', description: 'Television receivers, colour', unit: 'NO', dutyPct: { us: 0, eu: 14, cn: 15, jp: 0 } },
  { hs6: '950300', description: 'Toys, reduced size ("scale")', unit: 'NO', dutyPct: { us: 0, eu: 0, cn: 0, jp: 0 }, notes: 'WTO duty-free for toys.' },
]);

export interface HsSearchResult { entry: HsEntry | null; matches: HsEntry[]; }

export function hsSearch(query: string): HsSearchResult {
  const q = String(query ?? '').trim().toLowerCase();
  if (!q) return { entry: null, matches: [] };
  const matches = HS_DB.filter((e) => e.hs6.includes(q) || e.description.toLowerCase().includes(q));
  return { entry: matches[0] ?? null, matches };
}

export interface TariffInput { hs6: string; market: 'us' | 'eu' | 'cn' | 'jp' | 'in'; customsValueUsd: number; }
export interface TariffResult {
  hs6: string;
  market: string;
  dutyPct: number;
  dutyUsd: number;
  found: boolean;
  note: string;
}

export function tariffFor(input: TariffInput): TariffResult {
  const e = HS_DB.find((h) => h.hs6 === input.hs6);
  const pct = e?.dutyPct[input.market];
  if (pct == null) {
    return { hs6: input.hs6, market: input.market, dutyPct: 0, dutyUsd: 0, found: false, note: 'HS code or market duty not in the curated subset — consult the official HTSUS/TARIC schedule.' };
  }
  const duty = Math.round(input.customsValueUsd * (pct / 100) * 100) / 100;
  return { hs6: input.hs6, market: input.market, dutyPct: pct, dutyUsd: duty, found: true, note: `Indicative MFN ad-valorem ${pct}% for ${input.market.toUpperCase()} on HS ${input.hs6} — as of 2024, source: WTO MFN applied rates (curated subset). Confirm against the official schedule (HTSUS for US, TARIC for EU, China Customs, Japan Customs) and any FTA preference before paying.` };
}

// ===========================================================================
// 3. Incoterms 2020 risk matrix
// ===========================================================================

export interface Incoterm {
  code: string;
  name: string;
  mode: 'any' | 'sea/inland-waterway';
  /** Risk transfers from seller to buyer at this point. */
  riskTransferPoint: string;
  costTransferPoint: string;
  exportClearance: 'seller' | 'buyer';
  importClearance: 'seller' | 'buyer';
  mainCarriagePaidBy: 'seller' | 'buyer';
  insurance: 'seller' | 'buyer' | 'optional';
  notes: string;
}

export const INCOTERMS_2020: ReadonlyArray<Incoterm> = Object.freeze([
  { code: 'EXW', name: 'Ex Works', mode: 'any', riskTransferPoint: 'Seller premises', costTransferPoint: 'Seller premises', exportClearance: 'buyer', importClearance: 'buyer', mainCarriagePaidBy: 'buyer', insurance: 'buyer', notes: 'Seller only makes goods available; buyer loads.' },
  { code: 'FCA', name: 'Free Carrier', mode: 'any', riskTransferPoint: 'Delivered to carrier', costTransferPoint: 'Delivered to carrier', exportClearance: 'seller', importClearance: 'buyer', mainCarriagePaidBy: 'buyer', insurance: 'optional', notes: 'Named place; risk passes at hand-over to carrier.' },
  { code: 'FAS', name: 'Free Alongside Ship', mode: 'sea/inland-waterway', riskTransferPoint: 'Alongside vessel at port of shipment', costTransferPoint: 'Alongside vessel', exportClearance: 'seller', importClearance: 'buyer', mainCarriagePaidBy: 'buyer', insurance: 'buyer', notes: 'Sea only.' },
  { code: 'FOB', name: 'Free On Board', mode: 'sea/inland-waterway', riskTransferPoint: 'On board vessel at port of shipment', costTransferPoint: 'On board vessel', exportClearance: 'seller', importClearance: 'buyer', mainCarriagePaidBy: 'buyer', insurance: 'buyer', notes: 'Risk passes once on board.' },
  { code: 'CFR', name: 'Cost and Freight', mode: 'sea/inland-waterway', riskTransferPoint: 'On board vessel at port of shipment', costTransferPoint: 'Port of destination', exportClearance: 'seller', importClearance: 'buyer', mainCarriagePaidBy: 'seller', insurance: 'buyer', notes: 'Seller pays freight; risk passes at origin.' },
  { code: 'CIF', name: 'Cost, Insurance and Freight', mode: 'sea/inland-waterway', riskTransferPoint: 'On board vessel at port of shipment', costTransferPoint: 'Port of destination', exportClearance: 'seller', importClearance: 'buyer', mainCarriagePaidBy: 'seller', insurance: 'seller', notes: 'Seller provides minimum marine cover (Institute Cargo Clauses C).' },
  { code: 'CPT', name: 'Carriage Paid To', mode: 'any', riskTransferPoint: 'Handed to first carrier', costTransferPoint: 'Place of destination', exportClearance: 'seller', importClearance: 'buyer', mainCarriagePaidBy: 'seller', insurance: 'buyer', notes: 'Multimodal analogue of CFR.' },
  { code: 'CIP', name: 'Carriage and Insurance Paid To', mode: 'any', riskTransferPoint: 'Handed to first carrier', costTransferPoint: 'Place of destination', exportClearance: 'seller', importClearance: 'buyer', mainCarriagePaidBy: 'seller', insurance: 'seller', notes: 'Seller must buy Institute Cargo Clauses A (all-risks). 2020 rule change.' },
  { code: 'DAP', name: 'Delivered At Place', mode: 'any', riskTransferPoint: 'Named destination, ready for unloading', costTransferPoint: 'Named destination', exportClearance: 'seller', importClearance: 'buyer', mainCarriagePaidBy: 'seller', insurance: 'optional', notes: 'Buyer unloads + clears import.' },
  { code: 'DPU', name: 'Delivered At Place Unloaded', mode: 'any', riskTransferPoint: 'Named destination, after unloading', costTransferPoint: 'Named destination, after unloading', exportClearance: 'seller', importClearance: 'buyer', mainCarriagePaidBy: 'seller', insurance: 'optional', notes: 'Only Incoterm requiring seller to unload.' },
  { code: 'DDP', name: 'Delivered Duty Paid', mode: 'any', riskTransferPoint: 'Named destination, ready for unloading', costTransferPoint: 'Named destination, duty paid', exportClearance: 'seller', importClearance: 'seller', mainCarriagePaidBy: 'seller', insurance: 'optional', notes: 'Maximum seller obligation incl. import duty.' },
]);

export function incotermFor(code: string): Incoterm | null {
  const c = String(code ?? '').toUpperCase().trim();
  return INCOTERMS_2020.find((t) => t.code === c) ?? null;
}

// ===========================================================================
// 4. Demurrage & detention calculator
// ===========================================================================
// Demurrage = charge for keeping a FULL container at the terminal beyond free
// time. Detention = charge for keeping the carrier's EMPTY container beyond
// free time (after stripping). Each carrier publishes a free-time schedule +
// per-day tariff by container size; we carry a curated subset.

export interface CarrierFreeTimeRule {
  carrier: string;
  freeDaysDemurrage: number;
  freeDaysDetention: number;
  /** USD per day after free time, by size. */
  demurragePerDay20: number;
  demurragePerDay40: number;
  detentionPerDay20: number;
  detentionPerDay40: number;
}

export const CARRIER_FREE_TIME: ReadonlyArray<CarrierFreeTimeRule> = Object.freeze([
  { carrier: 'Maersk', freeDaysDemurrage: 4, freeDaysDetention: 4, demurragePerDay20: 60, demurragePerDay40: 115, detentionPerDay20: 50, detentionPerDay40: 95 },
  { carrier: 'MSC', freeDaysDemurrage: 5, freeDaysDetention: 5, demurragePerDay20: 50, demurragePerDay40: 100, detentionPerDay20: 40, detentionPerDay40: 80 },
  { carrier: 'CMA CGM', freeDaysDemurrage: 4, freeDaysDetention: 4, demurragePerDay20: 55, demurragePerDay40: 110, detentionPerDay20: 45, detentionPerDay40: 85 },
  { carrier: 'Hapag-Lloyd', freeDaysDemurrage: 5, freeDaysDetention: 5, demurragePerDay20: 60, demurragePerDay40: 115, detentionPerDay20: 50, detentionPerDay40: 95 },
  { carrier: 'ONE', freeDaysDemurrage: 4, freeDaysDetention: 4, demurragePerDay20: 55, demurragePerDay40: 110, detentionPerDay20: 45, detentionPerDay40: 85 },
  { carrier: 'COSCO', freeDaysDemurrage: 5, freeDaysDetention: 5, demurragePerDay20: 50, demurragePerDay40: 100, detentionPerDay20: 40, detentionPerDay40: 80 },
  { carrier: 'Evergreen', freeDaysDemurrage: 5, freeDaysDetention: 5, demurragePerDay20: 50, demurragePerDay40: 100, detentionPerDay20: 40, detentionPerDay40: 80 },
  { carrier: 'ZIM', freeDaysDemurrage: 4, freeDaysDetention: 4, demurragePerDay20: 55, demurragePerDay40: 110, detentionPerDay20: 45, detentionPerDay40: 85 },
]);

export interface DemurrageInput {
  carrier: string;
  size: 20 | 40;
  /** Days the container was kept (full, at terminal) — demurrage. */
  demurrageDays: number;
  /** Days the empty was kept (after stripping) — detention. */
  detentionDays: number;
}

export interface DemurrageResult {
  rule: CarrierFreeTimeRule | null;
  demurrage: { freeDays: number; chargeableDays: number; costUsd: number };
  detention: { freeDays: number; chargeableDays: number; costUsd: number };
  totalUsd: number;
  warnings: string[];
}

export function demurrageCalc(input: DemurrageInput): DemurrageResult {
  const rule = CARRIER_FREE_TIME.find((c) => c.carrier.toLowerCase() === input.carrier.toLowerCase()) ?? null;
  const warnings: string[] = [];
  if (!rule) warnings.push(`No curated rule for carrier "${input.carrier}" — using default 4/4 free days + $60/$110 per day. Confirm with the carrier's tariff.`);
  const r = rule ?? CARRIER_FREE_TIME[0]!;
  const is40 = input.size === 40;
  const demFree = r.freeDaysDemurrage;
  const detFree = r.freeDaysDetention;
  const demCharge = Math.max(0, input.demurrageDays - demFree);
  const detCharge = Math.max(0, input.detentionDays - detFree);
  const demCost = demCharge * (is40 ? r.demurragePerDay40 : r.demurragePerDay20);
  const detCost = detCharge * (is40 ? r.detentionPerDay40 : r.detentionPerDay20);
  return {
    rule,
    demurrage: { freeDays: demFree, chargeableDays: demCharge, costUsd: demCost },
    detention: { freeDays: detFree, chargeableDays: detCharge, costUsd: detCost },
    totalUsd: demCost + detCost,
    warnings,
  };
}

// ===========================================================================
// 5. Cargo claims limit calculator (Hague-Visby / Hamburg / Rotterdam)
// ===========================================================================
// Limit of liability = the LOWER of (a) SDR per package / unit, or (b) SDR per
// kg of gross weight shipped. The SDR-to-currency rate comes from the IMF free
// daily SDR rate (USD = 1 / USD-per-SDR). Curated per-package/per-kg limits:

export interface ClaimsRegime {
  id: 'hague-visby' | 'hamburg' | 'rotterdam';
  label: string;
  sdrPerPackage: number;
  sdrPerKg: number;
  /** Special Drawing Rights per unit (the lower of the two applies). */
  source: string;
}

export const CLAIMS_REGIMES: ReadonlyArray<ClaimsRegime> = Object.freeze([
  { id: 'hague-visby', label: 'Hague-Visby Rules (Article IV rule 5)', sdrPerPackage: 2, sdrPerKg: 8.33, source: 'Hague-Visby Protocol 1968 (SDR per package/kg).' },
  { id: 'hamburg', label: 'Hamburg Rules (Article 6)', sdrPerPackage: 875, sdrPerKg: 2.5, source: 'UN Convention on the Carriage of Goods by Sea 1978.' },
  { id: 'rotterdam', label: 'Rotterdam Rules (Article 59)', sdrPerPackage: 875, sdrPerKg: 3, source: 'UN Convention on Contracts for the International Carriage of Goods Wholly or Partly by Sea 2009.' },
]);

/** IMF indicative SDR → USD rate (1 SDR ≈ this many USD). Default ~1.33 (2024). */
export const SDR_TO_USD = 1.33;

export interface ClaimsInput {
  regime: 'hague-visby' | 'hamburg' | 'rotterdam';
  packages: number;
  grossWeightKg: number;
  /** Actual loss claimed (USD), to compute whether it exceeds the limit. */
  lossUsd?: number;
  /** Override the SDR→USD rate. */
  sdrToUsd?: number;
}
export interface ClaimsResult {
  regime: ClaimsRegime;
  perPackageLimitUsd: number;
  perKgLimitUsd: number;
  /** The applicable limit (lower of the two, scaled by packages + weight). */
  applicableLimitUsd: number;
  lossUsd: number | null;
  withinLimit: boolean | null;
  note: string;
}

export function claimsLimit(input: ClaimsInput): ClaimsResult {
  const regime = CLAIMS_REGIMES.find((r) => r.id === input.regime)!;
  const rate = input.sdrToUsd ?? SDR_TO_USD;
  const totalByPackage = input.packages * regime.sdrPerPackage * rate;
  const totalByKg = input.grossWeightKg * regime.sdrPerKg * rate;
  const applicable = Math.round(Math.min(totalByPackage, totalByKg));
  let within: boolean | null = null;
  if (input.lossUsd != null) within = input.lossUsd <= applicable;
  return {
    regime,
    perPackageLimitUsd: Math.round(totalByPackage),
    perKgLimitUsd: Math.round(totalByKg),
    applicableLimitUsd: applicable,
    lossUsd: input.lossUsd ?? null,
    withinLimit: within,
    note: `${regime.label}: limit = lower of ${regime.sdrPerPackage} SDR/pkg (${Math.round(totalByPackage)} USD) and ${regime.sdrPerKg} SDR/kg (${Math.round(totalByKg)} USD), at 1 SDR = ${rate} USD. ${input.lossUsd != null ? (within ? 'Claim is within the carrier limit.' : 'Claim EXCEEDS the carrier limit.') : ''}`.trim(),
  };
}

// ===========================================================================
// 6. Carrier tracking aggregator (deeplink URL builder)
// ===========================================================================
// One container / booking number → opens every major carrier's public tracking
// page. No scraping — only official public tracking URLs.

export interface CarrierTracker { id: string; name: string; urlPattern: string; }
export const CARRIER_TRACKERS: ReadonlyArray<CarrierTracker> = Object.freeze([
  { id: 'maersk', name: 'Maersk', urlPattern: 'https://www.maersk.com/tracking/{q}' },
  { id: 'msc', name: 'MSC', urlPattern: 'https://www.msc.com/en/track-a-shipment?agencyPath=/usa/&trackingNumber={q}' },
  { id: 'cmacgm', name: 'CMA CGM', urlPattern: 'https://www.cma-cgm.com/ebusiness/tracking/search?SearchBy=Container&Reference={q}' },
  { id: 'hapag', name: 'Hapag-Lloyd', urlPattern: 'https://www.hapag-lloyd.com/en/online-business/track/track-by-container.html?container={q}' },
  { id: 'one', name: 'ONE', urlPattern: 'https://www.one-line.com/en/track/{q}' },
  { id: 'cosco', name: 'COSCO', urlPattern: 'https://elines.coscoshipping.com/ebusiness/cargoTracking?trackingType=CONTAINER&number={q}' },
  { id: 'evergreen', name: 'Evergreen', urlPattern: 'https://www.evergreen-line.com/track/TrackCargo?trackType=container&trackNo={q}' },
  { id: 'oocl', name: 'OOCL', urlPattern: 'https://www.oocl.com/eng/ourservices/eservices/tracktrace/Pages/TT.aspx?BLNo={q}' },
  { id: 'zim', name: 'ZIM', urlPattern: 'https://www.zim.com/tools/track-shipment?shipmentId={q}' },
  { id: 'yangming', name: 'Yang Ming', urlPattern: 'https://www.yangming.com/views/TrackTrace/TrackTrace.aspx?CTNRNO={q}' },
  { id: 'hmm', name: 'HMM', urlPattern: 'https://www.hmm21.com/e-service/general/trackNTrace/TrackNTrace.do?cntrNo={q}' },
  { id: 'pil', name: 'PIL', urlPattern: 'https://www.pilship.com/en-track-and-trace/276.html?search={q}' },
]);

export interface TrackingLink { carrier: string; name: string; url: string; }
export function trackingLinks(query: string): TrackingLink[] {
  const q = encodeURIComponent(String(query ?? '').trim());
  return CARRIER_TRACKERS.map((c) => ({ carrier: c.id, name: c.name, url: c.urlPattern.replace('{q}', q) }));
}

// ===========================================================================
// 7. Bunker + BAF (Bunker Adjustment Factor) calculator
// ===========================================================================
// BAF = a surcharge that recovers bunker fuel cost for a lane. The common
// "trade formula" version: BAF = bunker price × consumption factor (per
// TEU/FFE). We compute both the fuel-cost estimate and the BAF surcharge.

export interface BafInput {
  bunkerPriceUsdPerT: number; // VLSFO 0.50%
  /** Bunker consumed per TEU on the lane (tonnes/TEU). */
  consumptionPerTeu: number;
  teu: number;
  /** Trade-formula conversion factor (USD per tonne of bunker price → per TEU). */
  priceFactorPerTeu?: number;
}
export interface BafResult {
  fuelCostUsd: number;
  bafPerTeuUsd: number;
  bafTotalUsd: number;
  note: string;
}
export function bafCalc(input: BafInput): BafResult {
  const factor = input.priceFactorPerTeu ?? 0.0155; // indicative Maersk-style trade formula
  const fuelCost = Math.round(input.bunkerPriceUsdPerT * input.consumptionPerTeu * input.teu);
  const bafPerTeu = Math.round(input.bunkerPriceUsdPerT * factor * 100) / 100;
  const bafTotal = Math.round(bafPerTeu * input.teu);
  return {
    fuelCostUsd: fuelCost,
    bafPerTeuUsd: bafPerTeu,
    bafTotalUsd: bafTotal,
    note: `Bunker at ${input.bunkerPriceUsdPerT} USD/t × consumption ${input.consumptionPerTeu} t/TEU × ${input.teu} TEU; trade-formula BAF = ${input.bunkerPriceUsdPerT} × ${factor} USD/t per TEU.`,
  };
}

// ===========================================================================
// 8. Cargo compatibility checker — IMDG segregation (shared w/ Container tab)
// ===========================================================================
// IMDG Code defines 13 segregation groups + a 1–4 segregation table between
// class pairs (1 = "may be stowed together", 4 = "must be separated by a
// complete compartment or bulkhead"). We carry the simplified IMDG 41st
// amendment class-vs-class segregation table for the principal DG classes.

export type DgClass = '1' | '2.1' | '2.2' | '2.3' | '3' | '4.1' | '4.2' | '4.3' | '5.1' | '5.2' | '6.1' | '6.2' | '7' | '8' | '9';

export interface DgClassInfo { code: DgClass; label: string; }
export const DG_CLASSES: ReadonlyArray<DgClassInfo> = Object.freeze([
  { code: '1', label: 'Explosives' },
  { code: '2.1', label: 'Flammable gases' },
  { code: '2.2', label: 'Non-flammable, non-toxic gases' },
  { code: '2.3', label: 'Toxic gases' },
  { code: '3', label: 'Flammable liquids' },
  { code: '4.1', label: 'Flammable solids' },
  { code: '4.2', label: 'Spontaneously combustible' },
  { code: '4.3', label: 'Dangerous when wet' },
  { code: '5.1', label: 'Oxidizing substances' },
  { code: '5.2', label: 'Organic peroxides' },
  { code: '6.1', label: 'Toxic substances' },
  { code: '6.2', label: 'Infectious substances' },
  { code: '7', label: 'Radioactive material' },
  { code: '8', label: 'Corrosive substances' },
  { code: '9', label: 'Miscellaneous' },
]);

// Segregation matrix: segTable[a][b] = segregation code 1–4 or "—" (away-from/
// separated-from / isolated-by / away-and-separated). Simplified to the IMDG
// 1–4 scale. Diagonal = "—".
const SEG: Partial<Record<DgClass, Partial<Record<DgClass, number>>>> = {
  '2.1': { '3': 2, '4.1': 2, '4.2': 2, '4.3': 2, '5.1': 2, '5.2': 2, '6.1': 2, '8': 2 },
  '2.3': { '5.1': 2, '5.2': 2, '8': 2 },
  '3':   { '2.1': 2, '4.1': 2, '4.2': 2, '4.3': 2, '5.1': 2, '5.2': 2, '6.1': 2, '8': 2 },
  '4.1': { '2.1': 2, '3': 2, '4.2': 2, '4.3': 2, '5.1': 2, '5.2': 2, '8': 2 },
  '4.2': { '2.1': 2, '3': 2, '4.1': 2, '4.3': 2, '5.1': 2, '5.2': 2, '8': 2 },
  '4.3': { '2.1': 2, '3': 2, '4.1': 2, '4.2': 2, '5.1': 2, '5.2': 2, '8': 2 },
  '5.1': { '2.1': 2, '2.3': 2, '3': 2, '4.1': 2, '4.2': 2, '4.3': 2, '5.2': 2, '7': 3, '8': 2 },
  '5.2': { '2.1': 2, '2.3': 2, '3': 2, '4.1': 2, '4.2': 2, '4.3': 2, '5.1': 2, '7': 3, '8': 2 },
  '6.1': { '2.1': 2, '3': 2, '8': 2 },
  '7':   { '5.1': 3, '5.2': 3 },
  '8':   { '2.1': 2, '2.3': 2, '3': 2, '4.1': 2, '4.2': 2, '4.3': 2, '5.1': 2, '5.2': 2, '6.1': 2 },
};

export type SegregationCode = 1 | 2 | 3 | 4;
export const SEGREGATION_LABELS: Record<SegregationCode, string> = {
  1: 'May be stowed together (no segregation)',
  2: 'Separated from (incompatible — different stow or compartment)',
  3: 'Separated by a complete compartment or bulkhead',
  4: 'Separated longitudinally by an intervening complete compartment',
};

export interface SegregationResult {
  a: DgClass;
  b: DgClass;
  code: SegregationCode;
  label: string;
  note: string;
}
export function dgSegregation(a: DgClass, b: DgClass): SegregationResult {
  if (a === b) return { a, b, code: 1, label: SEGREGATION_LABELS[1], note: 'Same class — may be stowed together (subclass-specific rules still apply).' };
  const one = SEG[a]?.[b];
  const two = SEG[b]?.[a];
  const code = (one ?? two ?? 1) as SegregationCode;
  return { a, b, code, label: SEGREGATION_LABELS[code], note: `IMDG (simplified): class ${a} vs class ${b} → segregation ${code}. Confirm against the full IMDG segregation table + UN-number-specific stowage for the cargo.` };
}

// ===========================================================================
// 9. Pallet & packaging wizard
// ===========================================================================
// Standard pallet + box footprint specs, plus a fit-into-container summary.

export interface PalletSpec { code: string; name: string; lmm: number; wmm: number; hmm: number; maxLoadKg: number; }
export const PALLET_SPECS: ReadonlyArray<PalletSpec> = Object.freeze([
  { code: 'eur', name: 'Euro pallet 1200×800×144', lmm: 1200, wmm: 800, hmm: 144, maxLoadKg: 1500 },
  { code: 'us', name: 'US GMA pallet 1219×1016×162', lmm: 1219, wmm: 1016, hmm: 162, maxLoadKg: 1500 },
  { code: 'iso1', name: 'ISO 1 1140×1140×162', lmm: 1140, wmm: 1140, hmm: 162, maxLoadKg: 1500 },
  { code: 'iso2', name: 'ISO 2 1100×1100×162 (Asia)', lmm: 1100, wmm: 1100, hmm: 162, maxLoadKg: 1000 },
  { code: 'au', name: 'Australian 1165×1165×150', lmm: 1165, wmm: 1165, hmm: 150, maxLoadKg: 1500 },
]);

export function palletSpec(code: string): PalletSpec | null {
  return PALLET_SPECS.find((p) => p.code === code) ?? null;
}

/** Boxes per pallet layer + layers (floor + height) + total. */
export function palletPalletFit(palletCode: string, boxLmm: number, boxWmm: number, boxHmm: number, maxHeightMm?: number): {
  perLayer: number; layers: number; total: number; heightUsedMm: number; layout: string;
} | null {
  const p = palletSpec(palletCode);
  if (!p || !boxLmm || !boxWmm || !boxHmm) return null;
  const o1 = Math.floor(p.lmm / boxLmm) * Math.floor(p.wmm / boxWmm);
  const o2 = Math.floor(p.lmm / boxWmm) * Math.floor(p.wmm / boxLmm);
  const perLayer = Math.max(o1, o2);
  const layout = o1 >= o2 ? `${Math.floor(p.lmm / boxLmm)}×${Math.floor(p.wmm / boxWmm)}` : `${Math.floor(p.lmm / boxWmm)}×${Math.floor(p.wmm / boxLmm)}`;
  const cap = maxHeightMm ?? 1800;
  const layers = Math.floor((cap - p.hmm) / boxHmm);
  const total = perLayer * Math.max(0, layers);
  return { perLayer, layers: Math.max(0, layers), total, heightUsedMm: p.hmm + layers * boxHmm, layout };
}

// ===========================================================================
// 10. Letter of credit document checker (UCP 600 rules)
// ===========================================================================
// A "documentary credit" under UCP 600 requires the documents listed in the L/C
// to be presented exactly (Article 14 — strict compliance). We carry a
// checklist of the common required documents + the frequent discrepancy
// patterns; the checker flags likely discrepancies given the presented set.

export interface LcDocument {
  id: string;
  name: string;
  required: boolean;
  /** When present, a list of common discrepancies to check. */
  checks: string[];
}

export const LC_DOCUMENTS: ReadonlyArray<LcDocument> = Object.freeze([
  { id: 'commercial-invoice', name: 'Commercial invoice', required: true, checks: ['Must not show a value exceeding the L/C amount.', 'Currency must match the L/C currency.', 'Must be issued by the beneficiary.'] },
  { id: 'bill-of-lading', name: 'Ocean bill of lading', required: true, checks: ['Must indicate "clean on board".', 'Consignee must match the L/C.', 'Notify party must match the L/C.', 'Port of loading/discharge must match the L/C.', 'Must be signed + dated within the presentation period.'] },
  { id: 'packing-list', name: 'Packing list', required: false, checks: ['Quantities must match the invoice + B/L.', 'Weights must match the B/L.'] },
  { id: 'certificate-of-origin', name: 'Certificate of origin', required: false, checks: ['Issuing authority must be acceptable to the L/C.', 'Origin country must match the L/C requirement.'] },
  { id: 'insurance-certificate', name: 'Insurance certificate', required: false, checks: ['Cover currency + amount ≥ 110% of CIF value.', 'Risks covered must match the L/C (e.g. Institute Cargo Clauses A/B/C).'] },
  { id: 'inspection-certificate', name: 'Inspection / certificate of quality', required: false, checks: ['Must be issued by the nominated inspection agency.', 'Dated before shipment unless the L/C allows otherwise.'] },
]);

export interface LcCheckInput {
  /** Document ids the beneficiary intends to present. */
  presented: string[];
  /** The L/C-required document ids (from field 46A). */
  required: string[];
  invoiceAmount?: number;
  lcAmount?: number;
  insuranceValue?: number;
  cifValue?: number;
}
export interface LcCheckResult {
  missing: LcDocument[];
  extra: LcDocument[];
  checks: Array<{ doc: LcDocument; rule: string; ok: boolean; detail: string }>;
  discrepancies: number;
  cleanPresentation: boolean;
}
export function lcCheck(input: LcCheckInput): LcCheckResult {
  const presented = new Set(input.presented.map((s) => s.toLowerCase()));
  const required = input.required.map((s) => s.toLowerCase());
  const missing = LC_DOCUMENTS.filter((d) => required.includes(d.id) && !presented.has(d.id));
  const extra = LC_DOCUMENTS.filter((d) => presented.has(d.id) && !required.includes(d.id) && d.id !== 'commercial-invoice' && d.id !== 'bill-of-lading');
  const checks: LcCheckResult['checks'] = [];
  for (const d of LC_DOCUMENTS) {
    if (!presented.has(d.id)) continue;
    for (const rule of d.checks) {
      let ok = true; let detail = 'Manual review — verify against the L/C text.';
      if (rule.includes('L/C amount') && input.invoiceAmount != null && input.lcAmount != null) {
        ok = input.invoiceAmount <= input.lcAmount;
        detail = ok ? `Invoice ${input.invoiceAmount} ≤ L/C ${input.lcAmount}.` : `Invoice ${input.invoiceAmount} EXCEEDS L/C ${input.lcAmount}.`;
      }
      if (rule.includes('110% of CIF') && input.insuranceValue != null && input.cifValue != null) {
        ok = input.insuranceValue >= input.cifValue * 1.1;
        detail = ok ? `Insurance ${input.insuranceValue} ≥ 110% CIF ${input.cifValue}.` : `Insurance ${input.insuranceValue} < 110% CIF ${input.cifValue}.`;
      }
      checks.push({ doc: d, rule, ok, detail });
    }
  }
  const discrepancies = checks.filter((c) => !c.ok).length + missing.length;
  return { missing, extra, checks, discrepancies, cleanPresentation: discrepancies === 0 };
}
