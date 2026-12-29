// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { createNewGame } from '../../src/sim/state';
import { HUD_STEP_SETS, STACKED_STEPS, createHud, type Hud } from '../../src/ui/hud/hud';

// #137: the rules a larger "Cỡ chữ" (html[data-text-size], Vừa or Lớn) rests
// on, read from the CSS. jsdom has no layout: the measured checks run in
// `LAYOUT_TEXT_SIZE=large npm run layout`. These keep the rules, so CI (no
// GPU) fails when one is dropped.

const FS_MODULE = 'node:fs';
const { readFileSync, readdirSync } = (await import(/* @vite-ignore */ FS_MODULE)) as {
  readFileSync(path: string, encoding: 'utf8'): string;
  readdirSync(path: string, options: { recursive: true }): string[];
};
const read = (rel: string): string => readFileSync(rel, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const UI_CSS = read('src/ui/styles/ui.css');
const REPORT_CSS = read('src/ui/report/report.css');
const PANELS_CSS = read('src/ui/panels/panels.css');
const SRC = (rel: string): string => readFileSync(rel, 'utf8');

/** The body of each `@media <query> { … }` block whose query is exactly `query`, braces balanced. */
function mediaBlocks(css: string, query: string): string[] {
  const out: string[] = [];
  const head = `@media ${query} {`;
  for (let at = css.indexOf(head); at >= 0; at = css.indexOf(head, at + 1)) {
    let depth = 0;
    let end = at + head.length - 1;
    for (; end < css.length; end++) {
      if (css[end] === '{') depth++;
      else if (css[end] === '}' && --depth === 0) break;
    }
    out.push(css.slice(at + head.length, end));
  }
  return out;
}

/** CSS with every @media block removed: the rules that hold at every width. */
function topLevel(css: string): string {
  let out = css;
  for (let at = out.indexOf('@media'); at >= 0; at = out.indexOf('@media')) {
    let depth = 0;
    let end = out.indexOf('{', at);
    for (; end < out.length; end++) {
      if (out[end] === '{') depth++;
      else if (out[end] === '}' && --depth === 0) break;
    }
    out = out.slice(0, at) + out.slice(end + 1);
  }
  return out;
}

/** Value of `prop` in the last rule of `block` that lists `selector`. */
function valueIn(block: string, selector: string, prop: string): string | undefined {
  let value: string | undefined;
  for (const m of block.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!m[1]!.split(',').map((s) => s.trim()).includes(selector)) continue;
    value = m[2]!.match(new RegExp(`(?:^|;)\\s*${prop}:\\s*([^;]+)`))?.[1]?.trim() ?? value;
  }
  return value;
}

describe('#137 Daily Report tabs at a larger Cỡ chữ on a phone', () => {
  const [block = ''] = mediaBlocks(REPORT_CSS, '(max-width: 480px), (max-height: 500px)');

  it('show their icon only, the word clipped like .sr-only so it stays the name', () => {
    expect(valueIn(block, 'html[data-text-size] .rpt-tab', 'min-width')).toBe('var(--size-target)');
    expect(valueIn(block, 'html[data-text-size] .rpt-tab', 'flex')).toBe('0 0 auto');
    const word = 'html[data-text-size] .rpt-tab-text';
    expect(valueIn(block, word, 'position')).toBe('absolute');
    expect(valueIn(block, word, 'clip')).toBe('rect(0 0 0 0)');
    expect(valueIn(block, word, 'display')).toBeUndefined();
  });

  it('puts each word in .rpt-tab-text', () => {
    const src = SRC('src/ui/report/report.ts');
    expect(src).toContain("h('span', { class: 'rpt-tab-text', text })");
    expect(src.match(/\.\.\.tabLabel\(/g)).toHaveLength(3);
  });
});

describe('#137 week end at a larger Cỡ chữ on a phone', () => {
  it('draws "Về màn hình chính" as its icon only', () => {
    const block = mediaBlocks(REPORT_CSS, '(max-width: 480px)').find((b) => b.includes('data-text-size')) ?? '';
    const menu = "html[data-text-size] .rpt-foot-actions.wk-foot-actions > [data-action='menu']";
    expect(valueIn(block, menu, 'min-width')).toBe('var(--size-target)');
    expect(valueIn(block, `${menu} .rpt-btn-text`, 'display')).toBe('none');
  });

  it('lets "Thưởng +1.500.000đ" wrap', () => {
    expect(valueIn(topLevel(UI_CSS), '.wk-reward', 'flex-wrap')).toBe('wrap');
  });
});

describe('#137 Kho foot at a larger Cỡ chữ', () => {
  const css = topLevel(PANELS_CSS);

  it('keeps the hint three lines tall, so a longer message never moves the foot', () => {
    expect(valueIn(css, '.prep .foot-hint', 'height')).toBe('2lh');
    expect(valueIn(css, 'html[data-text-size] .prep .foot-hint', 'height')).toBe('3lh');
  });

  it('puts each total label over its figure, and the buy button drops the sum', () => {
    const sum = 'html[data-text-size] .prep .panel-foot > .foot-sum';
    expect(valueIn(css, sum, 'flex-direction')).toBe('column');
    expect(valueIn(css, sum, 'flex-wrap')).toBe('nowrap');
    expect(valueIn(css, 'html[data-text-size] .prep .buy-sum', 'display')).toBe('none');
  });
});

describe('#137 Phong cách quán tabs at Vừa and Lớn', () => {
  it('go two by two at any size above Nhỏ', () => {
    expect(valueIn(topLevel(PANELS_CSS), 'html[data-text-size] .styles-panel .seg.seg', 'grid-template-columns')).toBe('repeat(2, minmax(0, 1fr))');
  });
});

describe('#137 HUD steps past is-compact', () => {
  const css = topLevel(UI_CSS);

  // #137 review: at 390 px Lớn the steps hid the event, weather, Tem and level
  // chips the player reads before Nhập hàng. No step may hide one: see
  // "no HUD step hides a chip" below, which mounts the real HUD.
  it('is-narrow packs the clusters tighter', () => {
    expect(valueIn(css, '.hud.is-narrow .hud-cluster', 'gap')).toBe('var(--space-1)');
  });

  it('is-narrowest hides the coin and clips the phase word, which stays its name', () => {
    expect(valueIn(css, ".hud.is-narrowest .hud-val:has(> [data-stat='money']) > .ic", 'display')).toBe('none');
    const word = '.hud.is-narrowest .phase-pill .ph-label';
    expect(valueIn(css, word, 'position')).toBe('absolute');
    expect(valueIn(css, word, 'display')).toBeUndefined();
  });
});

// #184: at Lớn on a 360×640 phone the rail grew past #162's 25 %, the Daily
// Report needed a scroll for Ngày mai (#164). The measured checks: `LAYOUT_TEXT_SIZE=large npm run layout`.
describe('#184 phone upright at Lớn', () => {
  it('keeps the rail label at 12 px from 360 to 389 px only, so "Nhân viên" stays one line', () => {
    const [block = ''] = mediaBlocks(UI_CSS, '(min-width: 360px) and (max-width: 389px) and (min-height: 501px)');
    expect(mediaBlocks(UI_CSS, '(min-width: 360px) and (max-width: 640px) and (min-height: 501px)')).toEqual([]);
    expect(valueIn(block, '.dock-btn', 'font-size')).toBe('12px');
  });

  // The 320 px rule must outrank .hud.is-narrowest .hud-cluster:not(.hud-controls), which set 8 px.
  it('packs Hôm nay, Tiến độ and the speed button at .is-narrowest below 390 px', () => {
    const blocks = mediaBlocks(UI_CSS, '(max-width: 389px) and (min-height: 501px)');
    const last = (sel: string, prop: string): string | undefined => blocks.map((b) => valueIn(b, sel, prop)).filter(Boolean).at(-1);
    expect(last('.hud.is-narrowest .hud-cluster.hud-progress', 'padding-inline')).toBe('var(--space-1)');
    expect(last('.hud.is-narrowest .hud-cluster.hud-today', 'padding-right')).toBe('var(--space-1)');
    expect(last('.hud.is-narrowest .hud-controls .hud-btn.speed-cycle', 'padding')).toBe('0 var(--space-1)');
    expect(valueIn(topLevel(UI_CSS), '.hud.is-narrowest .hud-cluster:not(.hud-controls)', 'padding-inline')).toBe('var(--space-2)');
  });

  it('lets the Menu status label wrap in its column, and packs the row at Vừa and Lớn', () => {
    const css = topLevel(PANELS_CSS);
    expect(valueIn(css, '.menu-row > .item-status', 'max-width')).toBe('100%');
    expect(valueIn(css, '.menu-row > .item-status > .badge', 'white-space')).toBe('normal');
    expect(valueIn(css, 'html[data-text-size] .item.menu-row', 'padding-block')).toBe('2px');
  });

  it('packs the Daily Report on a short phone; the title shrinks at Vừa and Lớn only, and the profit stays at its size of Nhỏ', () => {
    const [block = ''] = mediaBlocks(REPORT_CSS, '(max-width: 640px) and (min-height: 501px) and (max-height: 740px)');
    const rpt = ".rpt-layer[data-screen='report']";
    // #213: the Ngày mai card grew by two lines, so Nhỏ packs its padding as well.
    expect(valueIn(block, `.rpt-layer${rpt}`, 'padding-block')).toBe('var(--space-1)');
    expect(valueIn(block, `${rpt} .rpt-body.is-summary`, 'padding')).toBe('var(--space-1) var(--space-3)');
    expect(valueIn(block, `${rpt} .rpt-foot`, 'padding-block')).toBe('var(--space-2)');
    expect(valueIn(block, `html[data-text-size] ${rpt} .rpt-head h3`, 'font-size')).toBe('var(--font-size-value)');
    expect(valueIn(block, `html[data-text-size] ${rpt} .rpt-fig.is-result .rpt-fig-value`, 'font-size')).toBe('max(var(--font-size-lg), 32px)');
    expect(valueIn(block, `html[data-text-size] ${rpt} .rpt-fig.is-result .rpt-fig-value`, 'line-height')).toBe('1.1');
    // Nhỏ keeps #164's type sizes: a font-size of the block needs html[data-text-size].
    for (const m of block.matchAll(/([^{}]+)\{([^}]*)\}/g)) if (m[2]!.includes('font-size')) expect(m[1]!.trim()).toMatch(/^html\[data-text-size\] /);
  });
});

describe('#137 a "·" never starts a wrapped line', () => {
  it('joins with a no-break space before the dot in Tạm dừng and Cài đặt', () => {
    expect(SRC('src/ui/screens/game.ts')).toContain(".join('\\u00a0· ')");
    // Settings' labels live in the screens catalogue (#134), in both locales.
    const vi = SRC('src/i18n/vi/screens.ts');
    for (const label of ['WASD di chuyển', 'Mũi tên di chuyển', 'Kéo chuột trái: xoay', 'Lần dừng gần nhất: Ngày {day}']) expect(vi).toContain(`${label}\\u00a0· `);
    const en = SRC('src/i18n/en/screens.ts');
    for (const label of ['WASD move', 'Arrows move', 'Left drag: rotate', 'Last stop: Day {day}']) expect(en).toContain(`${label}\\u00a0· `);
  });
});

// #137 review, round 2: the guard above read only CSS outside @media, only the
// step names is-(tight|compact|narrow|narrowest) and only selectors ending in
// a chip class, so a rule inside @media, a new step or `[data-chip=…]` passed.
// This one mounts the HUD, puts every class set fitRow can leave on the bar
// (and every .hud.is-* the CSS names, all at once) and asks the DOM which
// elements each `display: none` rule of every src/ui CSS file then matches.
describe('#137 no HUD step hides a chip', () => {
  /** Event, weather, week line, Tem, level: what the player reads before Nhập hàng. */
  const CHIPS = ['.hud-week', '.week-chip', '[data-chip]', '[data-stat="tickets"]', '.hud-level'];
  /** Words a selector names a chip with, for a selector jsdom cannot read. */
  const CHIP_WORDS = ['hud-week', 'week-chip', 'data-chip', 'tickets', 'hud-level', 'hud-today', 'hud-progress'];
  const CSS_FILES = readdirSync('src/ui', { recursive: true })
    .filter((f) => f.endsWith('.css'))
    .map((f) => `src/ui/${f}`);
  const ALL_CSS = CSS_FILES.map((f) => ({ file: f, css: read(f) }));

  /** Every `selector { body }` that hides, @media blocks included, selector lists split at top-level commas. */
  const HIDING = ALL_CSS.flatMap(({ file, css }) =>
    [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter((m) => /(?:^|;)\s*(display:\s*none|visibility:\s*hidden)/.test(m[2]!))
      .flatMap((m) => splitSelectors(m[1]!).map((selector) => ({ file, selector })))
      .filter((r) => !r.selector.startsWith('@') && !/^(from|to|\d+%)$/.test(r.selector)),
  );

  /** `a, b:is(c, d)` → ['a', 'b:is(c, d)']. */
  function splitSelectors(list: string): string[] {
    const out: string[] = [];
    let depth = 0;
    let cur = '';
    for (const ch of list) {
      if (ch === '(' || ch === '[') depth++;
      else if (ch === ')' || ch === ']') depth--;
      if (ch === ',' && depth === 0) {
        out.push(cur.trim());
        cur = '';
      } else cur += ch;
    }
    out.push(cur.trim());
    return out.filter(Boolean);
  }

  /** Every is-* class the CSS puts on .hud, so a step added to fitRow but missing from HUD_STEP_SETS is still tried. */
  const CSS_STEPS = [...new Set(ALL_CSS.flatMap(({ css }) => [...css.matchAll(/\.hud((?:\.[\w-]+)+)/g)].flatMap((m) => m[1]!.split('.').filter((c) => c.startsWith('is-')))))];
  const SETS: string[][] = [...HUD_STEP_SETS.map((set) => [...set]), [...new Set([...STACKED_STEPS, 'is-stacked', ...CSS_STEPS])]];

  let hud: Hud | null = null;
  afterEach(() => {
    hud?.dispose();
    hud = null;
    document.body.replaceChildren();
    delete document.documentElement.dataset.textSize;
  });

  function mount(): { bar: HTMLElement; chips: HTMLElement[] } {
    const state = createNewGame('Quán Thử', 'normal', 42);
    hud = createHud({ dispatch: () => true, getState: () => state, onPause() {}, onSettings() {}, onResetCamera() {} });
    document.body.append(hud.el, hud.panelEl);
    hud.el.hidden = false;
    hud.update(state);
    const bar = hud.el.querySelector<HTMLElement>('header.hud')!;
    const chips: HTMLElement[] = [];
    for (const sel of CHIPS) {
      const found = [...bar.querySelectorAll<HTMLElement>(sel)];
      // A chip missing from the DOM would let any rule pass.
      expect(found.length, sel).toBeGreaterThan(0);
      chips.push(...found);
    }
    // Shown, as on a day with an event: `:not([hidden])` must still match them.
    for (const chip of chips) for (let el: HTMLElement | null = chip; el && el !== bar; el = el.parentElement) el.hidden = false;
    return { bar, chips };
  }

  /** Selectors that hide a chip (or a box holding one) with `steps` on the bar and not without. */
  function offenders(bar: HTMLElement, chips: HTMLElement[], steps: readonly string[]): string[] {
    const out: string[] = [];
    for (const { file, selector } of HIDING) {
      let before: Set<Element>;
      let after: Element[];
      try {
        bar.className = 'hud';
        before = new Set(document.querySelectorAll(selector));
        bar.className = ['hud', ...steps].join(' ');
        after = [...document.querySelectorAll(selector)];
      } catch {
        // jsdom cannot read it: refuse it when it names a step and a chip.
        if (/is-/.test(selector) && CHIP_WORDS.some((w) => selector.includes(w))) out.push(`${file}: ${selector} (unreadable)`);
        continue;
      }
      if (after.some((el) => !before.has(el) && chips.some((c) => el === c || el.contains(c)))) out.push(`${file}: ${selector} [${steps.join(' ')}]`);
    }
    bar.className = 'hud';
    return out;
  }

  it('reads hiding rules from every CSS file of src/ui, @media included', () => {
    expect(CSS_FILES).toContain('src/ui/styles/ui.css');
    expect(HIDING.length).toBeGreaterThan(20);
    expect(HIDING.some((r) => r.selector.includes('.hud.is-'))).toBe(true);
    expect(CSS_STEPS).toEqual(expect.arrayContaining([...STACKED_STEPS]));
  });

  for (const size of [null, 'medium', 'large'] as const) {
    it(`at Cỡ chữ ${size ?? 'Nhỏ'}: no class set fitRow leaves hides the week line, weather, event, Tem or level`, () => {
      if (size) document.documentElement.dataset.textSize = size;
      const { bar, chips } = mount();
      expect(SETS.flatMap((set) => offenders(bar, chips, set))).toEqual([]);
    });
  }
});

// #233, #236, #237, #243: text cut in a word, past its box or on other text.
// The widths are measured by textFaults in `npm run layout` and
// `LAYOUT_TEXT_SIZE=large npm run layout`; these keep the rules.
describe('#243 text keeps its room in a narrow list, card or sheet', () => {
  /** Body of the `@container <name> (max-width: …em)` block that styles `selector`. */
  const containerBlock = (css: string, name: string, selector: string): string => {
    for (const m of css.matchAll(new RegExp(`@container ${name} \\(max-width: [\\d.]+em\\) \\{`, 'g'))) {
      let depth = 1;
      let end = m.index + m[0].length;
      for (; end < css.length && depth > 0; end++) depth += css[end] === '{' ? 1 : css[end] === '}' ? -1 : 0;
      const block = css.slice(m.index + m[0].length, end - 1);
      if (block.includes(selector)) return block;
    }
    return '';
  };

  it('names the containers the em widths are read from', () => {
    expect(valueIn(topLevel(PANELS_CSS), '.prep', 'container')).toBe('prep / inline-size');
    expect(valueIn(topLevel(PANELS_CSS), '.prep .stack', 'container')).toBe('rows / inline-size');
    expect(valueIn(topLevel(REPORT_CSS), '.rpt-body', 'container')).toBe('rpt-body / inline-size');
    expect(valueIn(topLevel(REPORT_CSS), '.rpt-missions', 'container')).toBe('rpt-missions / inline-size');
  });

  it('gives the profit its own row in a report narrower than its longest sum (#233)', () => {
    const [wide = ''] = mediaBlocks(REPORT_CSS, '(min-width: 641px)');
    expect(valueIn(containerBlock(wide, 'rpt-body', '.rpt-fig.is-result'), '.rpt-fig.is-result', 'grid-column')).toBe('1 / -1');
  });

  it('keeps each phone column at least its longest word wide (#236)', () => {
    const phone = mediaBlocks(REPORT_CSS, '(max-width: 640px)').join('\n');
    expect(valueIn(containerBlock(phone, 'rpt-body', 'minmax(min-content, 5fr)'), '.rpt-figs', 'grid-template-columns')).toBe('minmax(min-content, 5fr) minmax(min-content, 3fr) minmax(min-content, 2.6fr)');
    expect(valueIn(containerBlock(phone, 'rpt-body', "[data-fig='revenue']"), ".rpt-figs > .rpt-fig[data-fig='revenue']", 'grid-column')).toBe('1 / -1');
  });

  it('never makes the profit smaller at a larger "Cỡ chữ" (#248 review)', () => {
    const phone = mediaBlocks(REPORT_CSS, '(max-width: 640px)').join('\n');
    const block = containerBlock(phone, 'rpt-body', "[data-fig='revenue']");
    const size = valueIn(block, '.rpt-figs > .rpt-fig.is-result .rpt-fig-value', 'font-size');
    // The larger step, held to the card's width: not a smaller step (--font-size-lg was 26 px at Lớn, 32 px at Nhỏ).
    expect(size).toMatch(/^min\(var\(--font-size-2xl\), [\d.]+cqi\)$/);
  });

  it('named guests in the report never make the profit smaller at a larger "Cỡ chữ" (#246 review)', () => {
    const rules = [...REPORT_CSS.matchAll(/([^{}]*:has\(> \.rpt-guests\)[^{}]*\.is-result \.rpt-fig-value[^{}]*)\{([^}]*font-size[^}]*)\}/g)];
    for (const [, selector] of rules) expect(selector).toContain('html:not([data-text-size])');
    expect(rules).toHaveLength(1);
  });

  it('gives the cells of a regular two rows and the week figures their own line in a narrow sheet (#248 review)', () => {
    const wide = mediaBlocks(PANELS_CSS, '(min-width: 481px)').join('\n');
    const phone = mediaBlocks(PANELS_CSS, '(max-width: 480px)').join('\n');
    for (const css of [wide, phone]) expect(valueIn(containerBlock(css, 'prep', '.book-cells'), '.book-cells', 'grid-template-columns')).toBe('repeat(2, minmax(0, 1fr))');
    expect(valueIn(containerBlock(PANELS_CSS, 'prep', '.week-goal-num'), '.week-goal-num', 'grid-column')).toBe('1 / -1');
  });

  it('puts the status label under the name in a narrow list (#237)', () => {
    expect(containerBlock(PANELS_CSS, 'rows', '.item.item-row')).toMatch(/'icon text'\s+'\. status'\s+'\. control'\s+'\. more'/);
    expect(valueIn(containerBlock(PANELS_CSS, 'style-list', '.badge:not(.badge-neutral)'), '.style-opt > .badge:not(.badge-neutral)', 'grid-column')).toBe('2 / -1');
  });

  it('never squeezes a fold title, a mission name or a Settings label below a word', () => {
    const css = topLevel(PANELS_CSS);
    expect(valueIn(css, '.fold-title', 'min-width')).toBe('min-content');
    expect(valueIn(css, '.fold-sum', 'min-width')).toBe('min-content');
    expect(valueIn(containerBlock(REPORT_CSS, 'rpt-missions', '.rpt-mission'), '.rpt-mission-reward', 'grid-column')).toBe('2');
    expect(valueIn(mediaBlocks(UI_CSS, '(min-width: 641px)').join('\n'), '.set-row:has(> .seg)', 'flex-wrap')).toBe('wrap');
  });
});
