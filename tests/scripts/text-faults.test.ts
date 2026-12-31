// @vitest-environment jsdom
// #243: the probe `npm run layout` runs on every screen for text that is cut in
// a word, leaves its box or lies on other text. jsdom has no layout, so each
// element says where it is: data-box="left,top,width,height", and its text is
// drawn from there, 10 × 20 px a character, a new line every data-cols characters.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { linuxWidths, textFaults } from '../../scripts/lib/text-faults.mjs';

const FS_MODULE = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ FS_MODULE)) as { readFileSync(path: string, enc: 'utf8'): string };
const SCRIPT = readFileSync('scripts/check-layout.mjs', 'utf8');

const CH = 10;
const LINE = 20;
const rect = (left: number, top: number, width: number, height: number): DOMRect =>
  ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top }) as DOMRect;
const boxOf = (el: Element): number[] => (el.closest('[data-box]')?.getAttribute('data-box') ?? '0,0,1000,1000').split(',').map(Number);

function rangeRects(this: Range): DOMRect[] {
  const el = this.startContainer.parentElement!;
  const [left = 0, top = 0] = boxOf(el);
  const cols = Number(el.closest('[data-cols]')?.getAttribute('data-cols') ?? 1e6);
  const lines = new Map<number, [number, number]>();
  for (let i = this.startOffset; i < this.endOffset; i++) {
    const row = Math.floor(i / cols);
    const [from] = lines.get(row) ?? [i % cols];
    lines.set(row, [from, (i % cols) + 1]);
  }
  return [...lines].map(([row, [from, to]]) => rect(left + from * CH, top + row * LINE, (to - from) * CH, LINE));
}

beforeEach(() => {
  // jsdom has neither of the two.
  (Range.prototype as { getClientRects: unknown }).getClientRects = rangeRects;
  (Element.prototype as { checkVisibility: unknown }).checkVisibility = function (this: Element) {
    return !this.closest('[hidden]');
  };
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const [l = 0, t = 0, w = 0, h = 0] = boxOf(this);
    return rect(l, t, w, h);
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

function faults(html: string): string[] {
  document.body.innerHTML = `<main data-box="0,0,1000,1000">${html}</main>`;
  return textFaults({ root: 'main', eps: 1 }).out;
}

describe('cut', () => {
  it('finds a word on two lines (#237)', () => {
    expect(faults('<p class="item-meta" data-box="0,0,200,40" data-cols="20">Lương 120.000đ/ngàyy</p>')).toEqual([]);
    expect(faults('<p class="item-meta" data-box="0,0,180,40" data-cols="18">Lương 120.000đ/ngày</p>')).toEqual(['cut: "ngày" on 2 lines in .item-meta (180 px)']);
  });

  it('counts a sum and its "₫" joined by a no-break space as one word', () => {
    expect(faults('<p data-box="0,0,80,40" data-cols="8">440,000\u00a0₫</p>')).toEqual(['cut: "440,000\u00a0₫" on 2 lines in p (80 px)']);
    expect(faults('<p data-box="0,0,80,40" data-cols="8">440,000 ₫</p>')).toEqual([]);
  });

  it.each(['served/came', 'walk-outs!', '07:00–9:00'])('lets "%s" break after its mark', (text) => {
    const at = text.search(/[/–-]/) + 1;
    expect(faults(`<p data-box="0,0,200,40" data-cols="${at}">${text}</p>`)).toEqual([]);
    expect(faults(`<p data-box="0,0,200,40" data-cols="${at - 2}">${text}</p>`)).not.toEqual([]);
  });

  it('leaves out hidden text and .sr-only', () => {
    expect(faults('<b data-box="0,0,500,20">ok</b><p hidden data-cols="2">Tường</p><p class="sr-only" data-cols="1">Tường</p>')).toEqual([]);
  });
});

describe('outside', () => {
  const cell = (style: string, width: number): string => `<div class="rpt-fig" style="${style}" data-box="0,0,${width},40"><span>+1.596.250đ</span></div>`;

  it('finds a sum past the box drawn around it (#233)', () => {
    const out = 'outside: "+1.596.250đ" 20.0 px past .rpt-fig';
    expect(faults(cell('display: grid; background-color: rgb(1, 2, 3)', 90))).toEqual([out]);
    expect(faults(cell('display: grid; border-right: 2px solid', 90))).toEqual([out]);
    expect(faults(cell('display: grid; overflow-x: hidden', 90))).toEqual([out]);
    expect(faults(cell('display: grid; background-color: rgb(1, 2, 3)', 110))).toEqual([]);
  });

  it('finds a sum past the left edge too', () => {
    const sum = '<div class="rpt-fig" style="display: grid; background-color: rgb(1, 2, 3)" data-box="20,0,200,40"><span data-box="8,0,100,20">+1.596.250đ</span></div>';
    expect(faults(sum)).toEqual(['outside: "+1.596.250đ" 12.0 px past .rpt-fig']);
  });

  it('leaves out a line cut with an ellipsis and a box 1 px wide', () => {
    expect(faults(cell('display: grid; overflow-x: hidden; text-overflow: ellipsis', 90))).toEqual([]);
    expect(faults(cell('display: grid; overflow-x: hidden', 1))).toEqual([]);
  });
});

describe('overlap', () => {
  const label = '<span class="a" data-box="0,0,80,20">Customers</span>';

  it('finds a text on an icon and on another text (#236)', () => {
    expect(faults(`${label}<svg class="ic" data-icon="i-star" data-box="82,2,16,16"></svg>`)).toEqual(['overlap: "Customers" and the icon i-star 8.0 px']);
    expect(faults(`${label}<span data-box="85,5,50,20">Stars</span>`)).toEqual(['overlap: "Customers" and "Stars" 5.0 px']);
    expect(faults(`${label}<span data-box="90,0,50,20">Stars</span>`)).toEqual([]);
  });

  it('leaves out lines that only touch, text drawn over on purpose and text of another scroll box', () => {
    expect(faults(`${label}<span data-box="0,16,50,20">Stars</span>`)).toEqual([]);
    expect(faults(`${label}<span style="position: absolute" data-box="0,0,50,20">Stars</span>`)).toEqual([]);
    expect(faults(`${label}<div style="overflow-y: auto"><span data-box="0,0,50,20">Stars</span></div>`)).toEqual([]);
  });

  it('counts only the lines a clamped box shows', () => {
    const clamped = (h: number): string => `<p style="overflow-y: hidden" data-box="0,0,100,${h}"><span data-box="0,0,100,60" data-cols="4">one two six</span></p><b data-box="0,40,50,20">Below</b>`;
    expect(faults(clamped(40))).toEqual([]);
    expect(faults(clamped(60))).toEqual(['overlap: "one two six" and "Below" 30.0 px']);
  });
});

describe('a probe that measures nothing', () => {
  it('is a fault', () => {
    document.body.innerHTML = '<main></main>';
    expect(textFaults({ root: 'main', eps: 1 })).toEqual({ out: ['no word measured under main'], count: 0 });
    expect(textFaults({ root: '.gone', eps: 1 })).toEqual({ out: ['.gone not found'], count: 0 });
  });
});

describe('check-layout', () => {
  const body = (name: string): string => {
    const at = SCRIPT.indexOf(`async function ${name}(`);
    return SCRIPT.slice(at, SCRIPT.indexOf('\n}\n', at));
  };

  it('fails every screen of checkScreen on a text fault, with no list of known ones', () => {
    expect(body('checkScreen')).toContain('page.evaluate(textFaults, { root: opts.text ?? opts.frame, eps: TEXT_EPS })');
    expect(body('checkScreen')).toMatch(/const fails = [^;]*\.\.\.text\.out\]/);
  });

  it('runs the probe in the landscape checks, which measure their screens themselves, and keeps its faults', () => {
    expect(body('checkLandscapePanels')).toMatch(/fails\.push\(\.\.\.\(await page\.evaluate\(textFaults, \{ root: PANEL_FRAME\.text, eps: TEXT_EPS \}\)\)\.out\)/);
    expect(body('checkLandscapeReport')).toMatch(/const text = await page\.evaluate\(textFaults, [^;]*eps: TEXT_EPS \}\);\s*const fails = [^;]*\.\.\.text\.out\]/);
  });

  it('measures the head of a panel too, to one pixel', () => {
    expect(SCRIPT).toMatch(/const PANEL_FRAME = \{[^}]*text: '#ui > \.panel:not\(\[hidden\]\)' \}/);
    expect(SCRIPT).toMatch(/^const TEXT_EPS = 1;$/m);
  });
});

// LAYOUT_FONTS=linux: CI draws each glyph a whole number of px wide, a Mac does not.
describe('linuxWidths', () => {
  const WIDTH: Record<string, number> = { a: 6.4, b: 6.6, A: 7.75 };
  const page = window as unknown as Record<string, unknown>;
  const spacing = (id: string) => document.getElementById(id)!.style.letterSpacing;
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ font: '', measureText: (c: string) => ({ width: WIDTH[c] ?? 5 }) } as never);
  });
  afterEach(() => {
    delete page.__linuxWidths;
    delete page.__shiftObserver;
  });

  it('gives each text the sum of its rounded glyphs, on top of its own letter-spacing', () => {
    document.body.innerHTML = '<p id="down">aa</p><p id="up">ab b</p><p id="caps" style="text-transform:uppercase">a</p>';
    linuxWidths();
    // 6.4 → 6; 6.4, 6.6, a space of 5 and 6.6 → 6 + 7 + 5 + 7; "A" 7.75 → 8.
    expect([spacing('down'), spacing('up'), spacing('caps')]).toEqual(['-0.4px', '0.1px', '0.25px']);
  });

  it('rounds to CSS px on a 2x phone page too, as CI does', () => {
    vi.stubGlobal('devicePixelRatio', 2);
    document.body.innerHTML = '<p id="t">aa</p>';
    linuxWidths();
    vi.unstubAllGlobals();
    expect(spacing('t')).toBe('-0.4px');
  });

  it('starts from the text of the page each time', () => {
    document.body.innerHTML = '<p id="t">aa</p>';
    linuxWidths();
    linuxWidths();
    expect(spacing('t')).toBe('-0.4px');
    document.getElementById('t')!.textContent = 'bb';
    linuxWidths();
    expect(spacing('t')).toBe('0.4px');
  });

  it('changes nothing while layout shifts are recorded', () => {
    document.body.innerHTML = '<p id="t">aa</p>';
    page.__shiftObserver = {};
    linuxWidths();
    expect(spacing('t')).toBe('');
  });

  it('is on again once the Kho panel is scored: the panels after it are measured too', () => {
    const kho = SCRIPT.slice(SCRIPT.indexOf('async function checkKhoShift('), SCRIPT.indexOf("screen: 'Kho: đổi số gói'"));
    expect(kho.indexOf('window.__shiftObserver.disconnect();')).toBeGreaterThan(kho.lastIndexOf('takeShifts(page)'));
    expect(kho).toContain('delete window.__shiftObserver;');
  });

  it('is on by default on a Mac and runs before each measurement', () => {
    expect(SCRIPT).toMatch(/process\.env\.LAYOUT_FONTS \?\? \(process\.platform === 'darwin' && !LETTER_SPACING \? 'linux' : 'native'\)/);
    expect(SCRIPT).toMatch(/async function settle\(page\) \{\n  if \(FONTS === 'linux'\) await page\.evaluate\(linuxWidths\);/);
  });
});
