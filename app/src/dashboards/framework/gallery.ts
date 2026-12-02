// Dashboard tile gallery — the modern dashboard selector. Replaces the old
// sidebar/dropdown: every dashboard is a large gradient card with icon, title,
// blurb, data-class badge and a "live" status hint. Clicking a tile navigates
// to that dashboard. Built from real DOM nodes (jsdom-testable); the
// tile-data derivation is pure so the gallery sort/filter logic can be unit
// tested without a DOM.
import type { DashboardMeta } from './registry';
import { dataClassMeta } from './dataClass';
import { el } from './components';
import type { ToolDef } from '../tools-catalog';

/** Short, concrete blurbs per dashboard — no generic placeholder copy. */
const DASHBOARD_BLURB: Record<string, string> = {
  executive:
    'Top KPIs, 30-day check trend, pass/warn/fail mix, top failing rules and active ports.',
  compliance:
    'Per-rule pass/warn/fail, ISO 6346 / VGM / BIC coverage, owner-code stats, batch drill-down.',
  weather:
    'Open-Meteo Marine wind/wave/swell per port, holiday calendar, and a documented operational-risk score.',
  chokepoints:
    'NASA EONET storms + USGS quakes on a world map; IMF PortWatch transit KPIs UNAVAILABLE.',
  trade:
    'World Bank trade % of GDP, container-port throughput and LPI per country (annual refresh).',
  cost:
    'Frankfurter ECB reference FX rates, USD freight index estimate and per-TEU cost conversions.',
  vessel:
    'Live AIS positions require an aisstream.io key + cron. Renders UNAVAILABLE without a key.',
  health:
    'Admin view: per-provider budget used, cache hit-rate, breaker state and API error rate.',
  'classic-analytics':
    'The seven legacy views from the classic VGM tool — compliance, coverage, gate & operations, facility map, arrivals, combo and exec — rebuilt on real Open-Meteo / World Bank / NASA EONET / USGS / Nager.Date data. No SAMPLE fixtures.',
};

export interface TileData {
  id: string;
  icon: string;
  title: string;
  blurb: string;
  dataClass: string;
  /** CSS class for the badge dot (dc-live, dc-daily, ...). */
  badgeCls: string;
  /** Short status hint shown as a small pill on the tile. */
  statusHint: string;
}

/** Pure: derive gallery tile data from the catalog (no DOM, unit-testable). */
export function tileData(catalog: ReadonlyArray<DashboardMeta>): TileData[] {
  return catalog.map((d) => {
    const meta = dataClassMeta(d.dataClass);
    const statusHint =
      d.dataClass === 'UNAVAILABLE'
        ? 'Unavailable'
        : d.dataClass === 'LIVE'
          ? 'Live'
          : d.dataClass === 'DAILY'
            ? 'Daily'
            : d.dataClass === 'ANNUAL'
              ? 'Annual'
              : d.dataClass === 'ESTIMATE'
                ? 'Estimate'
                : 'Sample';
    return {
      id: d.id,
      icon: d.icon,
      title: d.title,
      blurb: DASHBOARD_BLURB[d.id] ?? 'Dashboard',
      dataClass: d.dataClass,
      badgeCls: meta.cls,
      statusHint,
    };
  });
}

/** Pure: sort gallery tiles by blurb length desc (a small demo hook for tests). */
export function sortByBlurbLength(tiles: TileData[]): TileData[] {
  return [...tiles].sort((a, b) => b.blurb.length - a.blurb.length);
}

/**
 * Build the gallery DOM: header + responsive tile grid. Each tile is a button
 * that calls onSelect(d.id) on click. Pure data + DOM — no fetch, no router.
 */
export function tileGallery(
  catalog: ReadonlyArray<DashboardMeta>,
  onSelect: (d: DashboardMeta) => void,
): HTMLElement {
  const wrap = el('div', { class: 'dash-gallery' });

  const head = el('div', { class: 'gallery-head glass' });
  head.innerHTML =
    '<h2>BoxLens dashboards</h2>' +
    '<p class="muted small">Eight enterprise views on container compliance, port ' +
    'intelligence and platform health. Every value carries a data-class badge, ' +
    'source and age — and degrades honestly when a free source cannot supply it.</p>';
  wrap.appendChild(head);

  const grid = el('div', { class: 'tile-grid' });
  for (const t of tileData(catalog)) {
    const tile = el('button', {
      class: 'tile',
      'data-dash': t.id,
      'aria-label': `Open ${t.title}`,
    });
    tile.innerHTML =
      `<div class="tile-icon">${t.icon}</div>` +
      `<div class="tile-body">` +
      `<div class="tile-title">${escapeHtml(t.title)}</div>` +
      `<div class="tile-blurb muted small">${escapeHtml(t.blurb)}</div>` +
      `</div>` +
      `<div class="tile-foot">` +
      `<span class="dc-badge ${t.badgeCls}"><span class="dot"></span>${t.dataClass}</span>` +
      `<span class="status-hint">${escapeHtml(t.statusHint)} →</span>` +
      `</div>`;
    tile.addEventListener('click', () => {
      const meta = catalog.find((d) => d.id === t.id);
      if (meta) onSelect(meta);
    });
    grid.appendChild(tile);
  }
  wrap.appendChild(grid);
  return wrap;
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** A top-level section link in the gallery sidebar. */
export interface SectionItem {
  id: string;
  icon: string;
  label: string;
}

/**
 * Build the gallery left sidebar: a "Sections" group (Dashboards / VGM / Tools /
 * Features / API) + a "Trade tools" group (the ten calculators). The active
 * section is filled. onSection/onTool are click callbacks (the shell wires them
 * to its navigate* functions). Pure data + DOM — jsdom-testable.
 */
export function gallerySidebar(
  sections: ReadonlyArray<SectionItem>,
  tools: ReadonlyArray<ToolDef>,
  activeSection: string,
  onSection: (s: SectionItem) => void,
  onTool: (t: ToolDef) => void,
): HTMLElement {
  const side = el('aside', { class: 'glass dash-gallery-side', 'aria-label': 'Sections & tools' });
  side.innerHTML =
    '<div class="dash-gallery-side-head"><h2>Menu</h2><span class="tiny muted">BoxLens</span></div>';

  const sec = el('div', { class: 'dash-side-group', role: 'group', 'aria-label': 'Sections' });
  sec.innerHTML = '<div class="dash-side-group-label"><span>Sections</span></div>';
  for (const s of sections) {
    const isActive = s.id === activeSection;
    const item = el('button', {
      type: 'button',
      class: `dash-side-item${isActive ? ' active' : ''}`,
      'data-section': s.id,
      'aria-label': s.label,
      'aria-current': isActive ? 'true' : 'false',
    });
    item.innerHTML =
      `<span class="dash-side-icon">${s.icon}</span>` +
      `<span class="dash-side-label">${escapeHtml(s.label)}</span>`;
    item.addEventListener('click', () => onSection(s));
    sec.appendChild(item);
  }
  side.appendChild(sec);

  const tg = el('div', { class: 'dash-side-group', role: 'group', 'aria-label': 'Trade tools' });
  tg.innerHTML =
    `<div class="dash-side-group-label"><span>Trade tools</span><span class="tiny muted">${tools.length}</span></div>`;
  tools.forEach((t, i) => {
    const item = el('button', {
      type: 'button',
      class: 'dash-side-item dash-side-tool',
      'data-tool': t.id,
      title: t.title,
      'aria-label': `Open ${t.title}`,
    });
    item.innerHTML =
      `<span class="dash-side-num">${i + 1}</span>` +
      `<span class="dash-side-icon">${t.icon}</span>` +
      `<span class="dash-side-label">${escapeHtml(t.short)}</span>`;
    item.addEventListener('click', () => onTool(t));
    tg.appendChild(item);
  });
  side.appendChild(tg);
  return side;
}

/**
 * Build the Trade Tools grid for the /dashboards landing: a header + a
 * responsive grid of the ten offline calculators. Each tile is a button that
 * calls onSelect(tool) on click (the shell routes to #/tools/<id>). Pure data
 * + DOM — no fetch, no router, jsdom-testable.
 */
export function toolsGallery(
  tools: ReadonlyArray<ToolDef>,
  onSelect: (t: ToolDef) => void,
): HTMLElement {
  const wrap = el('div', { class: 'dash-tools-section' });
  const head = el('div', { class: 'gallery-head glass' });
  head.innerHTML =
    '<h2>Trade tools</h2>' +
    '<p class="muted small">Ten standalone shipping &amp; trade calculators — documents, ' +
    'tariffs, cost, commercial and cargo. All run offline in your browser; click a tile to open it.</p>';
  wrap.appendChild(head);

  const grid = el('div', { class: 'tile-grid dash-tools-grid', role: 'list' });
  tools.forEach((t, i) => {
    const tile = el('button', {
      class: 'tile dash-tool-tile',
      'data-tool': t.id,
      'aria-label': `Open ${t.title}`,
      role: 'listitem',
    });
    tile.innerHTML =
      `<span class="tile-num">${i + 1}</span>` +
      `<span class="tile-stripe"></span>` +
      `<div class="tile-icon">${t.icon}</div>` +
      `<div class="tile-body">` +
      `<div class="tile-title">${escapeHtml(t.title)}</div>` +
      `<div class="tile-blurb muted small">${escapeHtml(t.blurb)}</div>` +
      `</div>` +
      `<div class="tile-foot">` +
      `<span class="dc-badge dc-live"><span class="dot"></span>${escapeHtml(t.badge)}</span>` +
      `<span class="status-hint">Open →</span>` +
      `</div>`;
    tile.addEventListener('click', () => onSelect(t));
    grid.appendChild(tile);
  });
  wrap.appendChild(grid);
  return wrap;
}
