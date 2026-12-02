// Trade Tools — the ten standalone business tools (v2.8 roadmap §B), hosted as
// a single #/tools route inside the dashboards shell. A tile-button gallery
// (one button per tool) drives an active-panel UX: click a tile to open that
// tool. Each tool is a compact calculator built on the pure @boxlens/core
// `trade` module. Key free-text fields (Shipper, country, port, currency,
// Incoterms, carrier, HS code) use the shared searchable autocomplete.
// Pure DOM, no fetch — everything runs offline.
import { trade } from '@boxlens/core';
import { el } from './framework/components';
import { autocompleteField, type AutocompleteItem } from './framework/autocomplete';
import { COUNTRY_ITEMS, PORT_ITEMS } from '../vgm/ports';

function esc(s: unknown): string {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function escAttr(s: unknown): string {
  return esc(s).replace(/"/g, '&quot;');
}
function kv(k: string, v: string): string {
  return '<div class="vgm-kv"><div class="tiny muted">' + k + '</div><div class="mono"><b>' + v + '</b></div></div>';
}
function fmt(n: number | null | undefined, unit: string): string {
  return n == null ? '—' : `${n.toLocaleString('en-US')} <span class="muted tiny">${unit}</span>`;
}
function statusBadge(kind: 'valid' | 'invalid' | 'stale', title: string, detail: string): string {
  const ic = kind === 'valid' ? '✓' : kind === 'invalid' ? '✗' : '⏱';
  const cls = kind === 'valid' ? 'vgm-ok' : kind === 'invalid' ? 'vgm-bad' : 'vgm-warn';
  return `<div class="vgm-status ${cls}"><span class="vgm-status-ic">${ic}</span><div><div class="vgm-status-title">${title}</div>` +
    `<div class="vgm-status-detail">${detail}</div></div></div>`;
}
function badge(cls: string, label: string): string {
  return `<span class="dc-badge dc-${cls}"><span class="dot"></span>${esc(label)}</span>`;
}

// ---- autocomplete datasets (all offline, public reference data) ----
/** Common trade currencies (ISO 4217) — value is the 3-letter code. */
const CURRENCY_PAIRS: ReadonlyArray<readonly [string, string]> = Object.freeze([
  ['USD', 'US Dollar'], ['EUR', 'Euro'], ['GBP', 'Pound Sterling'], ['CNY', 'Chinese Yuan (RMB)'],
  ['JPY', 'Japanese Yen'], ['AED', 'UAE Dirham'], ['SGD', 'Singapore Dollar'], ['HKD', 'Hong Kong Dollar'],
  ['AUD', 'Australian Dollar'], ['CAD', 'Canadian Dollar'], ['INR', 'Indian Rupee'], ['CHF', 'Swiss Franc'],
  ['KRW', 'South Korean Won'], ['BRL', 'Brazilian Real'], ['MXN', 'Mexican Peso'], ['ZAR', 'South African Rand'],
  ['SEK', 'Swedish Krona'], ['NOK', 'Norwegian Krone'], ['DKK', 'Danish Krone'], ['TRY', 'Turkish Lira'],
  ['SAR', 'Saudi Riyal'], ['RUB', 'Russian Rouble'], ['PLN', 'Polish Zloty'], ['NZD', 'New Zealand Dollar'],
  ['TWD', 'Taiwan Dollar'], ['THB', 'Thai Baht'], ['MYR', 'Malaysian Ringgit'], ['IDR', 'Indonesian Rupiah'],
  ['PHP', 'Philippine Peso'], ['VND', 'Vietnamese Dong'], ['EGP', 'Egyptian Pound'], ['NGN', 'Nigerian Naira'],
  ['KES', 'Kenyan Shilling'], ['CLP', 'Chilean Peso'], ['ARS', 'Argentine Peso'], ['ILS', 'Israeli Shekel'],
]);
const CURRENCY_ITEMS: readonly AutocompleteItem[] = Object.freeze(
  CURRENCY_PAIRS.map(([v, l]) => ({ value: v, label: `${v} — ${l}` })),
);
/** Major shipping lines + global forwarders/3PLs — value is the company name. */
const SHIPPER_ITEMS: readonly AutocompleteItem[] = Object.freeze(
  [
    'Maersk', 'MSC (Mediterranean Shipping Company)', 'CMA CGM', 'Hapag-Lloyd', 'ONE (Ocean Network Express)',
    'COSCO Shipping', 'Evergreen Marine', 'ZIM Integrated Shipping', 'OOCL', 'Yang Ming Marine Transport',
    'HMM', 'Pacific International Lines (PIL)', 'DHL Global Forwarding', 'Kuehne+Nagel', 'DB Schenker',
    'Expeditors International', 'Sinotrans', 'DSV', 'Geodis', 'Bolloré Logistics', 'Nippon Express',
    'Kintetsu World Express', 'Agility Logistics', 'CEVA Logistics', 'Hitachi Transport System',
  ].map((n) => ({ value: n, label: n })),
);
/** Carrier names (carries a B/L) — for the Documents "Carrier" field. */
const CARRIER_ITEMS: readonly AutocompleteItem[] = Object.freeze(
  trade.CARRIER_FREE_TIME.map((c) => ({ value: c.carrier, label: c.carrier })),
);
/** Incoterms 2020 — value is the 3-letter code. */
const INCOTERM_ITEMS: readonly AutocompleteItem[] = Object.freeze(
  trade.INCOTERMS_2020.map((t) => ({ value: t.code, label: `${t.code} — ${t.name}` })),
);
/** Curated HS-6 codes — value is the 6-digit code. */
const HS_ITEMS: readonly AutocompleteItem[] = Object.freeze(
  trade.HS_DB.map((h) => ({ value: h.hs6, label: `${h.hs6} — ${h.description}` })),
);

/** Build a labelled autocomplete field whose inner <input> carries the given id,
 *  so the existing `$('#id').value` reads keep working. Returns the field node. */
function acField(opts: {
  id: string; label: string; placeholder: string;
  items: readonly AutocompleteItem[]; value?: string;
}): HTMLElement {
  const field = autocompleteField({
    label: opts.label, placeholder: opts.placeholder, value: opts.value ?? '',
    items: opts.items, onChange: () => { /* value read live via input.id */ },
  });
  const input = field.querySelector<HTMLInputElement>('.vgm-ac-input');
  if (input) input.id = opts.id;
  return field;
}
/** Replace a `<div id="ac-slot-…">` placeholder (already in the DOM) with a real
 *  autocomplete field. Scoped to `root` so multiple routes never clash. */
function injectAc(root: HTMLElement, slotId: string, opts: {
  id: string; label: string; placeholder: string;
  items: readonly AutocompleteItem[]; value?: string;
}): void {
  const slot = root.querySelector<HTMLElement>(`#${slotId}`);
  if (!slot) return;
  slot.replaceWith(acField(opts));
}

type GroupId = 'docs-tariffs' | 'cost' | 'ops';
interface ToolGroup { id: GroupId; label: string; accent: string; }
const GROUPS: ToolGroup[] = [
  { id: 'docs-tariffs', label: 'Documents & Tariffs', accent: 'var(--cat-docs)' },
  { id: 'cost', label: 'Cost & Commercial', accent: 'var(--cat-cost)' },
  { id: 'ops', label: 'Operations & Cargo', accent: 'var(--cat-ops)' },
];
interface ToolDef { id: string; icon: string; title: string; blurb: string; badge: string; group: GroupId; short: string; }
// Ordered 1–10 by workflow group; the index (+1) is the tile/chip number.
// `short` is the sticky-chip label (kept ≤7 chars so 10 chips fit one row).
const TOOLS: ToolDef[] = [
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

export function renderTools(root: HTMLElement): void {
  root.innerHTML = '';

  // ---- Compact header (one row) ----
  const head = el('div', { class: 'glass vgm-head tools-head-compact' });
  head.innerHTML =
    '<div class="vgm-head-row"><h1>Trade Tools</h1>' +
    '<span class="dc-badge dc-live"><span class="dot"></span>OFFLINE · client-side</span></div>' +
    '<p class="tiny muted tools-head-hint">Pick a tile below to open a tool · key fields (shipper, country, port, currency, Incoterms, carrier, HS) autocomplete as you type.</p>';
  root.appendChild(head);

  // ---- Tool launcher: contained panel, grouped + labeled rows, numbered,
  //      color-striped tiles (the prominent "pick a tool" zone). Collapsible
  //      so that once a tool is picked the panel folds away and the active
  //      tool's form rises to the top of the page. ----
  const launcher = el('section', { class: 'glass tool-launcher' });
  launcher.innerHTML =
    '<div class="tool-launcher-head"><h2>Pick a tool</h2>' +
    '<span class="tiny muted">10 tools · grouped by workflow</span>' +
    '<button type="button" class="btn btn-ghost sm tool-launcher-toggle" aria-expanded="true">Hide ▾</button></div>';
  const tilesWrap = el('div', { class: 'tools-tiles', role: 'list' });
  for (const g of GROUPS) {
    const groupTools = TOOLS.filter((t) => t.group === g.id);
    const grp = el('div', { class: 'tool-group', 'data-cat': g.id, role: 'group',
      'aria-label': g.label });
    grp.innerHTML =
      `<div class="tool-group-label"><span class="tool-group-stripe"></span>` +
      `<span class="tool-group-name">${esc(g.label)}</span>` +
      `<span class="tiny muted tool-group-count">${groupTools.length}</span></div>`;
    const grid = el('div', { class: 'tile-grid tool-group-grid' });
    for (const t of groupTools) {
      const num = TOOLS.findIndex((x) => x.id === t.id) + 1;
      const tile = el('button', {
        type: 'button',
        class: 'tile',
        'data-tool': t.id,
        'data-cat': t.group,
        'aria-label': `Open ${t.title}`,
        role: 'listitem',
      });
      tile.innerHTML =
        `<span class="tile-num">${num}</span>` +
        `<span class="tile-stripe"></span>` +
        `<div class="tile-icon-chip">${t.icon}</div>` +
        `<div class="tile-body"><div class="tile-title">${esc(t.title)}</div>` +
        `<div class="tile-blurb muted small">${esc(t.blurb)}</div></div>` +
        `<div class="tile-foot"><span class="dc-badge dc-live"><span class="dot"></span>${esc(t.badge)}</span>` +
        `<span class="status-hint"></span></div>`;
      tile.addEventListener('click', () => selectTool(t.id, true));
      grid.appendChild(tile);
    }
    grp.appendChild(grid);
    tilesWrap.appendChild(grp);
  }
  launcher.appendChild(tilesWrap);
  root.appendChild(launcher);
  // Collapse toggle: folds the tile groups so the active tool rises to the top.
  const toggle = launcher.querySelector<HTMLButtonElement>('.tool-launcher-toggle')!;
  toggle.addEventListener('click', () => setLauncherCollapsed(!launcher.classList.contains('collapsed')));

  // ---- Sticky compact switcher bar: breadcrumb + 10 numbered chips, always
  //      reachable while you are deep in a tool's form/results. ----
  const switcher = el('div', { class: 'glass tool-switcher' });
  const chipsHtml = TOOLS.map((t) => {
    const num = TOOLS.findIndex((x) => x.id === t.id) + 1;
    return `<button type="button" class="switch-chip" data-tool="${t.id}" data-cat="${t.group}" ` +
      `title="${escAttr(t.title)}" aria-label="${escAttr(t.title)}">` +
      `<span class="switch-chip-num">${num}</span><span class="switch-chip-lbl">${esc(t.short)}</span>` +
      `<span class="switch-chip-dot"></span></button>`;
  }).join('');
  switcher.innerHTML =
    '<div class="tool-switcher-cur"><span class="tiny muted">Showing</span>' +
    '<span id="toolsActiveName" class="mono"></span></div>' +
    `<div class="tool-switcher-chips">${chipsHtml}</div>`;
  root.appendChild(switcher);
  for (const chip of switcher.querySelectorAll<HTMLButtonElement>('.switch-chip')) {
    chip.addEventListener('click', () => selectTool(chip.dataset.tool ?? '', true));
  }

  // ---- Panel: every tool card rendered; only the active one is shown ----
  const panel = el('div', { class: 'tools-panel', id: 'toolsPanel' });
  for (const t of TOOLS) {
    const card = el('article', { class: 'glass vgm-card tools-card', id: `tool-${t.id}`, hidden: '' });
    card.innerHTML =
      `<div class="tools-head"><span style="font-size:1.4rem">${t.icon}</span>` +
      `<div><h3>${esc(t.title)}</h3><div class="tools-id">${esc(t.id)}</div></div>` +
      badge('live', t.badge) + '</div>' +
      `<div id="body-${t.id}"></div>`;
    panel.appendChild(card);
  }
  root.appendChild(panel);

  // ---- Wire each tool (cards are in the DOM; hidden ones still wire fine) ----
  wireDocs(root); wireHs(root); wireIncoterms(root); wireDemurrage(root);
  wireClaims(root); wireTracking(root); wireBaf(root); wireDg(root); wirePallet(root); wireLc(root);

  // ---- Default to the first tool ----
  selectTool(TOOLS[0]!.id);

  // ---- Fold/unfold the launcher. When folded the tile groups hide and the
  //      active tool's card rises to just under the sticky switcher. ----
  function setLauncherCollapsed(collapsed: boolean): void {
    launcher.classList.toggle('collapsed', collapsed);
    toggle.textContent = collapsed ? 'Show tools ▾' : 'Hide ▾';
    toggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
  }

  // ---- Show one tool at a time + highlight its tile + sticky chip. A
  //      user-initiated pick also folds the launcher so the tool rises up. ----
  function selectTool(id: string, userInitiated = false): void {
    for (const card of root.querySelectorAll<HTMLElement>('.tools-card')) {
      card.hidden = card.id !== `tool-${id}`;
    }
    for (const tile of root.querySelectorAll<HTMLButtonElement>('.tools-tiles .tile')) {
      const on = tile.dataset.tool === id;
      tile.classList.toggle('active', on);
      tile.setAttribute('aria-current', on ? 'true' : 'false');
    }
    for (const chip of root.querySelectorAll<HTMLButtonElement>('.tool-switcher .switch-chip')) {
      const on = chip.dataset.tool === id;
      chip.classList.toggle('active', on);
      chip.setAttribute('aria-current', on ? 'true' : 'false');
    }
    const name = root.querySelector<HTMLElement>('#toolsActiveName');
    if (name) name.textContent = TOOLS.find((t) => t.id === id)?.title ?? id;
    if (userInitiated) setLauncherCollapsed(true);
    // Bring the just-shown card into view (jsdom / SSR have no scrollIntoView).
    const card = root.querySelector<HTMLElement>(`#tool-${id}`);
    if (card && typeof card.scrollIntoView === 'function') card.scrollIntoView({ block: 'nearest' });
  }
}

// shared scoped query helper (root is the tools mount point; falls back to document)
function $<T extends HTMLElement>(sel: string): T | null {
  return document.querySelector<T>(sel);
}
function numVal(sel: string): number {
  const v = parseFloat(($<HTMLInputElement>(sel))?.value ?? '');
  return Number.isFinite(v) ? v : 0;
}

// ---- 1. Shipping documents generator ----
function wireDocs(root: HTMLElement): void {
  const body = $<HTMLElement>('#body-docs')!;
  const docOpts = [
    ['commercial-invoice', 'Commercial Invoice'],
    ['packing-list', 'Packing List'],
    ['bill-of-lading', 'Bill of Lading'],
    ['sli', "Shipper's Letter of Instruction"],
    ['certificate-of-origin', 'Certificate of Origin'],
  ].map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
  body.innerHTML =
    '<div class="vgm-calc-grid">' +
    '<div><label for="docType">Document</label><select id="docType" class="vgm-input">' + docOpts + '</select></div>' +
    '<div><label for="docNo">Doc no.</label><input id="docNo" class="vgm-input" placeholder="INV-2026-001" /></div>' +
    '<div><label for="docDate">Date</label><input id="docDate" class="vgm-input" type="date" /></div>' +
    '<div id="ac-slot-docShip"></div>' +
    '<div id="ac-slot-docShipC"></div>' +
    '<div id="ac-slot-docCons"></div>' +
    '<div id="ac-slot-docConsC"></div>' +
    '<div id="ac-slot-docCarrier"></div>' +
    '<div><label for="docBl">B/L no.</label><input id="docBl" class="vgm-input" placeholder="BL-2026-001" /></div>' +
    '<div id="ac-slot-docPol"></div>' +
    '<div id="ac-slot-docPod"></div>' +
    '<div id="ac-slot-docInc"></div>' +
    '<div id="ac-slot-docCur"></div>' +
    '</div>' +
    '<div class="tiny muted" style="margin:6px 0">Line items: description · HS · origin · qty · unit · unit price · net kg · gross kg</div>' +
    '<div id="docLines"></div>' +
    '<div class="vgm-row"><button class="btn sm" id="docAddLine" type="button">+ Add line</button>' +
    '<button class="btn btn-primary" id="docGo" type="button">Build document</button></div>' +
    '<div id="docResult" class="vgm-result" aria-live="polite"></div>';
  // Inject autocomplete fields into the placeholder slots.
  injectAc(root, 'ac-slot-docShip', { id: 'docShip', label: 'Shipper', placeholder: 'ACME Logistics', items: SHIPPER_ITEMS });
  injectAc(root, 'ac-slot-docShipC', { id: 'docShipC', label: 'Shipper country', placeholder: 'US', items: COUNTRY_ITEMS });
  injectAc(root, 'ac-slot-docCons', { id: 'docCons', label: 'Consignee', placeholder: 'Globex GmbH', items: SHIPPER_ITEMS });
  injectAc(root, 'ac-slot-docConsC', { id: 'docConsC', label: 'Consignee country', placeholder: 'DE', items: COUNTRY_ITEMS });
  injectAc(root, 'ac-slot-docCarrier', { id: 'docCarrier', label: 'Carrier (optional)', placeholder: 'Maersk', items: CARRIER_ITEMS });
  injectAc(root, 'ac-slot-docPol', { id: 'docPol', label: 'Port of loading', placeholder: 'USNYC', items: PORT_ITEMS });
  injectAc(root, 'ac-slot-docPod', { id: 'docPod', label: 'Port of discharge', placeholder: 'DEHAM', items: PORT_ITEMS });
  injectAc(root, 'ac-slot-docInc', { id: 'docInc', label: 'Incoterms', placeholder: 'CIF', items: INCOTERM_ITEMS });
  injectAc(root, 'ac-slot-docCur', { id: 'docCur', label: 'Currency', placeholder: 'USD', items: CURRENCY_ITEMS, value: 'USD' });

  const addLine = (desc = '', hs = '', org = '', qty = '', unit = 'PCS', price = '', net = '', gross = ''): void => {
    const wrap = $<HTMLElement>('#docLines')!;
    const row = el('div', { class: 'vgm-line-row', style: 'flex-wrap:wrap' });
    row.innerHTML =
      '<input class="vgm-input dl-desc" style="flex:2 1 180px" placeholder="Description" value="' + escAttr(desc) + '" />' +
      '<input class="vgm-input dl-hs mono" style="flex:1 1 90px" placeholder="HS" value="' + escAttr(hs) + '" list="hsDatalist" />' +
      '<input class="vgm-input dl-org mono" style="flex:1 1 70px" placeholder="Origin" value="' + escAttr(org) + '" list="countryDatalist" />' +
      '<input class="vgm-input dl-qty" type="number" style="flex:1 1 70px" placeholder="Qty" value="' + escAttr(qty) + '" />' +
      '<input class="vgm-input dl-unit" style="flex:1 1 70px" placeholder="Unit" value="' + escAttr(unit) + '" />' +
      '<input class="vgm-input dl-price" type="number" style="flex:1 1 90px" placeholder="Unit price" value="' + escAttr(price) + '" />' +
      '<input class="vgm-input dl-net" type="number" style="flex:1 1 80px" placeholder="Net kg" value="' + escAttr(net) + '" />' +
      '<input class="vgm-input dl-gross" type="number" style="flex:1 1 80px" placeholder="Gross kg" value="' + escAttr(gross) + '" />' +
      '<button class="btn sm dl-del" type="button">✕</button>';
    row.querySelector<HTMLButtonElement>('.dl-del')!.addEventListener('click', () => row.remove());
    wrap.appendChild(row);
  };
  // Lightweight native <datalist> autocomplete for the per-line HS + origin
  // (the rich combobox is reserved for the main form fields above).
  if (!document.getElementById('hsDatalist')) {
    const dl = el('datalist', { id: 'hsDatalist' });
    dl.innerHTML = HS_ITEMS.map((h) => `<option value="${escAttr(h.value)}">${esc(h.label)}</option>`).join('');
    document.body.appendChild(dl);
  }
  if (!document.getElementById('countryDatalist')) {
    const dl = el('datalist', { id: 'countryDatalist' });
    dl.innerHTML = COUNTRY_ITEMS.map((c) => `<option value="${escAttr(c.value)}">${esc(c.label)}</option>`).join('');
    document.body.appendChild(dl);
  }
  $<HTMLButtonElement>('#docAddLine')!.addEventListener('click', () => addLine());
  // seed a sample line
  addLine('T-shirts, cotton', '610910', 'CN', '1000', 'PCS', '5', '200', '220');
  $<HTMLButtonElement>('#docGo')!.addEventListener('click', () => {
    const rows = Array.from($<HTMLElement>('#docLines')!.querySelectorAll<HTMLElement>('.vgm-line-row'));
    const lines = rows.map((r) => ({
      description: r.querySelector<HTMLInputElement>('.dl-desc')?.value ?? '',
      hsCode: r.querySelector<HTMLInputElement>('.dl-hs')?.value ?? undefined,
      originCountry: r.querySelector<HTMLInputElement>('.dl-org')?.value ?? undefined,
      quantity: +(r.querySelector<HTMLInputElement>('.dl-qty')?.value ?? 0) || 0,
      unit: r.querySelector<HTMLInputElement>('.dl-unit')?.value ?? 'PCS',
      unitPrice: +(r.querySelector<HTMLInputElement>('.dl-price')?.value ?? 0) || 0,
      netWeightKg: +(r.querySelector<HTMLInputElement>('.dl-net')?.value ?? 0) || undefined,
      grossWeightKg: +(r.querySelector<HTMLInputElement>('.dl-gross')?.value ?? 0) || undefined,
    }));
    const r = trade.buildDoc({
      type: $<HTMLSelectElement>('#docType')!.value as trade.DocType,
      docNo: $<HTMLInputElement>('#docNo')!.value || 'DRAFT',
      date: $<HTMLInputElement>('#docDate')!.value || new Date().toISOString().slice(0, 10),
      shipper: { name: $<HTMLInputElement>('#docShip')!.value, address: '', country: $<HTMLInputElement>('#docShipC')!.value },
      consignee: { name: $<HTMLInputElement>('#docCons')!.value, address: '', country: $<HTMLInputElement>('#docConsC')!.value },
      carrier: $<HTMLInputElement>('#docCarrier')!.value || undefined,
      blNo: $<HTMLInputElement>('#docBl')!.value,
      portOfLoading: $<HTMLInputElement>('#docPol')!.value,
      portOfDischarge: $<HTMLInputElement>('#docPod')!.value,
      incoterms: $<HTMLInputElement>('#docInc')!.value,
      currency: $<HTMLInputElement>('#docCur')!.value || 'USD',
      lines,
    });
    const box = $<HTMLElement>('#docResult')!;
    const html = statusBadge(r.warnings.length ? 'invalid' : 'valid', r.title + ' · ' + r.docNo, r.warnings.join('; ') || 'Built') +
      '<div class="vgm-kv-grid">' +
      kv('Lines', String(r.input.lines.length)) +
      kv('Total qty', fmt(r.totals.quantity, '')) +
      kv('Net weight', fmt(r.totals.netWeightKg, 'kg')) +
      kv('Gross weight', fmt(r.totals.grossWeightKg, 'kg')) +
      kv('Amount', '<b>' + r.totals.amount.toLocaleString('en-US') + ' ' + esc(r.input.currency) + '</b>') + '</div>' +
      '<div class="vgm-row" style="margin-top:10px"><button class="btn btn-primary sm" id="docPrint" type="button">Print / PDF</button></div>';
    box.innerHTML = html;
    $<HTMLButtonElement>('#docPrint')!.addEventListener('click', () => printDoc(r));
  });
  function printDoc(r: ReturnType<typeof trade.buildDoc>): void {
    const w = window.open('', '_blank', 'width=820,height=900');
    if (!w) return;
    const lines = r.input.lines.map((l) =>
      `<tr><td>${esc(l.description)}</td><td class="mono">${esc(l.hsCode ?? '')}</td><td class="mono">${esc(l.originCountry ?? '')}</td><td>${l.quantity} ${esc(l.unit)}</td><td class="mono">${(l.quantity * l.unitPrice).toFixed(2)}</td><td class="mono">${esc(l.grossWeightKg ?? '—')}</td></tr>`).join('');
    w.document.write(
      '<!doctype html><html><head><meta charset="utf-8"><title>' + esc(r.title) + ' ' + esc(r.docNo) + '</title>' +
      '<style>body{font-family:Arial,sans-serif;margin:32px;color:#111}h1{font-size:20px;margin:0 0 4px}' +
      'table{border-collapse:collapse;width:100%;margin:12px 0;font-size:12px}td,th{border:1px solid #999;padding:6px 8px;text-align:left}th{background:#f0f0f0}' +
      '.mono{font-family:monospace}.muted{color:#666;font-size:11px}</style></head><body>' +
      '<h1>' + esc(r.title) + '</h1><p class="muted">No. ' + esc(r.docNo) + ' · ' + esc(r.input.date) + '</p>' +
      '<p><b>Shipper:</b> ' + esc(r.input.shipper.name) + ' (' + esc(r.input.shipper.country) + ')<br>' +
      '<b>Consignee:</b> ' + esc(r.input.consignee.name) + ' (' + esc(r.input.consignee.country) + ')</p>' +
      (r.input.carrier ? `<p><b>Carrier:</b> ${esc(r.input.carrier)}</p>` : '') +
      (r.input.blNo ? `<p><b>B/L:</b> ${esc(r.input.blNo)}</p>` : '') +
      (r.input.portOfLoading || r.input.portOfDischarge ? `<p><b>Routing:</b> ${esc(r.input.portOfLoading)} → ${esc(r.input.portOfDischarge)}</p>` : '') +
      (r.input.incoterms ? `<p><b>Incoterms:</b> ${esc(r.input.incoterms)} · <b>Currency:</b> ${esc(r.input.currency)}</p>` : '') +
      '<table><thead><tr><th>Description</th><th>HS</th><th>Origin</th><th>Qty</th><th>Amount</th><th>Gross kg</th></tr></thead><tbody>' + lines + '</tbody></table>' +
      '<p><b>Total:</b> ' + r.totals.amount.toLocaleString('en-US') + ' ' + esc(r.input.currency) + ' · Gross ' + r.totals.grossWeightKg + ' kg</p>' +
      '<p class="muted">BoxLens — planning draft. Verify against the carrier / customs requirements before use.</p>' +
      '</body></html>');
    w.document.close();
    setTimeout(() => { w.focus(); w.print(); }, 250);
  }
}

// ---- 2. HS code + tariff lookup ----
function wireHs(root: HTMLElement): void {
  const body = $<HTMLElement>('#body-hs')!;
  body.innerHTML =
    '<div class="vgm-calc-grid">' +
    '<div id="ac-slot-hsQ"></div>' +
    '<div><label for="hsMarket">Market</label><select id="hsMarket" class="vgm-input"><option value="us">US (HTSUS)</option><option value="eu">EU (TARIC)</option><option value="cn">China</option><option value="jp">Japan</option><option value="in">India</option></select></div>' +
    '<div><label for="hsVal">Customs value (USD)</label><input id="hsVal" class="vgm-input" type="number" placeholder="10000" /></div>' +
    '</div>' +
    '<div class="vgm-row"><button class="btn btn-primary" id="hsGo" type="button">Search</button></div>' +
    '<div id="hsResult" class="vgm-result" aria-live="polite"></div>';
  injectAc(root, 'ac-slot-hsQ', { id: 'hsQ', label: 'Search (keyword or HS code)', placeholder: 'smartphone · 851713', items: HS_ITEMS });
  const run = (): void => {
    const q = $<HTMLInputElement>('#hsQ')!.value;
    const sr = trade.hsSearch(q);
    const box = $<HTMLElement>('#hsResult')!;
    if (!sr.matches.length) { box.innerHTML = '<div class="vgm-alert vgm-warn">No curated matches for "' + esc(q) + '". Consult the official WTO/HTSUS/TARIC schedule.</div>'; return; }
    const market = $<HTMLSelectElement>('#hsMarket')!.value as 'us' | 'eu' | 'cn' | 'jp' | 'in';
    const cv = numVal('#hsVal');
    let html = '<div class="vgm-table-wrap" style="overflow-x:auto"><table class="vgm-cheat"><thead><tr><th>HS6</th><th>Description</th><th>Unit</th><th>Duty %</th><th>Duty USD</th></tr></thead><tbody>';
    for (const m of sr.matches) {
      const t = trade.tariffFor({ hs6: m.hs6, market, customsValueUsd: cv });
      html += `<tr><td class="mono">${esc(m.hs6)}</td><td>${esc(m.description)}</td><td class="mono">${esc(m.unit)}</td><td class="mono">${t.found ? t.dutyPct : '—'}</td><td class="mono">${t.found ? t.dutyUsd : '—'}</td></tr>`;
    }
    html += '</tbody></table></div>';
    if (sr.entry) html += '<div class="tiny muted" style="margin-top:8px">' + esc(sr.entry.notes ?? 'MFN ad-valorem indicative.') + '</div>';
    box.innerHTML = html;
  };
  $<HTMLButtonElement>('#hsGo')!.addEventListener('click', run);
}

// ---- 3. Incoterms 2020 risk matrix ----
function wireIncoterms(_root: HTMLElement): void {
  const body = $<HTMLElement>('#body-incoterms')!;
  const opts = trade.INCOTERMS_2020.map((t) => `<option value="${t.code}">${t.code} — ${esc(t.name)}</option>`).join('');
  body.innerHTML =
    '<div class="vgm-calc-grid"><div><label for="inQ">Incoterm</label><select id="inQ" class="vgm-input">' + opts + '</select></div></div>' +
    '<div id="inResult" class="vgm-result" aria-live="polite"></div>';
  const draw = (): void => {
    const t = trade.incotermFor($<HTMLSelectElement>('#inQ')!.value);
    const box = $<HTMLElement>('#inResult')!;
    if (!t) { box.innerHTML = '<div class="vgm-alert vgm-warn">Pick an Incoterm.</div>'; return; }
    const html = statusBadge('valid', t.code + ' — ' + t.name, t.mode === 'any' ? 'Any mode' : 'Sea / inland waterway only') +
      '<div class="vgm-kv-grid">' +
      kv('Risk transfers', esc(t.riskTransferPoint)) +
      kv('Cost transfers', esc(t.costTransferPoint)) +
      kv('Export clearance', esc(t.exportClearance)) +
      kv('Import clearance', esc(t.importClearance)) +
      kv('Main carriage', esc(t.mainCarriagePaidBy)) +
      kv('Insurance', esc(t.insurance)) + '</div>' +
      '<div class="tiny muted" style="margin-top:8px">' + esc(t.notes) + '</div>' +
      '<div class="vgm-table-wrap" style="overflow-x:auto;margin-top:10px"><table class="vgm-cheat"><thead><tr><th>Term</th><th>Risk transfers</th><th>Insurance</th><th>Import clearance</th></tr></thead><tbody>' +
      trade.INCOTERMS_2020.map((x) => `<tr${x.code === t.code ? ' style="background:rgba(46,204,113,0.12)"' : ''}><td class="mono"><b>${esc(x.code)}</b></td><td>${esc(x.riskTransferPoint)}</td><td>${esc(x.insurance)}</td><td>${esc(x.importClearance)}</td></tr>`).join('') +
      '</tbody></table></div>';
    box.innerHTML = html;
  };
  $<HTMLSelectElement>('#inQ')!.addEventListener('change', draw);
  draw();
}

// ---- 4. Demurrage & detention ----
function wireDemurrage(_root: HTMLElement): void {
  const body = $<HTMLElement>('#body-demurrage')!;
  const opts = trade.CARRIER_FREE_TIME.map((c) => `<option value="${esc(c.carrier)}">${esc(c.carrier)} (${c.freeDaysDemurrage}/${c.freeDaysDetention} free)</option>`).join('');
  body.innerHTML =
    '<div class="vgm-calc-grid">' +
    '<div><label for="dmC">Carrier</label><select id="dmC" class="vgm-input">' + opts + '</select></div>' +
    '<div><label for="dmSz">Size</label><select id="dmSz" class="vgm-input"><option value="20">20ft</option><option value="40">40ft</option></select></div>' +
    '<div><label for="dmD">Demurrage days (full)</label><input id="dmD" class="vgm-input" type="number" placeholder="6" /></div>' +
    '<div><label for="dmT">Detention days (empty)</label><input id="dmT" class="vgm-input" type="number" placeholder="6" /></div>' +
    '</div>' +
    '<div class="vgm-note indicative"><b>Indicative rates.</b> Free time and per-day charges depend on your carrier contract and change often — these are a curated 2024 public schedule. Confirm the live tariff in your agreement or the carrier’s published schedule before quoting.</div>' +
    '<div class="vgm-row"><button class="btn btn-primary" id="dmGo" type="button">Compute</button></div>' +
    '<div id="dmResult" class="vgm-result" aria-live="polite"></div>';
  $<HTMLButtonElement>('#dmGo')!.addEventListener('click', () => {
    const r = trade.demurrageCalc({ carrier: $<HTMLSelectElement>('#dmC')!.value, size: Number($<HTMLSelectElement>('#dmSz')!.value) as 20 | 40, demurrageDays: numVal('#dmD'), detentionDays: numVal('#dmT') });
    const box = $<HTMLElement>('#dmResult')!;
    box.innerHTML = statusBadge(r.warnings.length ? 'stale' : 'valid', r.rule ? r.rule.carrier : 'Default rule', r.warnings.join('; ') || 'Computed') +
      '<div class="vgm-kv-grid">' +
      kv('Demurrage free', String(r.demurrage.freeDays)) +
      kv('Demurrage chargeable', r.demurrage.chargeableDays + ' d') +
      kv('Demurrage cost', '$' + r.demurrage.costUsd.toLocaleString('en-US')) +
      kv('Detention free', String(r.detention.freeDays)) +
      kv('Detention chargeable', r.detention.chargeableDays + ' d') +
      kv('Detention cost', '$' + r.detention.costUsd.toLocaleString('en-US')) +
      kv('Total', '<b>$' + r.totalUsd.toLocaleString('en-US') + '</b>') + '</div>' +
      '<div class="tiny muted" style="margin-top:8px">Indicative only — curated 2024 public schedule; verify the live carrier tariff before quoting.</div>';
  });
}

// ---- 5. Cargo claims limit ----
function wireClaims(_root: HTMLElement): void {
  const body = $<HTMLElement>('#body-claims')!;
  const opts = trade.CLAIMS_REGIMES.map((r) => `<option value="${r.id}">${esc(r.label)}</option>`).join('');
  body.innerHTML =
    '<div class="vgm-calc-grid">' +
    '<div><label for="clR">Regime</label><select id="clR" class="vgm-input">' + opts + '</select></div>' +
    '<div><label for="clP">Packages</label><input id="clP" class="vgm-input" type="number" placeholder="10" /></div>' +
    '<div><label for="clW">Gross weight (kg)</label><input id="clW" class="vgm-input" type="number" placeholder="10000" /></div>' +
    '<div><label for="clL">Loss claimed (USD, optional)</label><input id="clL" class="vgm-input" type="number" placeholder="5000" /></div>' +
    '</div>' +
    '<div class="vgm-row"><button class="btn btn-primary" id="clGo" type="button">Compute limit</button></div>' +
    '<div id="clResult" class="vgm-result" aria-live="polite"></div>';
  $<HTMLButtonElement>('#clGo')!.addEventListener('click', () => {
    const loss = $<HTMLInputElement>('#clL')!.value;
    const r = trade.claimsLimit({ regime: $<HTMLSelectElement>('#clR')!.value as 'hague-visby' | 'hamburg' | 'rotterdam', packages: numVal('#clP'), grossWeightKg: numVal('#clW'), lossUsd: loss ? numVal('#clL') : undefined });
    const box = $<HTMLElement>('#clResult')!;
    box.innerHTML = statusBadge(r.withinLimit == null ? 'stale' : r.withinLimit ? 'valid' : 'invalid', 'Applicable limit $' + r.applicableLimitUsd.toLocaleString('en-US'), r.withinLimit == null ? 'No loss entered' : r.withinLimit ? 'Within carrier limit' : 'EXCEEDS carrier limit') +
      '<div class="vgm-kv-grid">' +
      kv('Per-package total', '$' + r.perPackageLimitUsd.toLocaleString('en-US')) +
      kv('Per-kg total', '$' + r.perKgLimitUsd.toLocaleString('en-US')) +
      kv('Applicable (lower)', '<b>$' + r.applicableLimitUsd.toLocaleString('en-US') + '</b>') +
      kv('Loss', r.lossUsd != null ? '$' + r.lossUsd.toLocaleString('en-US') : '—') + '</div>' +
      '<div class="tiny muted" style="margin-top:8px">' + esc(r.note) + '</div>';
  });
}

// ---- 6. Carrier tracking aggregator ----
function wireTracking(_root: HTMLElement): void {
  const body = $<HTMLElement>('#body-tracking')!;
  body.innerHTML =
    '<div class="vgm-calc-grid"><div><label for="trQ">Container / B/L number</label><input id="trQ" class="vgm-input mono" placeholder="MSCU6639870" /></div></div>' +
    '<div class="vgm-row"><button class="btn btn-primary" id="trGo" type="button">Build links</button> <span class="tiny muted">opens each carrier’s official tracking page</span></div>' +
    '<div id="trResult" class="vgm-result" aria-live="polite"></div>';
  $<HTMLButtonElement>('#trGo')!.addEventListener('click', () => {
    const q = $<HTMLInputElement>('#trQ')!.value;
    const links = trade.trackingLinks(q);
    const box = $<HTMLElement>('#trResult')!;
    if (!q.trim()) { box.innerHTML = '<div class="vgm-alert vgm-warn">Enter a container or B/L number.</div>'; return; }
    box.innerHTML = '<div class="vgm-table-wrap" style="overflow-x:auto"><table class="vgm-cheat"><thead><tr><th>Carrier</th><th></th></tr></thead><tbody>' +
      links.map((l) => `<tr><td>${esc(l.name)}</td><td><a class="btn sm" href="${escAttr(l.url)}" target="_blank" rel="noopener noreferrer">Open ↗</a></td></tr>`).join('') +
      '</tbody></table></div><div class="tiny muted">No scraping — only official public tracking URLs. Not every carrier tracks every number.</div>';
  });
}

// ---- 7. Bunker + BAF ----
function wireBaf(_root: HTMLElement): void {
  const body = $<HTMLElement>('#body-baf')!;
  body.innerHTML =
    '<div class="vgm-calc-grid">' +
    '<div><label for="bfPrice">Bunker price ($/t VLSFO)</label><input id="bfPrice" class="vgm-input" type="number" placeholder="600" /></div>' +
    '<div><label for="bfCons">Consumption (t/TEU)</label><input id="bfCons" class="vgm-input" type="number" step="0.01" placeholder="0.4" /></div>' +
    '<div><label for="bfTeu">TEU</label><input id="bfTeu" class="vgm-input" type="number" placeholder="100" /></div>' +
    '</div>' +
    '<div class="vgm-row"><button class="btn btn-primary" id="bfGo" type="button">Compute BAF</button></div>' +
    '<div id="bfResult" class="vgm-result" aria-live="polite"></div>';
  $<HTMLButtonElement>('#bfGo')!.addEventListener('click', () => {
    const r = trade.bafCalc({ bunkerPriceUsdPerT: numVal('#bfPrice'), consumptionPerTeu: numVal('#bfCons'), teu: numVal('#bfTeu') });
    const box = $<HTMLElement>('#bfResult')!;
    box.innerHTML = '<div class="vgm-kv-grid">' +
      kv('Fuel cost', '$' + r.fuelCostUsd.toLocaleString('en-US')) +
      kv('BAF / TEU', '$' + r.bafPerTeuUsd) +
      kv('BAF total', '<b>$' + r.bafTotalUsd.toLocaleString('en-US') + '</b>') + '</div>' +
      '<div class="tiny muted">' + esc(r.note) + '</div>';
  });
}

// ---- 8. DG compatibility checker ----
function wireDg(_root: HTMLElement): void {
  const body = $<HTMLElement>('#body-dg')!;
  const opts = trade.DG_CLASSES.map((c) => `<option value="${c.code}">${esc(c.code)} — ${esc(c.label)}</option>`).join('');
  body.innerHTML =
    '<div class="vgm-calc-grid">' +
    '<div><label for="dgA">Cargo A (IMDG class)</label><select id="dgA" class="vgm-input">' + opts + '</select></div>' +
    '<div><label for="dgB">Cargo B (IMDG class)</label><select id="dgB" class="vgm-input">' + opts + '</select></div>' +
    '</div>' +
    '<div class="vgm-row"><button class="btn btn-primary" id="dgGo" type="button">Check segregation</button></div>' +
    '<div id="dgResult" class="vgm-result" aria-live="polite"></div>';
  $<HTMLButtonElement>('#dgGo')!.addEventListener('click', () => {
    const r = trade.dgSegregation($<HTMLSelectElement>('#dgA')!.value as trade.DgClass, $<HTMLSelectElement>('#dgB')!.value as trade.DgClass);
    const box = $<HTMLElement>('#dgResult')!;
    const kind = r.code === 1 ? 'valid' : r.code === 4 ? 'invalid' : 'stale';
    box.innerHTML = statusBadge(kind, 'Segregation ' + r.code, esc(r.label)) +
      '<div class="vgm-kv-grid">' +
      kv('Class A', esc(r.a)) +
      kv('Class B', esc(r.b)) +
      kv('Code', String(r.code)) +
      kv('Stowage', esc(r.label)) + '</div>' +
      '<div class="tiny muted" style="margin-top:8px">' + esc(r.note) + '</div>';
  });
}

// ---- 9. Pallet & packaging wizard ----
function wirePallet(_root: HTMLElement): void {
  const body = $<HTMLElement>('#body-pallet')!;
  const opts = trade.PALLET_SPECS.map((p) => `<option value="${p.code}">${esc(p.name)}</option>`).join('');
  body.innerHTML =
    '<div class="vgm-calc-grid">' +
    '<div><label for="paP">Pallet</label><select id="paP" class="vgm-input">' + opts + '</select></div>' +
    '<div><label for="paL">Carton L (mm)</label><input id="paL" class="vgm-input" type="number" placeholder="600" /></div>' +
    '<div><label for="paW">Carton W (mm)</label><input id="paW" class="vgm-input" type="number" placeholder="400" /></div>' +
    '<div><label for="paH">Carton H (mm)</label><input id="paH" class="vgm-input" type="number" placeholder="400" /></div>' +
    '<div><label for="paCap">Max stack height (mm)</label><input id="paCap" class="vgm-input" type="number" placeholder="1800" /></div>' +
    '</div>' +
    '<div class="vgm-row"><button class="btn btn-primary" id="paGo" type="button">Compute fit</button></div>' +
    '<div id="paResult" class="vgm-result" aria-live="polite"></div>';
  $<HTMLButtonElement>('#paGo')!.addEventListener('click', () => {
    const p = trade.palletSpec($<HTMLSelectElement>('#paP')!.value);
    const box = $<HTMLElement>('#paResult')!;
    if (!p) { box.innerHTML = '<div class="vgm-alert vgm-warn">Pick a pallet.</div>'; return; }
    const f = trade.palletPalletFit(p.code, numVal('#paL'), numVal('#paW'), numVal('#paH'), numVal('#paCap') || undefined);
    if (!f) { box.innerHTML = '<div class="vgm-alert vgm-warn">Enter carton dimensions.</div>'; return; }
    box.innerHTML = statusBadge('valid', p.name, `${f.total} cartons`) +
      '<div class="vgm-kv-grid">' +
      kv('Per layer', String(f.perLayer)) +
      kv('Layers', String(f.layers)) +
      kv('Total cartons', '<b>' + f.total + '</b>') +
      kv('Layout', esc(f.layout)) +
      kv('Height used', f.heightUsedMm + ' mm') + '</div>';
  });
}

// ---- 10. Letter of credit document checker ----
function wireLc(_root: HTMLElement): void {
  const body = $<HTMLElement>('#body-lc')!;
  const docChk = (id: string, label: string) => `<label class="vgm-iicl-row"><span>${esc(label)}</span><input type="checkbox" class="lc-doc" data-id="${id}" ${id === 'commercial-invoice' || id === 'bill-of-lading' ? 'checked' : ''} /></label>`;
  const reqChk = (id: string, label: string) => `<label class="vgm-iicl-row"><span>${esc(label)}</span><input type="checkbox" class="lc-req" data-id="${id}" ${id === 'commercial-invoice' || id === 'bill-of-lading' ? 'checked' : ''} /></label>`;
  body.innerHTML =
    '<div class="vgm-calc-grid">' +
    '<div><label for="lcInv">Invoice amount</label><input id="lcInv" class="vgm-input" type="number" placeholder="9000" /></div>' +
    '<div><label for="lcAmt">L/C amount</label><input id="lcAmt" class="vgm-input" type="number" placeholder="10000" /></div>' +
    '<div><label for="lcIns">Insurance value</label><input id="lcIns" class="vgm-input" type="number" placeholder="11000" /></div>' +
    '<div><label for="lcCif">CIF value</label><input id="lcCif" class="vgm-input" type="number" placeholder="10000" /></div>' +
    '</div>' +
    '<div class="vgm-iicl-zones">' +
    '<div class="vgm-iicl-zone"><div class="tiny muted">Presented documents</div>' + trade.LC_DOCUMENTS.map((d) => docChk(d.id, d.name)).join('') + '</div>' +
    '<div class="vgm-iicl-zone"><div class="tiny muted">L/C required (field 46A)</div>' + trade.LC_DOCUMENTS.map((d) => reqChk(d.id, d.name)).join('') + '</div>' +
    '</div>' +
    '<div class="vgm-row"><button class="btn btn-primary" id="lcGo" type="button">Check presentation</button></div>' +
    '<div id="lcResult" class="vgm-result" aria-live="polite"></div>';
  $<HTMLButtonElement>('#lcGo')!.addEventListener('click', () => {
    const presented = Array.from(document.querySelectorAll<HTMLInputElement>('.lc-doc:checked')).map((c) => c.dataset.id!);
    const required = Array.from(document.querySelectorAll<HTMLInputElement>('.lc-req:checked')).map((c) => c.dataset.id!);
    const r = trade.lcCheck({
      presented, required,
      invoiceAmount: numVal('#lcInv') || undefined,
      lcAmount: numVal('#lcAmt') || undefined,
      insuranceValue: numVal('#lcIns') || undefined,
      cifValue: numVal('#lcCif') || undefined,
    });
    const box = $<HTMLElement>('#lcResult')!;
    box.innerHTML = statusBadge(r.cleanPresentation ? 'valid' : 'invalid', r.cleanPresentation ? 'Clean presentation' : `${r.discrepancies} discrepancy(ies)`, r.cleanPresentation ? 'All UCP 600 checks pass' : 'Address before presentation') +
      '<div class="vgm-kv-grid">' +
      kv('Discrepancies', String(r.discrepancies)) +
      kv('Missing docs', r.missing.length ? esc(r.missing.map((d) => d.name).join('; ')) : 'none') +
      kv('Extra docs', r.extra.length ? esc(r.extra.map((d) => d.name).join('; ')) : 'none') + '</div>' +
      (r.checks.some((c) => !c.ok) ? '<div class="vgm-alert vgm-warn">' + r.checks.filter((c) => !c.ok).map((c) => esc(c.doc.name + ': ' + c.detail)).join('<br>') + '</div>' : '');
  });
}
