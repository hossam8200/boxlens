import { describe, it, expect, beforeEach } from 'vitest';
import { renderVgm } from '../vgm';
import { renderTools } from '../tools';

describe('renderTools — tile-button nav + autocomplete (jsdom)', () => {
  let root: HTMLElement;
  beforeEach(() => {
    root = document.createElement('div');
    document.body.innerHTML = '';
    document.body.appendChild(root);
    renderTools(root);
  });

  it('renders compact header + sidebar with 3 groups + 10 numbered items + 10 cards', () => {
    expect(root.querySelector('h1')!.textContent).toContain('Trade Tools');
    expect(root.querySelectorAll('.tools-side-group').length).toBe(3);
    expect(root.querySelectorAll('.tools-side-item').length).toBe(10);
    expect(root.querySelectorAll('.tools-side-num').length).toBe(10);
    const ids = ['docs', 'hs', 'incoterms', 'demurrage', 'claims', 'tracking', 'baf', 'dg', 'pallet', 'lc'];
    for (const id of ids) {
      expect(root.querySelector(`#tool-${id}`), `card #tool-${id}`).toBeTruthy();
    }
    // sidebar items are numbered 1–10 in workflow order
    const nums = Array.from(root.querySelectorAll<HTMLElement>('.tools-side-num')).map((n) => n.textContent);
    expect(nums).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
    // the first item is the Documents tool in the docs-tariffs group
    expect(root.querySelector<HTMLElement>('.tools-side-item')!.dataset.cat).toBe('docs-tariffs');
  });

  it('defaults to the first tool (docs shown, others hidden) + marks its sidebar item active + shows the name', () => {
    expect(root.querySelector('#tool-docs')!.hasAttribute('hidden')).toBe(false);
    expect(root.querySelector('#tool-hs')!.hasAttribute('hidden')).toBe(true);
    expect(root.querySelector<HTMLElement>('.tools-side-item.active')!.dataset.tool).toBe('docs');
    expect(root.querySelector('#toolsActiveName')!.textContent).toContain('Documents');
  });

  it('honours a deep-linked initial tool id (renderTools(root, "dg") opens DG)', () => {
    const r = document.createElement('div');
    document.body.appendChild(r);
    renderTools(r, 'dg');
    expect(r.querySelector('#tool-dg')!.hasAttribute('hidden')).toBe(false);
    expect(r.querySelector('#tool-docs')!.hasAttribute('hidden')).toBe(true);
    expect(r.querySelector<HTMLElement>('.tools-side-item.active')!.dataset.tool).toBe('dg');
    expect(r.querySelector('#toolsActiveName')!.textContent).toContain('Compatibility');
  });

  it('ignores an unknown deep-link id and falls back to the first tool', () => {
    const r = document.createElement('div');
    document.body.appendChild(r);
    renderTools(r, 'no-such-tool');
    expect(r.querySelector('#tool-docs')!.hasAttribute('hidden')).toBe(false);
    expect(r.querySelector<HTMLElement>('.tools-side-item.active')!.dataset.tool).toBe('docs');
  });

  it('clicking a sidebar item shows that tool card, hides the others + syncs the active item', () => {
    root.querySelector<HTMLButtonElement>('.tools-side-item[data-tool="dg"]')!.click();
    expect(root.querySelector('#tool-dg')!.hasAttribute('hidden')).toBe(false);
    expect(root.querySelector('#tool-docs')!.hasAttribute('hidden')).toBe(true);
    expect(root.querySelector<HTMLElement>('.tools-side-item.active')!.dataset.tool).toBe('dg');
  });

  it('sidebar items carry short self-describing labels (not number-only)', () => {
    const labels = Array.from(root.querySelectorAll<HTMLElement>('.tools-side-label')).map((n) => n.textContent);
    expect(labels.length).toBe(10);
    expect(labels[0]).toBe('Docs');
    expect(labels).toContain('L/C');
  });

  it('Documents card has autocomplete fields for shipper / country / port / currency / incoterms / carrier', () => {
    for (const id of ['docShip', 'docShipC', 'docCons', 'docConsC', 'docCarrier', 'docPol', 'docPod', 'docInc', 'docCur']) {
      const inp = root.querySelector(`#${id}`);
      expect(inp, `#${id}`).toBeTruthy();
      expect(inp!.classList.contains('vgm-ac-input')).toBe(true);
    }
  });

  it('autocomplete filters countries as the user types (Germany)', () => {
    const inp = root.querySelector<HTMLInputElement>('#docShipC')!;
    inp.value = 'Ger';
    inp.dispatchEvent(new Event('input'));
    const list = inp.closest('.vgm-ac')!.querySelector('.vgm-ac-list')!;
    expect(list.textContent).toContain('Germany');
  });

  it('autocomplete filters ports by UN/LOCODE (Rotterdam)', () => {
    const inp = root.querySelector<HTMLInputElement>('#docPol')!;
    inp.value = 'RTM';
    inp.dispatchEvent(new Event('input'));
    const list = inp.closest('.vgm-ac')!.querySelector('.vgm-ac-list')!;
    expect(list.textContent).toContain('Rotterdam');
  });

  it('selecting an autocomplete item writes the value into the input', () => {
    const inp = root.querySelector<HTMLInputElement>('#docCur')!;
    inp.value = 'US';
    inp.dispatchEvent(new Event('input'));
    const item = inp.closest('.vgm-ac')!.querySelector<HTMLElement>('.vgm-ac-item')!;
    item.click();
    expect(inp.value).toBe('USD');
  });

  it('Documents card has the line-item builder seeded with one sample line', () => {
    expect(root.querySelector('#docGo')).toBeTruthy();
    expect(root.querySelectorAll('#docLines .vgm-line-row').length).toBe(1);
  });

  it('Incoterms card shows the 11 Incoterms 2020 options', () => {
    expect(root.querySelector<HTMLSelectElement>('#inQ')!.options.length).toBe(11);
  });

  it('DG checker has the 15 IMDG classes on both selects', () => {
    expect(root.querySelector<HTMLSelectElement>('#dgA')!.options.length).toBe(15);
    expect(root.querySelector<HTMLSelectElement>('#dgB')!.options.length).toBe(15);
  });

  it('opening the DG sidebar item + computing a segregation does not throw', () => {
    root.querySelector<HTMLButtonElement>('.tools-side-item[data-tool="dg"]')!.click();
    const selA = root.querySelector<HTMLSelectElement>('#dgA')!;
    const selB = root.querySelector<HTMLSelectElement>('#dgB')!;
    selA.value = '3'; selB.value = '5.1';
    root.querySelector<HTMLButtonElement>('#dgGo')!.click();
    expect(root.querySelector('#dgResult')!.textContent).toContain('Segregation');
  });

  it('computing BAF does not throw', () => {
    const setVal = (id: string, v: string): void => { (root.querySelector(`#${id}`) as HTMLInputElement)!.value = v; };
    setVal('bfPrice', '600'); setVal('bfCons', '0.4'); setVal('bfTeu', '100');
    root.querySelector<HTMLButtonElement>('#bfGo')!.click();
    expect(root.querySelector('#bfResult')!.textContent).toContain('BAF');
  });

  it('carrier tracking builds ≥10 deeplinks', () => {
    (root.querySelector('#trQ') as HTMLInputElement)!.value = 'MSCU6639870';
    root.querySelector<HTMLButtonElement>('#trGo')!.click();
    const links = root.querySelectorAll('#trResult a');
    expect(links.length).toBeGreaterThanOrEqual(10);
    expect((links[0] as HTMLAnchorElement).href).toContain('MSCU6639870');
  });
});

describe('renderVgm — v2.8 A-extensions (jsdom)', () => {
  let root: HTMLElement;
  beforeEach(() => {
    root = document.createElement('div');
    document.body.innerHTML = '';
    document.body.appendChild(root);
    renderVgm(root);
  });

  it('Container tab carries the seal / ACEP / reefer / floor-load / pallet / volume / IICL cards', () => {
    const panel = root.querySelector('#panel-container')!;
    for (const id of ['sealGo', 'acepGo', 'reefGo', 'flGo', 'ppGo', 'uvGo', 'iiclGo']) {
      expect(panel.querySelector(`#${id}`), `#${id}`).toBeTruthy();
    }
  });

  it('VGM tab carries VERMAS / method-compare / tank / B-L / cut-off cards', () => {
    const panel = root.querySelector('#panel-vgm')!;
    for (const id of ['vmGo', 'mcGo', 'tkGo', 'blGo', 'coGo']) {
      expect(panel.querySelector(`#${id}`), `#${id}`).toBeTruthy();
    }
  });

  it('Route tab carries ECA / piracy / bunker / canal / laytime / CII / EU-ETS / AIS cards', () => {
    const panel = root.querySelector('#panel-route')!;
    for (const id of ['ecaGo', 'pirGo', 'bkGo', 'cfGo', 'ltGo', 'ciGo', 'euGo', 'aiGo']) {
      expect(panel.querySelector(`#${id}`), `#${id}`).toBeTruthy();
    }
  });

  it('computing a seal validation does not throw', () => {
    (root.querySelector('#sealNo') as HTMLInputElement)!.value = 'H12345678';
    root.querySelector<HTMLButtonElement>('#sealGo')!.click();
    expect(root.querySelector('#sealResult')!.textContent).toContain('Valid');
  });

  it('computing a tank Method 2 VGM does not throw', () => {
    const setVal = (id: string, v: string): void => { (root.querySelector(`#${id}`) as HTMLInputElement)!.value = v; };
    setVal('tkTare', '3650'); setVal('tkVol', '24000'); setVal('tkDens', '0.84'); setVal('tkTemp', '25'); setVal('tkMg', '30480');
    root.querySelector<HTMLButtonElement>('#tkGo')!.click();
    expect(root.querySelector('#tkResult')!.textContent).toContain('VGM');
  });
});
