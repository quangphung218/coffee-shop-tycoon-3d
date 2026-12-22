import { describe, expect, it } from 'vitest';

// Phone landscape and narrow-band layout (#107 #109 #114), read from the CSS.
// jsdom has no layout: the measured checks (dock one row, scene band ≥ 150 px,
// report body ≥ half the height, slot labels with room) run in
// scripts/check-layout.mjs (parts "landscape" and "styles"). These keep the
// rules those numbers rest on, so CI (no GPU) fails when one is dropped.

// Vitest stubs .css imports to '', so read the files through a dynamically named node:fs import.
const FS_MODULE = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ FS_MODULE)) as {
  readFileSync(path: string, encoding: 'utf8'): string;
};
const read = (rel: string): string => readFileSync(rel, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const UI_CSS = read('src/ui/styles/ui.css');
const REPORT_CSS = read('src/ui/report/report.css');
const PANELS_CSS = read('src/ui/panels/panels.css');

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

/** `selector { body }` rules of a block, the selector list split on commas. */
function rules(block: string): { selectors: string[]; body: string }[] {
  return [...block.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selectors: m[1]!.split(',').map((s) => s.trim()), body: m[2]!.trim() }));
}

function decl(body: string, prop: string): string | undefined {
  return body.match(new RegExp(`(?:^|;)\\s*${prop}:\\s*([^;]+)`))?.[1]?.trim();
}

/** Value of `prop` in the last rule of `block` that lists `selector`. */
function valueIn(block: string, selector: string, prop: string): string | undefined {
  let value: string | undefined;
  for (const r of rules(block)) if (r.selectors.includes(selector)) value = decl(r.body, prop) ?? value;
  return value;
}

const SHORT_PHONE = '(max-width: 640px) and (max-height: 500px)';

describe('#107 dock in phone landscape at 640 px or less', () => {
  const [block = ''] = mediaBlocks(UI_CSS, SHORT_PHONE);

  it('has one block, after the 640 px block whose 4-column grid it undoes', () => {
    expect(mediaBlocks(UI_CSS, SHORT_PHONE)).toHaveLength(1);
    expect(UI_CSS.indexOf(`@media ${SHORT_PHONE}`)).toBeGreaterThan(UI_CSS.lastIndexOf('@media (max-width: 640px) {'));
  });

  it('lays the dock out as one row of 44 px buttons', () => {
    expect(valueIn(block, '.dock', 'display')).toBe('flex');
    expect(valueIn(block, '.dock-btn', 'min-width')).toBe('var(--size-target)');
    expect(valueIn(block, '.dock-btn', 'min-height')).toBe('var(--size-target)');
  });

  it('keeps each label as the accessible name: clipped, never display: none', () => {
    const label = '.dock-btn > .ic + span';
    expect(valueIn(block, label, 'display')).toBeUndefined();
    expect(valueIn(block, label, 'clip-path')).toBe('inset(50%)');
    expect(valueIn(block, label, 'position')).toBe('absolute');
  });

  it('gives panels and toasts a one-row --dock-space', () => {
    const space = valueIn(block, '#ui', '--dock-space') ?? '';
    expect(space).toContain('var(--size-target)');
    expect(space).not.toMatch(/2 \* var\(--size-control-lg\)/);
  });

  it('puts Điều khiển in one row from 481 px, so it does not set the HUD height', () => {
    const [wide = ''] = mediaBlocks(UI_CSS, '(min-width: 481px) and (max-width: 640px) and (max-height: 500px)');
    expect(valueIn(wide, '.hud-controls', 'grid-template-areas')).toBe("'main skip pause menu'");
    expect(valueIn(wide, '.hud-controls', 'align-self')).toBe('start');
    // Narrower, Hôm nay and Tiến độ need the room: the two-row Điều khiển stays.
    expect(valueIn(block, '.hud-controls', 'grid-template-areas')).toBeUndefined();
  });
});

describe('#109 Daily Report and Tổng kết tuần under 500 px of height', () => {
  it('leaves short portrait phones (≤ 480 px wide) alone: the one-row tabs and foot would not fit there', () => {
    expect(mediaBlocks(REPORT_CSS, '(max-height: 500px)')).toHaveLength(0);
  });

  const blocks = mediaBlocks(REPORT_CSS, '(min-width: 481px) and (max-height: 500px)');
  const block = blocks[0] ?? '';

  it('has one block, after the 640 and 480 px blocks so it wins there', () => {
    expect(blocks).toHaveLength(1);
    const at = REPORT_CSS.indexOf('@media (min-width: 481px) and (max-height: 500px)');
    expect(at).toBeGreaterThan(REPORT_CSS.lastIndexOf('@media (max-width: 640px)'));
    expect(at).toBeGreaterThan(REPORT_CSS.lastIndexOf('@media (max-width: 480px)'));
  });

  it('puts the head on one line: no icon, no sub-line, tabs beside the title', () => {
    expect(valueIn(block, '.rpt-head', 'flex-wrap')).toBe('nowrap');
    expect(valueIn(block, '.rpt-head-icon', 'display')).toBe('none');
    expect(valueIn(block, '.rpt-sub', 'display')).toBe('none');
    expect(valueIn(block, '.rpt-tabs', 'width')).toBe('auto');
    expect(valueIn(block, '.rpt-tabs', 'flex-wrap')).toBe('nowrap');
  });

  it('puts the foot buttons in one row, the week end too, each at least 44 px', () => {
    for (const sel of ['.rpt-foot-actions', '.rpt-foot-actions.wk-foot-actions']) {
      expect(valueIn(block, sel, 'flex-direction'), sel).toBe('row');
      expect(valueIn(block, sel, 'flex-wrap'), sel).toBe('nowrap');
    }
    expect(valueIn(block, '.rpt-foot-actions.wk-foot-actions > .btn-primary', 'flex')).toBe('none');
    // "Về màn hình chính" (UX-511) is its icon only here, so the week-end row fits 568 px.
    expect(valueIn(block, ".rpt-foot-actions.wk-foot-actions > [data-action='menu'] .rpt-btn-text", 'display')).toBe('none');
    expect(valueIn(block, ".rpt-foot-actions.wk-foot-actions > [data-action='menu']", 'min-width')).toBe('var(--size-target)');
    for (const sel of ['.rpt-foot .btn', '.rpt-foot .btn-primary', '.rpt-tab']) {
      expect(valueIn(block, sel, 'min-height'), sel).toBe('var(--size-target)');
    }
  });
});

describe('#204 Daily Report head on a phone held landscape, 640 px or less', () => {
  const query = '(min-width: 481px) and (max-width: 640px) and (max-height: 500px)';
  const blocks = mediaBlocks(REPORT_CSS, query);
  const block = blocks[0] ?? '';
  const rpt = ".rpt-layer[data-screen='report']";

  it('has one block, after the landscape block it narrows', () => {
    expect(blocks).toHaveLength(1);
    expect(REPORT_CSS.indexOf(`@media ${query}`)).toBeGreaterThan(REPORT_CSS.indexOf('@media (min-width: 481px) and (max-height: 500px)'));
  });

  it('stops the title at two lines, so a 24-character shop name leaves the body half the height', () => {
    const h3 = `${rpt} .rpt-head h3`;
    expect(valueIn(block, h3, 'display')).toBe('-webkit-box');
    expect(valueIn(block, h3, '-webkit-box-orient')).toBe('vertical');
    expect(valueIn(block, h3, '-webkit-line-clamp')).toBe('2');
    expect(valueIn(block, h3, 'overflow')).toBe('hidden');
  });

  it('packs "Có hỗ trợ" to its badge, and at a larger Cỡ chữ puts it beside the title', () => {
    expect(valueIn(block, `${rpt} .rpt-assist:not([hidden])`, 'display')).toBe('flex');
    expect(valueIn(block, `${rpt} .rpt-assist:not([hidden])`, 'margin-top')).toBe('0');
    // Without :not([hidden]) this display would show the mark on every report.
    expect(valueIn(block, `${rpt} .rpt-assist`, 'display')).toBeUndefined();
    expect(valueIn(block, `html[data-text-size] ${rpt} .rpt-head-text`, 'display')).toBe('flex');
    expect(valueIn(block, `html[data-text-size] ${rpt} .rpt-assist`, 'flex')).toBe('none');
  });

  it('drops the tab icons only at Cỡ chữ Nhỏ: a larger size drops the words instead (#137)', () => {
    expect(valueIn(block, `html:not([data-text-size]) ${rpt} .rpt-tab > .ic`, 'display')).toBe('none');
    expect(valueIn(block, `${rpt} .rpt-tab > .ic`, 'display')).toBeUndefined();
  });
});

describe('#114 Phong cách quán slot tabs below 1024 px', () => {
  const [block = ''] = mediaBlocks(PANELS_CSS, '(max-width: 1023px)').filter((b) => b.includes('.styles-panel .seg.seg'));

  it('sizes the four columns to their labels, still one row', () => {
    expect(valueIn(block, '.styles-panel .seg.seg', 'grid-template-columns')).toBe('repeat(4, auto)');
  });

  it('drops the label side padding, the tick being out of its line', () => {
    expect(valueIn(block, '.styles-panel .seg-opt span', 'padding-inline')).toBe('0');
  });
});

// UX-512: at 844×390 (landscape, wider than 640 px) the side panel took the
// full height over the right half of the dock, hiding Nâng cấp, Phong cách,
// Đánh giá and the "Mới" dot: switching panels needed Đóng first. The dock
// becomes one row of 44 px icons on the left, never reaching the panel column.
describe('UX-512 dock beside the side panel in landscape wider than 640 px', () => {
  const query = '(min-width: 641px) and (max-height: 500px)';
  const blocks = mediaBlocks(UI_CSS, query);
  const block = blocks[0] ?? '';

  it('has one block, after the 1023 px block whose dock it changes', () => {
    expect(blocks).toHaveLength(1);
    expect(UI_CSS.indexOf(`@media ${query}`)).toBeGreaterThan(UI_CSS.lastIndexOf('@media (max-width: 1023px) {'));
  });

  it('anchors the dock left and keeps it out of the panel column', () => {
    expect(valueIn(block, '.dock', 'left')).toBe('var(--space-2)');
    expect(valueIn(block, '.dock', 'transform')).toBe('none');
    const max = valueIn(block, '.dock', 'max-width') ?? '';
    // The panel's own width (#ui > .panel) and its right inset.
    expect(max).toContain('min(var(--size-panel), 42vw)');
    expect(max).toContain('var(--space-3)');
    expect(UI_CSS).toMatch(/#ui > \.panel \{[^}]*width: min\(var\(--size-panel\), 42vw\)/);
  });

  it('draws 44 px icon buttons, each label kept as the accessible name', () => {
    expect(valueIn(block, '.dock-btn', 'min-width')).toBe('var(--size-target)');
    expect(valueIn(block, '.dock-btn', 'min-height')).toBe('var(--size-target)');
    const label = '.dock-btn > .ic + span';
    expect(valueIn(block, label, 'display')).toBeUndefined();
    expect(valueIn(block, label, 'clip-path')).toBe('inset(50%)');
  });

  it('below 800 px, where the dock does not fit beside the panel, stops the panel above the dock', () => {
    const narrow = '(min-width: 641px) and (max-width: 799px) and (max-height: 500px)';
    const [nb = ''] = mediaBlocks(UI_CSS, narrow);
    expect(valueIn(nb, '#ui > .panel', 'bottom')).toBe('calc(var(--dock-h, var(--dock-space)) + var(--space-2))');
    expect(valueIn(nb, '.dock', 'max-width')).toBe('calc(100% - 2 * var(--space-2))');
    // After the full-height (max-height: 500px) block, so its bottom wins.
    expect(UI_CSS.indexOf(`@media ${narrow}`)).toBeGreaterThan(UI_CSS.lastIndexOf('@media (max-height: 500px) {'));
  });
});
