import { describe, expect, it } from 'vitest';

// #137: the rules a larger "Cỡ chữ" (html[data-text-size], Vừa or Lớn) rests
// on, read from the CSS. jsdom has no layout: the measured checks run in
// `LAYOUT_TEXT_SIZE=large npm run layout`. These keep the rules, so CI (no
// GPU) fails when one is dropped.

const FS_MODULE = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ FS_MODULE)) as {
  readFileSync(path: string, encoding: 'utf8'): string;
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
  // chips the player reads before Nhập hàng. No step class may hide one.
  it('never hides a chip: weather and event, Tem, the level', () => {
    const chips = ['.hud-week', '.week-chip', "[data-stat='tickets']", '.hud-level'];
    const offenders = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter((m) => /display:\s*none/.test(m[2]!))
      .flatMap((m) => m[1]!.split(',').map((s) => s.trim()))
      .filter((sel) => /\.hud\.is-(tight|compact|narrow|narrowest)\b/.test(sel) && chips.some((c) => sel.endsWith(c) || sel.includes(`${c})`)));
    expect(offenders).toEqual([]);
  });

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

describe('#137 a "·" never starts a wrapped line', () => {
  it('joins with a no-break space before the dot in Tạm dừng and Cài đặt', () => {
    expect(SRC('src/ui/screens/game.ts')).toContain(".join('\\u00a0· ')");
    const settings = SRC('src/ui/screens/settings.ts');
    for (const label of ['WASD di chuyển', 'Mũi tên di chuyển', 'Kéo chuột trái: xoay', 'Lần dừng gần nhất: Ngày ${last.day}']) expect(settings).toContain(`${label}\\u00a0· `);
  });
});
