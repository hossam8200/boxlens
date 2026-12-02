import { describe, it, expect } from 'vitest';
import { tileData, sortByBlurbLength, toolsGallery, gallerySidebar, type SectionItem } from '../gallery';
import { DASHBOARD_CATALOG } from '../registry';
import { TOOLS } from '../../tools-catalog';

describe('toolsGallery', () => {
  it('renders one numbered tile per tool (10), in workflow order', () => {
    const wrap = toolsGallery(TOOLS, () => {});
    const tiles = wrap.querySelectorAll('.dash-tool-tile');
    expect(tiles.length).toBe(10);
    const nums = Array.from(wrap.querySelectorAll<HTMLElement>('.tile-num')).map((n) => n.textContent);
    expect(nums).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
  });

  it('each tile carries the tool id + a click fires onSelect with that tool', () => {
    const picked: string[] = [];
    const wrap = toolsGallery(TOOLS, (t) => picked.push(t.id));
    const dg = wrap.querySelector<HTMLButtonElement>('.dash-tool-tile[data-tool="dg"]')!;
    expect(dg).toBeTruthy();
    dg.click();
    expect(picked).toEqual(['dg']);
  });

  it('every tile has a non-empty title + blurb', () => {
    const wrap = toolsGallery(TOOLS, () => {});
    for (const tile of Array.from(wrap.querySelectorAll<HTMLElement>('.dash-tool-tile'))) {
      expect(tile.querySelector('.tile-title')!.textContent!.length).toBeGreaterThan(0);
      expect(tile.querySelector('.tile-blurb')!.textContent!.length).toBeGreaterThan(0);
    }
  });
});

describe('gallerySidebar', () => {
  const sections: SectionItem[] = [
    { id: 'dashboards', icon: '▦', label: 'Dashboards' },
    { id: 'vgm', icon: '🧮', label: 'VGM & Container' },
    { id: 'tools', icon: '🧰', label: 'Trade Tools' },
  ];

  it('renders the sections group + the trade-tools group with 10 tool items', () => {
    const side = gallerySidebar(sections, TOOLS, 'dashboards', () => {}, () => {});
    expect(side.querySelectorAll('.dash-side-item[data-section]').length).toBe(3);
    expect(side.querySelectorAll('.dash-side-item.dash-side-tool').length).toBe(10);
  });

  it('marks only the active section filled', () => {
    const side = gallerySidebar(sections, TOOLS, 'vgm', () => {}, () => {});
    const active = side.querySelector<HTMLElement>('.dash-side-item.active[data-section]');
    expect(active?.dataset.section).toBe('vgm');
    expect(side.querySelectorAll('.dash-side-item[data-section].active').length).toBe(1);
  });

  it('a section click fires onSection with that section; a tool click fires onTool with that tool', () => {
    const secPicked: string[] = [];
    const toolPicked: string[] = [];
    const side = gallerySidebar(
      sections, TOOLS, 'dashboards',
      (s) => secPicked.push(s.id),
      (t) => toolPicked.push(t.id),
    );
    side.querySelector<HTMLButtonElement>('.dash-side-item[data-section="tools"]')!.click();
    side.querySelector<HTMLButtonElement>('.dash-side-tool[data-tool="lc"]')!.click();
    expect(secPicked).toEqual(['tools']);
    expect(toolPicked).toEqual(['lc']);
  });

  it('tool sidebar items are numbered 1–10', () => {
    const side = gallerySidebar(sections, TOOLS, 'dashboards', () => {}, () => {});
    const nums = Array.from(side.querySelectorAll<HTMLElement>('.dash-side-tool .dash-side-num')).map((n) => n.textContent);
    expect(nums).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
  });
});

describe('tileData', () => {
  it('returns one tile per catalog entry', () => {
    const tiles = tileData(DASHBOARD_CATALOG);
    expect(tiles).toHaveLength(DASHBOARD_CATALOG.length);
  });

  it('preserves id, icon, title and data-class from the catalog', () => {
    const tiles = tileData(DASHBOARD_CATALOG);
    const exec = tiles.find((t) => t.id === 'executive');
    expect(exec).toBeDefined();
    expect(exec!.icon).toBe('📊');
    expect(exec!.title).toBe('Executive Overview');
    expect(exec!.dataClass).toBe('DAILY');
  });

  it('maps each present data-class to a badge CSS class', () => {
    const tiles = tileData(DASHBOARD_CATALOG);
    const byClass = new Map(tiles.map((t) => [t.dataClass, t.badgeCls]));
    expect(byClass.get('DAILY')).toBe('dc-daily');
    expect(byClass.get('LIVE')).toBe('dc-live');
    expect(byClass.get('ANNUAL')).toBe('dc-annual');
    expect(byClass.get('UNAVAILABLE')).toBe('dc-unavailable');
  });

  it('classic-analytics is no longer SAMPLE — it is real DAILY data', () => {
    const tiles = tileData(DASHBOARD_CATALOG);
    const classic = tiles.find((t) => t.id === 'classic-analytics');
    expect(classic).toBeDefined();
    expect(classic!.dataClass).toBe('DAILY');
    expect(classic!.badgeCls).toBe('dc-daily');
    // No dashboard in the catalog is illustrative SAMPLE any more.
    const sampleDashboards = tiles.filter((t) => t.dataClass === 'SAMPLE');
    expect(sampleDashboards).toEqual([]);
  });

  it('statusHint matches the data-class label', () => {
    const tiles = tileData(DASHBOARD_CATALOG);
    const vessel = tiles.find((t) => t.id === 'vessel');
    expect(vessel!.statusHint).toBe('Unavailable');
    const weather = tiles.find((t) => t.id === 'weather');
    expect(weather!.statusHint).toBe('Daily');
    const chokepoints = tiles.find((t) => t.id === 'chokepoints');
    expect(chokepoints!.statusHint).toBe('Live');
  });

  it('every tile has a concrete blurb (no generic placeholder)', () => {
    const tiles = tileData(DASHBOARD_CATALOG);
    for (const t of tiles) {
      expect(t.blurb.length).toBeGreaterThan(20);
      expect(t.blurb.toLowerCase()).not.toContain('lorem');
      expect(t.blurb.toLowerCase()).not.toContain('todo');
    }
  });
});

describe('sortByBlurbLength', () => {
  it('sorts tiles by blurb length descending', () => {
    const tiles = tileData(DASHBOARD_CATALOG);
    const sorted = sortByBlurbLength(tiles);
    for (let i = 1; i < sorted.length; i++) {
      expect(sorted[i - 1]!.blurb.length).toBeGreaterThanOrEqual(sorted[i]!.blurb.length);
    }
  });

  it('does not mutate the input', () => {
    const tiles = tileData(DASHBOARD_CATALOG);
    const snapshot = tiles.map((t) => t.id);
    sortByBlurbLength(tiles);
    expect(tiles.map((t) => t.id)).toEqual(snapshot);
  });
});
