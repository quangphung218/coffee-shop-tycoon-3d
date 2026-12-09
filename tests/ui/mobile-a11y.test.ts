// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { dispatch } from '../../src/sim';
import { createNewGame } from '../../src/sim/state';
import type { GameState, Review } from '../../src/sim/types';
import { createHud } from '../../src/ui/hud/hud';
import { listPanels } from '../../src/ui/hud/panels';
import { registerPrepPanels } from '../../src/ui/panels';
import { registerReviewsPanel } from '../../src/ui/report';

// Vitest stubs .css imports; read the files through a dynamically named node:fs
// import, by path from the repo root (see focus-states.test.ts).
const FS_MODULE = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ FS_MODULE)) as { readFileSync(path: string, encoding: 'utf8'): string };

const CSS_FILES = ['src/ui/styles/ui.css', 'src/ui/panels/panels.css', 'src/ui/report/report.css'] as const;

interface Rule {
  selectors: string[];
  decls: Map<string, string>;
}

/** Innermost `selector { body }` blocks (rules inside @media included), selectors split on commas. */
function rules(file: string): Rule[] {
  const src = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  return [...src.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    selectors: m[1]!
      .trim()
      .split(/,(?![^(]*\))/)
      .map((s) => s.trim().replace(/\s+/g, ' ')),
    decls: new Map(
      m[2]!
        .split(';')
        .map((d) => d.trim())
        .filter(Boolean)
        .map((d) => [d.slice(0, d.indexOf(':')).trim(), d.slice(d.indexOf(':') + 1).trim()] as [string, string]),
    ),
  }));
}

const ALL = CSS_FILES.flatMap(rules);

/** Values `prop` takes in rules whose selector list holds exactly `selector`. */
function valuesOf(selector: string, prop: string): string[] {
  return ALL.filter((r) => r.selectors.includes(selector) && r.decls.has(prop)).map((r) => r.decls.get(prop)!);
}

afterEach(() => {
  document.body.replaceChildren();
});

describe('#138 a pinch or double-tap on the UI does not zoom the page', () => {
  it('#ui takes touch-action: manipulation (no double-tap zoom, scrolling kept)', () => {
    expect(valuesOf('#ui', 'touch-action')).toEqual(['manipulation']);
  });

  it.each(['.hud', '.dock', '.panel-head'])('%s takes touch-action: pan-x pan-y (no pinch zoom)', (sel) => {
    expect(valuesOf(sel, 'touch-action')).toEqual(['pan-x pan-y']);
  });

  it('the panel body keeps the pinch (low-vision zoom) and #scene still takes none (#77)', () => {
    expect(valuesOf('.panel-body', 'touch-action')).toEqual([]);
    expect(readFileSync('index.html', 'utf8')).toMatch(/#scene \{[^}]*touch-action: none;/);
  });

  it('a gesturestart (iOS pinch) on the HUD, the dock or a panel head is cancelled, not on the panel body', () => {
    const offs = [registerPrepPanels(), registerReviewsPanel()];
    const state = createNewGame('Quán Thử', 'normal', 42);
    const hud = createHud({ dispatch: (cmd) => dispatch(state, cmd), getState: () => state, onPause() {}, onSettings() {}, onResetCamera() {} });
    document.body.append(hud.el, hud.panelEl);
    try {
      hud.el.hidden = false;
      hud.openPanel('menu');
      const pinch = (target: Element): boolean => {
        const e = new Event('gesturestart', { bubbles: true, cancelable: true });
        target.dispatchEvent(e);
        return e.defaultPrevented;
      };
      expect(pinch(hud.el.querySelector('.dock [data-panel="marketing"]')!)).toBe(true);
      expect(pinch(hud.el.querySelector('.hud .hud-day')!)).toBe(true);
      expect(pinch(hud.panelEl.querySelector('.panel-head h2')!)).toBe(true);
      expect(pinch(hud.panelEl.querySelector('.panel-body')!)).toBe(false);
      // A text field inside the chrome keeps its own pinch.
      const field = document.createElement('input');
      hud.el.querySelector('.hud')!.append(field);
      expect(pinch(field)).toBe(false);
    } finally {
      hud.dispose();
      offs.forEach((off) => off());
    }
  });
});

describe('#139 long press and tap on game chrome', () => {
  const NO_SELECT = ['.hud', '.dock', '.panel-head', '#ui button', '#ui label', "#ui [role='tab']", '.week-chip', '.rpt-chip'];

  it.each(NO_SELECT)('%s: no text selection and no iOS callout', (sel) => {
    expect(valuesOf(sel, 'user-select')).toEqual(['none']);
    expect(valuesOf(sel, '-webkit-user-select')).toEqual(['none']);
    expect(valuesOf(sel, '-webkit-touch-callout')).toEqual(['none']);
  });

  it.each(['#ui button', '#ui label', "#ui [role='tab']"])('%s: no default tap highlight', (sel) => {
    expect(valuesOf(sel, '-webkit-tap-highlight-color')).toEqual(['transparent']);
  });

  it('text fields stay selectable inside the chrome (iOS would block typing otherwise)', () => {
    for (const sel of ['#ui input', '#ui textarea']) {
      expect(valuesOf(sel, 'user-select'), sel).toEqual(['text']);
      expect(valuesOf(sel, '-webkit-user-select'), sel).toEqual(['text']);
    }
  });

  it('long text to copy (panel body, reviews, report) is never made unselectable', () => {
    const blocked = ALL.filter((r) => r.decls.get('user-select') === 'none' || r.decls.get('-webkit-user-select') === 'none').flatMap((r) => r.selectors);
    for (const sel of blocked) expect(sel, sel).not.toMatch(/panel-body|rpt-body|rpt-review|rpt-list|rpt-table|#ui$|^#ui \*/);
  });
});

describe('#140 Tiếp tục while the 3D scene loads', () => {
  it('the button itself never clips (only its ::before fill is cut)', () => {
    const preparing = ALL.filter((r) => r.selectors.some((s) => s.startsWith('.btn.is-preparing') && !s.includes('::before')));
    expect(preparing.length).toBeGreaterThan(0);
    for (const r of preparing) expect(r.decls.get('overflow'), r.selectors.join(', ')).toBeUndefined();
    expect(valuesOf('.btn.is-preparing::before', 'clip-path')).toEqual(['inset(0 calc(100% - var(--prep, 0) * 100%) 0 0)']);
    expect(valuesOf('.btn.is-preparing::before', 'border-radius')).toEqual(['inherit']);
  });

  it('beside a detail line the note takes its own whole row', () => {
    expect(valuesOf('.btn.is-preparing:has(> .btn-sm-text + .btn-prep)', 'flex-wrap')).toEqual(['wrap']);
    expect(valuesOf('.btn-sm-text + .btn-prep', 'flex-basis')).toEqual(['100%']);
    expect(valuesOf('.btn-sm-text + .btn-prep', 'white-space')).toEqual(['nowrap']);
  });
});

function review(i: number): Review {
  return { day: 2, stars: (i % 5) + 1, text: `Đánh giá số ${i}`, author: `Khách ${i}` };
}

/** axe `scrollable-region-focusable`: the body either holds something Tab reaches or takes focus itself. */
function bodyReachable(body: HTMLElement): boolean {
  if (body.getAttribute('tabindex') === '0') return true;
  const sel = 'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])';
  return [...body.querySelectorAll(sel)].some((el) => !el.closest('[hidden]'));
}

describe('#141 the Đánh giá panel can be scrolled from the keyboard', () => {
  function setup(state: GameState) {
    const offs = [registerPrepPanels(), registerReviewsPanel()];
    const hud = createHud({ dispatch: (cmd) => dispatch(state, cmd), getState: () => state, onPause() {}, onSettings() {}, onResetCamera() {} });
    document.body.append(hud.el, hud.panelEl);
    hud.el.hidden = false;
    const body = hud.panelEl.querySelector<HTMLElement>('.panel-body')!;
    return {
      hud,
      body,
      done() {
        hud.dispose();
        offs.forEach((off) => off());
      },
    };
  }

  it('its body takes focus on open, with a name, and gives it up for a panel with controls', () => {
    const state = createNewGame('Quán Thử', 'normal', 42);
    state.reviews = Array.from({ length: 30 }, (_, i) => review(i));
    const { hud, body, done } = setup(state);
    try {
      hud.el.querySelector<HTMLButtonElement>('.dock [data-panel="reviews"]')!.click();
      expect(hud.openPanelId).toBe('reviews');
      expect(body.querySelectorAll('.rpt-review')).toHaveLength(30);
      expect(body.getAttribute('tabindex')).toBe('0');
      expect(body.getAttribute('aria-label')).toBe('Nội dung bảng Đánh giá');
      expect(document.activeElement).toBe(body);

      // Switching to a panel with buttons: focus goes to its first control, the body is no tab stop.
      hud.openPanel('menu');
      expect(body.hasAttribute('tabindex')).toBe(false);
      expect(body.hasAttribute('aria-label')).toBe(false);
      expect(body.contains(document.activeElement)).toBe(true);

      hud.openPanel('reviews');
      expect(body.getAttribute('tabindex')).toBe('0');
      hud.closePanel();
      expect(body.hasAttribute('tabindex')).toBe(false);
    } finally {
      done();
    }
  });

  it('stays reachable as new reviews arrive while it is open, and with none yet', async () => {
    const state = createNewGame('Quán Thử', 'normal', 42);
    const { hud, body, done } = setup(state);
    try {
      hud.openPanel('reviews');
      expect(body.querySelector('[data-empty="reviews"]')).not.toBeNull();
      expect(body.getAttribute('tabindex')).toBe('0');
      state.reviews = Array.from({ length: 12 }, (_, i) => review(i));
      hud.update(state);
      await Promise.resolve();
      expect(body.querySelectorAll('.rpt-review')).toHaveLength(12);
      expect(body.getAttribute('tabindex')).toBe('0');
    } finally {
      done();
    }
  });

  it('every dock panel passes scrollable-region-focusable', () => {
    const state = createNewGame('Quán Thử', 'normal', 42);
    state.reviews = Array.from({ length: 30 }, (_, i) => review(i));
    const { hud, body, done } = setup(state);
    try {
      const ids = listPanels().map((p) => p.id);
      expect(ids).toContain('reviews');
      for (const id of ids) {
        hud.openPanel(id);
        expect(bodyReachable(body), id).toBe(true);
      }
    } finally {
      done();
    }
  });
});
