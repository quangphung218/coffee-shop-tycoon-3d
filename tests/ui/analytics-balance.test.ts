// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../../src/save/settings';
import { createMemoryStorage } from '../../src/save/storage';
import { dispatch as simDispatch } from '../../src/sim';
import { createNewGame } from '../../src/sim/state';
import type { GameState, StaffRole } from '../../src/sim/types';
import { createAnalytics, type AnalyticsEnv } from '../../src/ui/analytics';
import { LANG_EN, SKIP_USED, SPEED_8X, wireAnalytics } from '../../src/ui/analyticsEvents';
import { setLocale } from '../../src/ui/core/i18n';
import { mountGame } from '../../src/ui/screens/game';
import { createMenuShell } from '../../src/ui/screens/menuShell';
import type { Shell } from '../../src/ui/screens/shell';

/**
 * PO report 16/12, task 3: GoatCounter counts how many players run a day at
 * 8x (/speed-8x), use "Tua đến lúc đóng cửa" (/skip-used) and play in English
 * (/lang-en). Each path counts at most once per page load, and only with
 * consent 'yes'; the consent rules do not change.
 */

const BALANCE = [SPEED_8X.path, SKIP_USED.path, LANG_EN.path];

/** Mocked goatcounter: records script insertions and count calls; no network. */
function fakeEnv() {
  const scripts: unknown[] = [];
  const count = vi.fn();
  const env: AnalyticsEnv = {
    document: {
      createElement: () => ({ setAttribute() {} }),
      head: { appendChild: (el: unknown) => scripts.push(el) },
    } as unknown as AnalyticsEnv['document'],
    window: { goatcounter: { count } },
  };
  const paths = (): string[] => count.mock.calls.map((c) => (c[0] as { path: string }).path);
  return { env, scripts, count, paths };
}

function openAt(speed: number): GameState {
  const s = createNewGame('Test', 'normal', 1);
  s.phase = 'peak';
  s.speed = speed;
  s.paused = false;
  return s;
}

let shell: Shell | null = null;
afterEach(() => {
  shell?.dispose();
  shell = null;
  setLocale('vi');
  document.body.replaceChildren();
});

describe('balance paths from the wiring', () => {
  it("consent 'yes': each of /speed-8x, /skip-used, /lang-en counts once, however often it happens", () => {
    const f = fakeEnv();
    let locale: 'vi' | 'en' = 'en';
    const w = wireAnalytics(createAnalytics(() => f.env), () => locale);
    w.setConsent('yes');
    for (let i = 0; i < 3; i++) {
      w.onEvents([], openAt(8));
      w.onSkip();
      w.onLanguage();
    }
    w.setConsent('yes');
    expect(f.paths()).toEqual(['/session-start', '/lang-en', '/speed-8x', '/skip-used']);
    expect(f.count).toHaveBeenCalledWith({ path: '/speed-8x', title: 'Speed 8x', event: true });
    expect(f.count).toHaveBeenCalledWith({ path: '/skip-used', title: 'Skip used', event: true });
    expect(f.count).toHaveBeenCalledWith({ path: '/lang-en', title: 'Language English', event: true });
    locale = 'vi';
    w.onLanguage();
    expect(f.paths().filter((p) => p === '/lang-en')).toHaveLength(1);
  });

  for (const consent of ['no', 'unasked'] as const) {
    it(`consent '${consent}': none of the three paths, no script`, () => {
      const f = fakeEnv();
      const w = wireAnalytics(createAnalytics(() => f.env), () => 'en');
      w.setConsent(consent);
      w.onEvents([], openAt(8));
      w.onSkip();
      w.onLanguage();
      expect(f.scripts).toHaveLength(0);
      expect(f.count).not.toHaveBeenCalled();
    });
  }

  it('/lang-en counts when the language becomes English after consent, not while it is Vietnamese', () => {
    const f = fakeEnv();
    let locale: 'vi' | 'en' = 'vi';
    const w = wireAnalytics(createAnalytics(() => f.env), () => locale);
    w.setConsent('yes');
    w.onLanguage();
    expect(f.paths()).toEqual(['/session-start']);
    locale = 'en';
    w.onLanguage();
    expect(f.paths()).toEqual(['/session-start', '/lang-en']);
  });

  it('/speed-8x only while a day runs at 8x: not at 4x, not paused, not before opening or in the report', () => {
    const f = fakeEnv();
    const w = wireAnalytics(createAnalytics(() => f.env, 'yes'), () => 'vi');
    w.onEvents([], openAt(4));
    const paused = openAt(8);
    paused.paused = true;
    w.onEvents([], paused);
    for (const phase of ['preparation', 'report'] as const) {
      const s = openAt(8);
      s.phase = phase;
      w.onEvents([], s);
    }
    expect(f.paths()).toEqual([]);
    for (const phase of ['opening', 'peak', 'closing'] as const) {
      const s = openAt(8);
      s.phase = phase;
      w.onEvents([], s);
    }
    expect(f.paths()).toEqual(['/speed-8x']);
  });
});

describe('balance paths from the game shell', () => {
  function staffedGame(roles: readonly StaffRole[] = ['barista', 'server', 'cleaner']): GameState {
    const s = createNewGame('Quán Tua', 'normal', 9);
    s.money = 1e9;
    for (const role of roles) expect(simDispatch(s, { type: 'hire_staff', candidateId: s.candidates[0]!.id, role })).toBe(true);
    s.events = [];
    return s;
  }

  function mount(consent: 'yes' | 'no') {
    const f = fakeEnv();
    const a = createAnalytics(() => f.env);
    a.setConsent(consent);
    const root = document.createElement('div');
    document.body.append(root);
    // As createShell, but keeps the game part's relocalize, which the menu shell calls on a new language.
    const options = { root, storage: createMemoryStorage(), settings: { ...DEFAULT_SETTINGS }, seed: () => 7, analytics: a };
    const menu = createMenuShell(options);
    const game = mountGame(menu, options);
    menu.attachGame(game);
    shell = game;
    return { f, shell: game };
  }

  /** 8x from the HUD, a frame of the open day, a skip, then English from Settings. */
  function play(s: ReturnType<typeof mountGame>): void {
    s.startGame(staffedGame());
    expect(s.dispatch({ type: 'start_day' })).toBe(true);
    expect(s.dispatch({ type: 'set_speed', speed: 8 })).toBe(true);
    s.update();
    s.handleEvents([]);
    s.handleEvents([]);
    expect(s.startSkip()).toBe(true);
    setLocale('en');
    s.relocalize();
  }

  it("consent 'yes': all three paths, once each", () => {
    const { f, shell: s } = mount('yes');
    play(s);
    for (const path of BALANCE) expect(f.paths().filter((p) => p === path), path).toHaveLength(1);
  });

  it("consent 'no': none of the three paths", () => {
    const { f, shell: s } = mount('no');
    play(s);
    expect(f.paths().filter((p) => BALANCE.includes(p))).toEqual([]);
    expect(f.count).not.toHaveBeenCalled();
  });
});
