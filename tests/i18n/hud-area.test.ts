// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryStorage } from '../../src/save/storage';
import { dispatch as simDispatch, step } from '../../src/sim';
import { describeChallenge } from '../../src/sim/challenges';
import { INGREDIENTS } from '../../src/sim/data/ingredients';
import { LEVELS } from '../../src/sim/data/levels';
import { MENU } from '../../src/sim/data/menu';
import { NEW_REGULARS, REGULARS } from '../../src/sim/data/regulars';
import { ACHIEVEMENT_IDS } from '../../src/sim/data/retention';
import { STAFF_NAMES } from '../../src/sim/data/staffNames';
import { ALL_STYLES } from '../../src/sim/data/styles';
import { UNIFORMS } from '../../src/sim/data/uniforms';
import { UPGRADES } from '../../src/sim/data/upgrades';
import { DAY_EVENTS } from '../../src/sim/data/week';
import { debtLimit } from '../../src/sim/economy';
import { skipBlockedReason } from '../../src/sim/skip';
import { createNewGame } from '../../src/sim/state';
import type { DayEventId, GameEvent, GameState } from '../../src/sim/types';
import { setLocale } from '../../src/ui/core/i18n';
import { PHASE_STEPS, phaseLabel } from '../../src/ui/core/phase';
import type { ToastInput } from '../../src/ui/core/toast';
import { createCarryHint } from '../../src/ui/hud/carryHint';
import { resetRegularToasts, toastForEvent, uniformUnlockToast, weekChallengeToast } from '../../src/ui/hud/events';
import { createHud, DAY_EVENT_LABELS, dayEventEffect, debtHints, debtRule, debtWarning, phaseHours, WEATHER_LABELS, weatherEffect } from '../../src/ui/hud/hud';
import { registerPanel } from '../../src/ui/hud/panels';
import { createServeHints, SERVE_HINT_STEPS, SERVE_HINT_TEXT } from '../../src/ui/hud/serveHints';
import { createServeNext, nextServeJob } from '../../src/ui/hud/serveNext';
import { viName, viText } from '../../src/sim/messageNames';

// #134, hud area: with the locale set to English, the HUD bar, its toasts
// and the serving hints show no Vietnamese and no raw catalogue key. Text
// other areas still write in Vietnamese (names from the sim data tables, day
// event effects, phase names of src/ui/core, the skip reason from src/sim,
// the player's shop name) is taken out before the check.

// node:fs through a dynamically named import: the project has no Node types.
const FS_MODULE = 'node:fs';
const fs = (await import(/* @vite-ignore */ FS_MODULE)) as {
  readFileSync(path: string, encoding: 'utf8'): string;
  readdirSync(path: string, options?: { recursive?: boolean }): string[];
};

const VIETNAMESE = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
/** Vietnamese words of the area that have no tone marks, so VIETNAMESE alone misses them. */
const PLAIN_WORDS = /\b(Tem|Tua|Giờ|Mưa|Cấp|KN|Pha|Thu|Chạm)\b/;
const SHOP = 'Quán Thử Nghiệm';

/** Names and texts src/sim and src/ui/core still write in Vietnamese (data and screens areas). */
const FOREIGN = [
  ...MENU.map((m) => viName('menu', m.id)),
  ...INGREDIENTS.map((i) => viName('ingredient', i.id)),
  // Units stand between a number and a dot: "3 quả."; a bare "g" would cut words.
  ...INGREDIENTS.map((i) => ` ${viName('unit', i.id)}.`),
  ...UPGRADES.map((u) => viName('upgrade', u.id)),
  ...LEVELS.map((l) => viText(`data.level.${l.level}.name`)!),
  ...UNIFORMS.map((u) => viName('uniform', u.id)),
  ...[...REGULARS, ...NEW_REGULARS].map((r) => r.name),
  ...ACHIEVEMENT_IDS.map((id) => viText(`data.achievement.${id}.name`)!),
  ...ALL_STYLES.map((s) => viName('style', s.id)),
  ...STAFF_NAMES,
  ...Object.values(DAY_EVENTS).flatMap((d) => viText(`data.event.${d.id}.effect`) ?? []),
  ...PHASE_STEPS.map((s) => s.label),
  phaseLabel('report'),
];

/** Visible text plus the names screen readers and tooltips read. */
function allText(root: Element): string {
  const attrs = [...root.querySelectorAll('[aria-label],[title],[aria-valuetext]')].flatMap((el) =>
    ['aria-label', 'title', 'aria-valuetext'].map((a) => el.getAttribute(a) ?? ''),
  );
  const own = ['aria-label', 'title'].map((a) => root.getAttribute(a) ?? '');
  return [root.textContent ?? '', ...own, ...attrs].join('\n');
}

function toastText(toast: ToastInput | null): string {
  return toast ? [toast.title, toast.text ?? '', toast.merge?.verb ?? ''].join('\n') : '';
}

/** The text with `foreign` parts (from other areas or the player) removed. */
function strip(text: string, foreign: readonly string[]): string {
  return [...foreign, ...reasons].filter(Boolean).sort((a, b) => b.length - a.length).reduce((s, f) => s.split(f).join(' '), text);
}

function expectEnglish(text: string, foreign: readonly string[] = []): void {
  const rest = strip(text, [SHOP, ...FOREIGN, ...foreign]);
  const bad = rest.split('\n').filter((l) => VIETNAMESE.test(l) || PLAIN_WORDS.test(l) || /\bhud\.\w/.test(l));
  expect(bad).toEqual([]);
}

function game(event: DayEventId = 'power_cut'): GameState {
  const s = createNewGame(SHOP, 'normal', 5);
  s.week!.plan[0] = { day: 1, weather: 'rainy', event };
  s.weather = 'rainy';
  return s;
}

const mounted: { dispose(): void }[] = [];
let offPanel: (() => void) | null = null;

/** skipBlockedReason (src/sim) of each state a test mounted. */
const reasons: string[] = [];

function mountHud(state: GameState) {
  const hud = createHud({ dispatch: () => true, getState: () => state, onPause() {}, onSettings() {}, onResetCamera() {}, onSkip() {} });
  document.body.append(hud.el, hud.panelEl);
  hud.el.hidden = false;
  hud.update(state);
  for (const phase of ['opening', 'closing', 'preparation'] as const) reasons.push(skipBlockedReason({ ...state, phase }) ?? '');
  mounted.push(hud);
  return hud;
}

beforeEach(() => {
  setLocale('en');
  resetRegularToasts();
  offPanel = registerPanel('test', 'Stock', 'i-inventory', (body) => void body.append('x'), () => 2, 'ops', () => true);
});
afterEach(() => {
  setLocale('vi');
  for (const m of mounted.splice(0)) m.dispose();
  reasons.length = 0;
  offPanel?.();
  document.body.replaceChildren();
});

describe('#134 hud area in English', () => {
  it('the bar in preparation, with the week chips, the phase list and the open menu', () => {
    const state = game();
    const hud = mountHud(state);
    expect(hud.el.textContent).toContain('Day 1');
    expect(hud.el.textContent).toContain('Open');
    hud.el.querySelector<HTMLElement>('[data-action="phases"]')!.click();
    hud.el.querySelector<HTMLElement>('[data-action="more"]')!.click();
    hud.el.querySelector<HTMLElement>('.hud-menu-item')!.click();
    expectEnglish(allText(hud.el));
  });

  it('the bar while open (speed, skip with its reason), at closing and on the report', () => {
    const state = game();
    state.staff = [];
    expect(simDispatch(state, { type: 'start_day' })).toBe(true);
    state.money = 123_456_789;
    const hud = mountHud(state);
    expect(allText(hud.el)).toContain('Speed 2x');
    expectEnglish(allText(hud.el));
    state.phase = 'closing';
    hud.update(state);
    expect(hud.el.textContent).toContain('No new customers');
    expectEnglish(allText(hud.el));
    state.phase = 'report';
    state.lastReport = null;
    hud.update(state);
    expect(hud.el.textContent).toContain('Day 1 is over');
    expectEnglish(allText(hud.el));
  });

  it('the bar in debt, with the warning, the hints and the money title', () => {
    const state = game();
    state.money = -debtLimit(state) - 1;
    state.debtDays = 1;
    state.policies = { ...state.policies!, wage: 'high', price: 'low' };
    const hud = mountHud(state);
    expect(hud.el.querySelector('[data-stat="debt"]')!.textContent).toContain('before bankruptcy');
    expectEnglish(allText(hud.el));
    expectEnglish([debtWarning(state)!.text, ...debtHints(state), debtRule(1_000_000)].join('\n'));
  });

  it('the open panel, its close button and the dock badges', () => {
    const state = game();
    const hud = mountHud(state);
    hud.openPanel('test');
    hud.update(state);
    expect(hud.panelEl.textContent).toContain('Close');
    expectEnglish(allText(hud.el) + '\n' + allText(hud.panelEl));
  });

  it('labels, effects and hours of every weather, day event and phase', () => {
    for (const w of ['sunny', 'rainy', 'hot'] as const) expectEnglish(`${WEATHER_LABELS[w]}\n${weatherEffect(w)}`);
    for (const id of Object.keys(DAY_EVENTS) as DayEventId[]) expectEnglish(`${DAY_EVENT_LABELS[id]}\n${dayEventEffect(id)}`);
    for (const phase of ['preparation', 'opening', 'peak', 'closing', 'report'] as const) expectEnglish(phaseHours(phase));
    expect(DAY_EVENT_LABELS.power_cut).toBe('Power cut');
  });

  it('every toast the HUD makes from a sim event', () => {
    const state = game();
    const regular = REGULARS[0]!;
    const uniform = UNIFORMS.find((u) => u.unlockLevel > 1)!;
    state.staff = [{ ...(state.staff[0] ?? ({} as GameState['staff'][number])), id: 99, name: 'Lan' }];
    const unlocks = { menu: [MENU[1]!.id], upgrades: [UPGRADES[0]!.id], tools: [] };
    const events: GameEvent[] = [
      { type: 'angry', customerId: 1 },
      { type: 'level_up', level: uniform.unlockLevel, unlocks },
      { type: 'level_up', level: 2, unlocks: { menu: [], upgrades: [], tools: [] } },
      { type: 'week_unlocks', day: 3, unlocks },
      { type: 'week_unlocks', day: 3, unlocks: { menu: [], upgrades: [], tools: [] } },
      { type: 'week_ended', result: { score: 80, cups: 2 } as never },
      { type: 'low_stock', ingredientId: INGREDIENTS[0]!.id },
      { type: 'spend', kind: 'restock', label: 'x', amount: 1000, moneyLeft: 0 },
      { type: 'spend', kind: 'upgrade', label: 'x', amount: 1000, moneyLeft: 0 },
      { type: 'spend', kind: 'campaign', label: 'x', amount: 1000, moneyLeft: 0 },
      { type: 'gift_claimed', streak: 2, money: 50_000, tickets: 1 },
      { type: 'achievement_unlocked', id: ACHIEVEMENT_IDS[0]!, tier: 1 },
      { type: 'special_order', status: 'failed', itemId: MENU[0]!.id },
      { type: 'special_order', status: 'completed', itemId: MENU[0]!.id },
      { type: 'vip_arrived', customerId: 1 },
      { type: 'staff_promoted', staffId: 99, level: 2 },
      { type: 'staff_promoted', staffId: 12345, level: 2 },
      { type: 'regular_arrived', customerId: 1, regularId: regular.id, visits: 1 },
      { type: 'regular_milestone', regularId: regular.id, milestone: 1, visits: 3, tickets: 2 },
      { type: 'regular_milestone', regularId: regular.id, milestone: 2, visits: 5, tickets: 1 },
      { type: 'notify', level: 'info', key: 'shop.opened', text: 'Quán đã mở cửa!' },
    ];
    let shown = 0;
    for (const event of events) {
      const toast = toastForEvent(event, state, 0);
      if (toast) shown++;
      expectEnglish(toastText(toast));
      expectEnglish(toastText(uniformUnlockToast(event)));
    }
    expect(shown).toBe(events.length);
    expect(toastText(toastForEvent(events[0]!, state, 0))).toContain('walked out');
    // A later visit near a milestone (UX-307).
    const near = toastForEvent({ type: 'regular_arrived', customerId: 1, regularId: regular.id, visits: 2 }, state, 100_000);
    expectEnglish(toastText(near));
  });

  it('the week challenge toasts', () => {
    const state = game();
    const challenge = { id: 'served_week', target: 400, reward: { tickets: 7 }, progress: 0, settledDay: 0, status: 'active' } as const;
    state.week!.challenge = { ...challenge, reward: { ...challenge.reward } };
    const { name, description } = describeChallenge(challenge);
    const toast = weekChallengeToast(state);
    expect(toast?.title).toContain('Week 1 challenge');
    expectEnglish(toastText(toast), [name, description]);
    const done = toastForEvent({ type: 'challenge_completed', challenge: { ...challenge, reward: { ...challenge.reward, unlock: { id: ALL_STYLES[0]!.id } as never } } }, state, 0);
    expect(toastText(done)).toContain('style unlocked');
    expectEnglish(toastText(done), [name, description]);
  });

  it('serve next: every job of a played day, the button and the live message', () => {
    const state = game('none');
    state.staff = [];
    expect(simDispatch(state, { type: 'start_day' })).toBe(true);
    const jobs = new Set<string>();
    for (let i = 0; i < 2000 && state.phase !== 'report'; i++) {
      const job = nextServeJob(state);
      if (job) {
        jobs.add(job.text.split(' ')[0]!);
        expectEnglish(job.text);
        simDispatch(state, job.command);
      }
      step(state, 0.25);
      state.events = [];
    }
    expect([...jobs].sort()).toEqual(expect.arrayContaining(['Brew', 'Carry', 'Collect', 'Take']));
    const control = createServeNext(() => state, () => false);
    state.phase = 'opening';
    control.update(state, false);
    control.run();
    expectEnglish(allText(control.el));
  });

  it('the day-1 serving hints, the walkout counter and the carry pill', () => {
    const storage = createMemoryStorage();
    const hints = createServeHints(storage, () => ({ x: 1, y: 1 }), document);
    const state = game('none');
    expect(simDispatch(state, { type: 'start_day' })).toBe(true);
    hints.start(state);
    hints.onWalkout(state);
    hints.onWalkout(state);
    document.dispatchEvent(new KeyboardEvent('keydown'));
    for (let i = 0; i < 400 && hints.step === null; i++) {
      step(state, 0.25);
      hints.update(state, false);
    }
    expect(hints.step).not.toBeNull();
    expect(hints.el.textContent).toContain('or press F');
    expectEnglish(allText(hints.el) + '\n' + allText(hints.walkoutEl));
    expect(hints.walkoutEl.textContent).toContain('Walkouts: 2');
    for (const s of SERVE_HINT_STEPS) expectEnglish(SERVE_HINT_TEXT[s]);
    hints.stop();
    const pill = createCarryHint(vi.fn());
    expectEnglish(allText(pill.el));
  });
});

describe('#134 hud area: no Vietnamese left in the code', () => {
  const FILES = fs
    .readdirSync('src/ui/hud', { recursive: true })
    .map((f) => `src/ui/hud/${f}`)
    .filter((f) => f.endsWith('.ts'));

  /** Lines that keep Vietnamese on purpose, each with why. */
  const ALLOWED: Record<string, string> = {};

  /** Code lines (comments removed) holding a Vietnamese letter, as "file:line text". */
  function vietnameseLines(file: string, src: string): string[] {
    const code = src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
    return code.split('\n').flatMap((raw) => {
      const line = raw.replace(/(^|[^:'"`])\/\/.*$/, '$1').trim();
      return VIETNAMESE.test(line) ? [`${file}:${line}`] : [];
    });
  }

  it('scans the whole area', () => {
    expect(FILES).toEqual(expect.arrayContaining(['src/ui/hud/hud.ts', 'src/ui/hud/events.ts', 'src/ui/hud/serveHints.ts', 'src/ui/hud/serveNext.ts', 'src/ui/hud/carryHint.ts']));
  });

  it('every player-facing string of the area comes from the catalogue', () => {
    const found = FILES.flatMap((f) => vietnameseLines(f, fs.readFileSync(f, 'utf8'))).filter((l) => !(l in ALLOWED));
    expect(found).toEqual([]);
  });

  it.each([
    ["h('span', { text: 'Tạm dừng' })", 1],
    ['const x = `Ngày ${day}`;', 1],
    ["  title: 'Khách bỏ đi', // angry", 1],
    ['// Tạm dừng', 0],
    ['/* Sang ngày\n mới */', 0],
  ])('finds %s', (src, n) => {
    expect(vietnameseLines('x.ts', src)).toHaveLength(n);
  });
});
