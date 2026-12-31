/**
 * Runs in the page (Playwright serialises its source, so it is
 * self-contained). #243: the text faults of every text shown under `root`:
 *
 * - `cut`: the characters of one word lie on more than one line. A word ends
 *   at a breaking space, or after "/", "-", "–" or "—", where a line may break
 *   in any text. A sum and its "₫" (joined by a no-break space) are one word.
 * - `outside`: a text line runs more than `eps` px past the left or right
 *   edge of the box drawn around it (a background, a side border or a clip).
 * - `overlap`: two texts, or a text and an icon, lie on each other by more
 *   than `eps` px across and 30 % of the lower one down.
 *
 * Left out: text drawn over other text on purpose (position absolute, fixed
 * or sticky) for `overlap`, a line cut with text-overflow: ellipsis (measure
 * asks for its title) and a box at most 1 px wide (.sr-only, icon-only tabs)
 * for `outside`. `count` is the number of words measured.
 */
export function textFaults({ root, eps }) {
  const box = document.querySelector(root);
  if (!box) return { out: [`${root} not found`], count: 0 };
  const out = [];
  const items = [];
  let count = 0;
  const css = (el) => getComputedStyle(el);
  const name = (el) => (el.classList.length ? `.${[...el.classList].join('.')}` : el.tagName.toLowerCase());
  const shown = (el) => el.checkVisibility({ visibilityProperty: true });
  const rects = (node, from, to) => {
    const range = document.createRange();
    range.setStart(node, from);
    range.setEnd(node, to);
    return [...range.getClientRects()].filter((r) => r.width > 0);
  };
  /** `el` or its nearest ancestor that passes `test`; `box` when none does. */
  const up = (el, test) => {
    let e = el;
    while (e !== box && !test(e)) e = e.parentElement;
    return e;
  };
  const drawn = (el) => {
    const c = css(el);
    if (/^(inline|contents)$/.test(c.display)) return false;
    return c.overflowX !== 'visible' || c.backgroundImage !== 'none' || !/, 0\)$/.test(c.backgroundColor) || parseFloat(c.borderRightWidth) > 0;
  };
  const floats = (el) => up(el, (e) => /absolute|fixed|sticky/.test(css(e).position)) !== box;

  // Keeps the part of `r` that the clipping boxes up to its scroll box show (a line clamp hides the rest).
  const add = (el, text, r) => {
    if (el === box || floats(el)) return;
    const scroller = up(el.parentElement, (e) => /auto|scroll/.test(css(e).overflowY));
    let { left, top, right, bottom } = r;
    for (let e = el; e !== scroller; e = e.parentElement) {
      if (css(e).overflowY === 'visible') continue;
      const c = e.getBoundingClientRect();
      left = Math.max(left, c.left);
      top = Math.max(top, c.top);
      right = Math.min(right, c.right);
      bottom = Math.min(bottom, c.bottom);
    }
    if (right > left && bottom > top) items.push({ el, text, scroller, left, top, right, bottom });
  };

  const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const el = node.parentElement;
    const text = node.textContent.trim().replace(/\s+/g, ' ').slice(0, 30);
    if (!text || el.closest('.sr-only, svg') || !shown(el)) continue;
    for (const m of node.textContent.matchAll(/[^ \t\n\r\u200b/–—-]+[/–—-]*|[/–—-]+/g)) {
      const lines = new Set(rects(node, m.index, m.index + m[0].length).map((r) => Math.round(r.top))).size;
      if (lines === 0) continue;
      count++;
      if (lines > 1) out.push(`cut: "${m[0]}" on ${lines} lines in ${name(el)} (${Math.round(el.getBoundingClientRect().width)} px)`);
    }
    const lines = rects(node, 0, node.textContent.length).filter((r) => r.width > 1);
    if (lines.length === 0) continue;
    const frame = up(el, drawn);
    const f = frame.getBoundingClientRect();
    const past = Math.max(...lines.map((r) => Math.max(r.right - f.right, f.left - r.left)));
    if (f.width > 1 && past > eps && css(el).textOverflow !== 'ellipsis' && css(frame).textOverflow !== 'ellipsis') out.push(`outside: "${text}" ${past.toFixed(1)} px past ${name(frame)}`);
    for (const r of lines) add(el, text, r);
  }
  for (const icon of box.querySelectorAll('.ic')) if (shown(icon)) add(icon, null, icon.getBoundingClientRect());

  items.forEach((a, i) => {
    for (const b of items.slice(i + 1)) {
      if (a.scroller !== b.scroller || a.el.contains(b.el) || b.el.contains(a.el) || (a.text === null && b.text === null)) continue;
      const across = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const down = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (across <= eps || down <= 0.3 * Math.min(a.bottom - a.top, b.bottom - b.top)) continue;
      const label = (x) => (x.text === null ? `the icon ${x.el.dataset.icon ?? name(x.el)}` : `"${x.text}"`);
      out.push(`overlap: ${label(a)} and ${label(b)} ${across.toFixed(1)} px`);
    }
  });
  if (count === 0) out.push(`no word measured under ${root}`);
  return { out, count };
}

/** Runs in Node (LAYOUT_LETTER_SPACING): every context `browser` opens adds `spacing` to all text, through an adopted sheet, which the page's CSP allows. */
export function spaceLetters(browser, spacing) {
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (options) => {
    const context = await newContext(options);
    await context.addInitScript((value) => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(`* { letter-spacing: ${value} !important; }`);
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    }, spacing);
    return context;
  };
}

/**
 * Runs in the page (LAYOUT_FONTS=linux, the default on a Mac), before a measurement: gives each text
 * the width it has on the CI runner. Chrome there hints fully, so each glyph's
 * advance is a whole number of device pixels; macOS keeps the fraction and has
 * no flag for it. The sum of those roundings, over the characters, becomes the
 * letter-spacing of the element. Nothing changes while layout shifts are recorded.
 */
export function linuxWidths() {
  if (window.__shiftObserver) return;
  const state = (window.__linuxWidths ??= { ctx: document.createElement('canvas').getContext('2d'), off: new Map(), set: new Set() });
  for (const el of state.set) el.style.letterSpacing = '';
  state.set.clear();
  const texts = new Map();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement;
    if (n.data.trim() && !el.closest('script, style, svg')) texts.set(el, (texts.get(el) ?? '') + n.data.trim().replace(/\s+/g, ' '));
  }
  const add = [];
  for (const [el, text] of texts) {
    const css = getComputedStyle(el);
    const font = `${css.fontStyle} ${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
    let sum = 0;
    let count = 0;
    for (const c of css.textTransform === 'uppercase' ? text.toUpperCase() : text) {
      const key = `${font}|${c}`;
      if (!state.off.has(key)) {
        state.ctx.font = font;
        const w = state.ctx.measureText(c).width * devicePixelRatio;
        state.off.set(key, (Math.round(w) - w) / devicePixelRatio);
      }
      sum += state.off.get(key);
      count++;
    }
    add.push([el, (parseFloat(css.letterSpacing) || 0) + sum / count]);
  }
  for (const [el, px] of add) {
    el.style.letterSpacing = `${px.toFixed(3)}px`;
    state.set.add(el);
  }
}
