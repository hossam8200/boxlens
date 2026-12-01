import { describe, it, expect, beforeEach } from 'vitest';
import { renderVgm } from '../vgm';
import { renderTools } from '../tools';

describe('renderTools — the ten B-tool cards (jsdom)', () => {
  let root: HTMLElement;
  beforeEach(() => {
    root = document.createElement('div');
    document.body.innerHTML = '';
    document.body.appendChild(root);
    renderTools(root);
  });

  it('renders the header + all 10 tool cards', () => {
    expect(root.querySelector('h1')!.textContent).toContain('Trade Tools');
    const ids = ['docs', 'hs', 'incoterms', 'demurrage', 'claims', 'tracking', 'baf', 'dg', 'pallet', 'lc'];
    for (const id of ids) {
      expect(root.querySelector(`#tool-${id}`), `card #tool-${id}`).toBeTruthy();
    }
    // filter chips jump to each card
    expect(root.querySelectorAll('.tools-filter .chip').length).toBe(10);
  });

  it('Documents card has the line-item builder seeded with one sample line', () => {
    expect(root.querySelector('#docGo')).toBeTruthy();
    expect(root.querySelectorAll('#docLines .vgm-line-row').length).toBe(1);
  });

  it('Incoterms card shows the 11 Incoterms 2020 options', () => {
    const sel = root.querySelector<HTMLSelectElement>('#inQ')!;
    expect(sel.options.length).toBe(11);
  });

  it('DG checker has the 15 IMDG classes on both selects', () => {
    expect(root.querySelector<HTMLSelectElement>('#dgA')!.options.length).toBe(15);
    expect(root.querySelector<HTMLSelectElement>('#dgB')!.options.length).toBe(15);
  });

  it('computing a DG segregation does not throw', () => {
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

  it('carrier tracking builds 12 deeplinks', () => {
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
