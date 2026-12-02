// Trade-tools catalog — pure data, no DOM, no imports. Shared between the
// lazy-loaded #/tools page (tools.ts, which wires the calculators) and the
// /dashboards gallery (shell.ts, which renders a tools grid + sidebar) so the
// gallery can list the tools without pulling the whole tools module (and its
// @boxlens/core dependency) into the main bundle.

export type GroupId = 'docs-tariffs' | 'cost' | 'ops';

export interface ToolGroup {
  id: GroupId;
  label: string;
  accent: string;
}

export interface ToolDef {
  id: string;
  icon: string;
  title: string;
  blurb: string;
  badge: string;
  group: GroupId;
  /** ≤7-char label for chips / sidebar items. */
  short: string;
}

export const GROUPS: ToolGroup[] = [
  { id: 'docs-tariffs', label: 'Documents & Tariffs', accent: 'var(--cat-docs)' },
  { id: 'cost', label: 'Cost & Commercial', accent: 'var(--cat-cost)' },
  { id: 'ops', label: 'Operations & Cargo', accent: 'var(--cat-ops)' },
];

// Ordered 1–10 by workflow group; the index (+1) is the tile / chip / sidebar
// number. Each tool is a compact offline calculator built on @boxlens/core.
export const TOOLS: ToolDef[] = [
  { id: 'docs', icon: '📄', title: 'Shipping Documents Generator', badge: 'OFFLINE', group: 'docs-tariffs', short: 'Docs', blurb: 'Commercial Invoice, Packing List, B/L, SLI, Certificate of Origin → PDF.' },
  { id: 'hs', icon: '🔢', title: 'HS Code + Tariff Lookup', badge: 'OFFLINE', group: 'docs-tariffs', short: 'HS', blurb: 'HS-6 commodity search + indicative MFN duties for US/EU/CN/JP.' },
  { id: 'incoterms', icon: '⚖️', title: 'Incoterms 2020 Risk Matrix', badge: 'OFFLINE', group: 'docs-tariffs', short: 'Incot', blurb: 'Risk/cost transfer, carriage, insurance, clearance — all 11 terms.' },
  { id: 'demurrage', icon: '⏱', title: 'Demurrage & Detention', badge: 'OFFLINE', group: 'cost', short: 'Dem', blurb: 'Free time + per-day charges for 8 carriers, 20/40 ft.' },
  { id: 'claims', icon: '⚖️', title: 'Cargo Claims Limit', badge: 'OFFLINE', group: 'cost', short: 'Claim', blurb: 'Hague-Visby / Hamburg / Rotterdam SDR limits → USD.' },
  { id: 'baf', icon: '⛽', title: 'Bunker + BAF Calculator', badge: 'OFFLINE', group: 'cost', short: 'BAF', blurb: 'Fuel cost + trade-formula Bunker Adjustment Factor per TEU.' },
  { id: 'lc', icon: '📋', title: 'Letter of Credit Checker', badge: 'OFFLINE', group: 'cost', short: 'L/C', blurb: 'UCP 600 presentation check with discrepancy tests.' },
  { id: 'tracking', icon: '🛰', title: 'Carrier Tracking Aggregator', badge: 'LINKS', group: 'ops', short: 'Track', blurb: 'One number → every carrier’s official tracking page.' },
  { id: 'dg', icon: '☣️', title: 'DG Compatibility Checker', badge: 'OFFLINE', group: 'ops', short: 'DG', blurb: 'IMDG class-vs-class segregation (codes 1–4).' },
  { id: 'pallet', icon: '📦', title: 'Pallet & Packaging Wizard', badge: 'OFFLINE', group: 'ops', short: 'Pallet', blurb: 'Boxes-per-layer, layers, total cartons + layout grid.' },
];

/** 1-based workflow number for a tool id (used on tiles / chips / sidebar). */
export function toolNumber(id: string): number {
  return TOOLS.findIndex((t) => t.id === id) + 1;
}

/** A tool id is valid iff it is one of the ten. */
export function isToolId(id: string | undefined | null): id is string {
  return !!id && TOOLS.some((t) => t.id === id);
}
