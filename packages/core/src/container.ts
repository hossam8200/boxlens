// Container capacity & loading calculations — pure TypeScript, zero DOM.
//
// Real ISO 668 / ISO 6346 internal dimensions for the common container types
// (20′/40′/40′HC/45′HC dry, 20′/40′HC reefer, 20′ tank, 40′ flatrack). The
// floor-packing algorithms (pallet fit, carton fit) try both floor orientations
// and take the maximum — the standard simple-packing bound used by load planners.
// Stacking is bounded by the container's internal height. These are ESTIMATES:
// real stowage depends on cargo shape, lashings, door clearance and weight
// distribution — verify against the stowage plan.

export type PalletType = 'eu' | 'us' | 'iso' | 'asia';

export interface PalletSpec {
  label: string;
  lmm: number; // pallet length (the longer side)
  wmm: number; // pallet width
}

/** Standard pallet footprints (ISO 6780 / common industry sizes). */
export const PALLETS: Readonly<Record<PalletType, PalletSpec>> = Object.freeze({
  eu: { label: 'Euro pallet 1200×800', lmm: 1200, wmm: 800 },
  us: { label: 'US pallet 48×40″ (1219×1016)', lmm: 1219, wmm: 1016 },
  iso: { label: 'ISO pallet 1140×1140', lmm: 1140, wmm: 1140 },
  asia: { label: 'Asia pallet 1100×1100', lmm: 1100, wmm: 1100 },
});

export type ContainerGroup = 'dry' | 'reefer' | 'tank' | 'flatrack' | 'open-top' | 'ventilated';

export interface ContainerDims {
  /** ISO 6346 size/type code (the 4-char key, e.g. 22G1). */
  key: string;
  label: string;
  group: ContainerGroup;
  /** Internal length / width / height in millimetres (null for non-box types). */
  internalLmm: number | null;
  internalWmm: number | null;
  internalHmm: number | null;
  /** Door opening (width × height) in mm — load-through clearance. */
  doorWmm: number | null;
  doorHmm: number | null;
  /** Nominal volume in m³ (null for tank/flatrack). */
  cbm: number | null;
  tare: number;
  maxGross: number;
  maxPayload: number;
}

/**
 * Curated ISO 668 internal dimensions. Values are the published nominal
 * internals used for capacity planning; individual units vary by manufacturer
 * (±50 mm) — always confirm against the CSC plate / door sticker.
 */
export const CONTAINER_DIMS: Readonly<Record<string, ContainerDims>> = Object.freeze({
  '22G1': { key: '22G1', label: '20′ General Purpose (8′6″)', group: 'dry', internalLmm: 5898, internalWmm: 2352, internalHmm: 2393, doorWmm: 2340, doorHmm: 2280, cbm: 33.2, tare: 2300, maxGross: 30480, maxPayload: 28180 },
  '42G1': { key: '42G1', label: '40′ General Purpose (8′6″)', group: 'dry', internalLmm: 12032, internalWmm: 2352, internalHmm: 2392, doorWmm: 2340, doorHmm: 2280, cbm: 67.5, tare: 3700, maxGross: 30480, maxPayload: 26780 },
  '45G1': { key: '45G1', label: '40′ High Cube (9′6″)', group: 'dry', internalLmm: 12032, internalWmm: 2352, internalHmm: 2698, doorWmm: 2340, doorHmm: 2585, cbm: 76.3, tare: 3900, maxGross: 34800, maxPayload: 30900 },
  'L5G1': { key: 'L5G1', label: '45′ High Cube (9′6″)', group: 'dry', internalLmm: 13510, internalWmm: 2352, internalHmm: 2750, doorWmm: 2400, doorHmm: 2600, cbm: 86.0, tare: 4700, maxGross: 34800, maxPayload: 30100 },
  '22R1': { key: '22R1', label: '20′ Reefer (8′6″)', group: 'reefer', internalLmm: 5444, internalWmm: 2284, internalHmm: 2235, doorWmm: 2290, doorHmm: 2135, cbm: 28.3, tare: 3000, maxGross: 30480, maxPayload: 27480 },
  '45R1': { key: '45R1', label: '40′ Reefer High Cube (9′6″)', group: 'reefer', internalLmm: 11567, internalWmm: 2284, internalHmm: 2500, doorWmm: 2290, doorHmm: 2435, cbm: 67.0, tare: 4130, maxGross: 34000, maxPayload: 29870 },
  '22T1': { key: '22T1', label: '20′ Tank', group: 'tank', internalLmm: null, internalWmm: null, internalHmm: null, doorWmm: null, doorHmm: null, cbm: null, tare: 3650, maxGross: 30480, maxPayload: 26830 },
  '42P1': { key: '42P1', label: '40′ Flatrack (8′6″)', group: 'flatrack', internalLmm: 12080, internalWmm: 2438, internalHmm: null, doorWmm: null, doorHmm: null, cbm: null, tare: 5200, maxGross: 45000, maxPayload: 39800 },
});

export type VolWeightMode = 'air' | 'sea' | 'road' | 'courier';

/** Volumetric (dimensional) weight conversion factors — kg per m³. */
export const VOL_WEIGHT_FACTORS: Readonly<Record<VolWeightMode, number>> = Object.freeze({
  air: 167, // IATA standard: 6000 cm³ = 1 kg → 1 m³ = 167 kg
  sea: 1000, // 1 m³ of water = 1000 kg (sea-freight LCL break-even)
  road: 333, // 3 m³ = 1 t (common European road-freight conversion)
  courier: 200, // 5000 cm³ = 1 kg (DHL/FedEx/UPS express)
});

/** Volume of a rectangular carton in cubic metres from millimetre dimensions. */
export function cbm(lengthMm: number, widthMm: number, heightMm: number): number {
  const v = (lengthMm * widthMm * heightMm) / 1e9;
  return Math.round(v * 1000) / 1000;
}

export interface PalletFitResult {
  count: number;
  layout: string;
  pallet: PalletSpec;
  floorUsedPct: number;
}

/** Maximum number of pallets of a given footprint that fit on the container floor. */
export function palletFit(dimsKey: string, palletType: PalletType): PalletFitResult | null {
  const d = CONTAINER_DIMS[dimsKey];
  const p = PALLETS[palletType];
  if (!d || !p) return null;
  if (d.internalLmm == null || d.internalWmm == null) {
    return { count: 0, layout: 'n/a (no box floor)', pallet: p, floorUsedPct: 0 };
  }
  const fL = d.internalLmm;
  const fW = d.internalWmm;
  // Two orientations; floor() of each axis then multiply. Take the max.
  const o1 = Math.floor(fL / p.lmm) * Math.floor(fW / p.wmm);
  const o2 = Math.floor(fL / p.wmm) * Math.floor(fW / p.lmm);
  const count = Math.max(o1, o2);
  const used = count * (p.lmm * p.wmm) / 1e6; // m² used
  const floor = (fL * fW) / 1e6; // m² floor
  const layout = o1 >= o2
    ? `${Math.floor(fL / p.lmm)}×${Math.floor(fW / p.wmm)} (lengthwise)`
    : `${Math.floor(fL / p.wmm)}×${Math.floor(fW / p.lmm)} (rotated)`;
  return {
    count,
    layout,
    pallet: p,
    floorUsedPct: Math.round((used / floor) * 100),
  };
}

export interface CartonFitResult {
  count: number;
  usedCbm: number;
  utilizationPct: number;
  layers: number;
  perLayer: number;
}

/** Maximum cartons of the given size (mm) that fit (floor packing × height stacking). */
export function cartonFit(
  dimsKey: string,
  cartonLmm: number,
  cartonWmm: number,
  cartonHmm: number,
): CartonFitResult | null {
  const d = CONTAINER_DIMS[dimsKey];
  if (!d || !cartonLmm || !cartonWmm || !cartonHmm) return null;
  if (d.internalLmm == null || d.internalWmm == null || d.internalHmm == null) return null;
  const fL = d.internalLmm;
  const fW = d.internalWmm;
  const fH = d.internalHmm;
  // Try both floor orientations × the natural carton height for stacking.
  const o1perLayer = Math.floor(fL / cartonLmm) * Math.floor(fW / cartonWmm);
  const o2perLayer = Math.floor(fL / cartonWmm) * Math.floor(fW / cartonLmm);
  const perLayer = Math.max(o1perLayer, o2perLayer);
  const layers = Math.floor(fH / cartonHmm);
  const count = perLayer * layers;
  const cartonCbm = cbm(cartonLmm, cartonWmm, cartonHmm);
  const usedCbm = Math.round(count * cartonCbm * 1000) / 1000;
  const utilizationPct = d.cbm ? Math.round((usedCbm / d.cbm) * 100) : 0;
  return { count, usedCbm, utilizationPct, layers, perLayer };
}

/** Volumetric (dimensional) weight in kg from millimetre dimensions + mode. */
export function volumetricWeight(
  lengthMm: number,
  widthMm: number,
  heightMm: number,
  mode: VolWeightMode,
): number {
  const factor = VOL_WEIGHT_FACTORS[mode];
  const volM3 = (lengthMm * widthMm * heightMm) / 1e9;
  return Math.round(volM3 * factor);
}

/** Volume utilisation % of a container given a cargo volume in m³. */
export function utilization(cargoCbm: number, dimsKey: string): number | null {
  const d = CONTAINER_DIMS[dimsKey];
  if (!d || d.cbm == null || d.cbm <= 0) return null;
  return Math.min(100, Math.round((cargoCbm / d.cbm) * 100));
}

/** Max payload (cargo) = max gross − tare, for a size/type key. */
export function maxPayloadCalc(dimsKey: string): number | null {
  const d = CONTAINER_DIMS[dimsKey];
  if (!d) return null;
  return d.maxGross - d.tare;
}

/** List all container dimension records (for the cheatsheet table). */
export function listContainerDims(): ContainerDims[] {
  return Object.values(CONTAINER_DIMS);
}
