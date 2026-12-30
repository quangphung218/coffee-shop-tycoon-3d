// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { en } from '../../src/i18n/en';
import { saveGame } from '../../src/save/save';
import { DEFAULT_SETTINGS } from '../../src/save/settings';
import { saveKey } from '../../src/save/slots';
import { createMemoryStorage } from '../../src/save/storage';
import { describeChallenge } from '../../src/sim/challenges';
import { MULT_CHOICES, multText, runLabel } from '../../src/sim/custom';
import { DIFFICULTIES } from '../../src/sim/data/difficulty';
import { createNewGame as createGameState } from '../../src/sim/state';
import type { GameState } from '../../src/sim/types';
import { assistMark, assistRow } from '../../src/ui/core/assist';
import { setLocale } from '../../src/ui/core/i18n';
import { initialComponents } from '../../src/ui/core/loadProgress';
import { overwriteBox, slotOverwrite } from '../../src/ui/core/overwrite';
import { PHASE_STEPS, phaseLabel } from '../../src/ui/core/phase';
import { SceneGate } from '../../src/ui/core/sceneGate';
import { Toasts } from '../../src/ui/core/toast';
import { openWarnings } from '../../src/ui/openGuard';
import { createBankrupt } from '../../src/ui/screens/bankrupt';
import { createLoadGame } from '../../src/ui/screens/loadGame';
import { createMainMenu } from '../../src/ui/screens/mainMenu';
import { createNewGame } from '../../src/ui/screens/newGame';
import { createPause } from '../../src/ui/screens/pause';
import { createSettings } from '../../src/ui/screens/settings';
import { challengeBlock, challengeView, cupsLineText, weekGoalBlock, weekGoalView } from '../../src/ui/weekGoal';
import { viText } from '../../src/sim/messageNames';

// #134, screens area: with the locale set to English, every screen of the
// area shows no Vietnamese and no raw catalogue key. Text that other areas
// still write in Vietnamese (difficulty names, run labels, challenge texts
// from src/sim, the player's shop name) is taken out before the check.

// node:fs through a dynamically named import: the project has no Node types.
const FS_MODULE = 'node:fs';
const fs = (await import(/* @vite-ignore */ FS_MODULE)) as {
  readFileSync(path: string, encoding: 'utf8'): string;
  readdirSync(path: string, options?: { recursive?: boolean }): string[];
};

const VIETNAMESE = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
/** Vietnamese words of the area that have no tone marks, so VIETNAMESE alone misses them. */
const PLAIN_WORDS = /\b(Doanh thu|Sao|Tem|Kho|Chép|Trống|Xong|Tải|Seed là)\b/;
const SHOP = 'Quán Thử Nghiệm';

/** Visible text plus the names screen readers and tooltips read. */
function allText(root: Element): string {
  const attrs = [...root.querySelectorAll('[aria-label],[title],[aria-valuetext]')].flatMap((el) =>
    ['aria-label', 'title', 'aria-valuetext'].map((a) => el.getAttribute(a) ?? ''),
  );
  const own = ['aria-label', 'title'].map((a) => root.getAttribute(a) ?? '');
  const options = [...root.querySelectorAll('option')].map((o) => o.textContent ?? '');
  return [root.textContent ?? '', ...own, ...attrs, ...options].join('\n');
}

/** The text with `foreign` parts (from other areas or the player) removed. */
function strip(text: string, foreign: readonly string[]): string {
  return [...foreign].sort((a, b) => b.length - a.length).reduce((s, f) => (f ? s.split(f).join(' ') : s), text);
}

function expectEnglish(text: string, foreign: readonly string[] = []): void {
  const rest = strip(text, [SHOP, ...foreign]);
  const bad = rest.split('\n').filter((l) => VIETNAMESE.test(l) || PLAIN_WORDS.test(l) || /\bscreens\.\w/.test(l));
  expect(bad).toEqual([]);
}

function game(): GameState {
  const s = createGameState(SHOP, 'normal', 5);
  s.day = 4;
  return s;
}

/** The difficulty names and multiplier texts src/sim writes (data area). */
const SIM_TEXTS = [...Object.values(DIFFICULTIES).map((d) => viText(`data.difficulty.${d.id}.name`)!), ...MULT_CHOICES.map(multText)];

beforeEach(() => setLocale('en'));
afterEach(() => {
  setLocale('vi');
  document.body.replaceChildren();
});

describe('#134 screens area in English', () => {
  it('Main screen, with a save to continue and a gift waiting', () => {
    const storage = createMemoryStorage();
    saveGame(game(), '1', storage, 1000);
    const screen = createMainMenu(storage, { onContinue: vi.fn(), onNewGame: vi.fn(), onLoad: vi.fn(), onSettings: vi.fn() });
    screen.onShow?.();
    expect(screen.el.textContent).toContain('Continue');
    expectEnglish(allText(screen.el));
  });

  it('Main screen with no save and blocked storage', () => {
    const blocked = createMemoryStorage({ persistent: false });
    const screen = createMainMenu(blocked, { onContinue: vi.fn(), onNewGame: vi.fn(), onLoad: vi.fn(), onSettings: vi.fn() });
    screen.onShow?.();
    expectEnglish(allText(screen.el));
  });

  it('New game, with both fields wrong and the error summary showing', () => {
    const screen = createNewGame({ onStart: vi.fn(), onBack: vi.fn(), storageBlocked: () => true });
    document.body.append(screen.el);
    screen.onShow?.();
    const form = screen.el.querySelector('form')!;
    form.querySelector<HTMLInputElement>('input[name="shop-name"]')!.value = '';
    form.querySelector<HTMLInputElement>('input[name="seed"]')!.value = 'x';
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(screen.el.textContent).toContain('Fix 2 fields before you start');
    expectEnglish(allText(screen.el), SIM_TEXTS);
  });

  it('Load game: an autosave, a saved slot, a broken slot and an empty one', () => {
    const storage = createMemoryStorage();
    saveGame(game(), 'line:a', storage, 3000);
    saveGame(game(), '1', storage, 1000);
    storage.setItem(saveKey('3'), '{not json');
    const screen = createLoadGame(storage, { onLoaded: vi.fn(), onBack: vi.fn() });
    document.body.append(screen.el);
    screen.onShow?.();
    expect(screen.el.textContent).toContain('Save slot 1');
    // The in-place delete question too.
    screen.el.querySelector<HTMLElement>('[data-slot="1"] [data-action="delete"]')!.click();
    expect(screen.el.textContent).toContain('This cannot be undone');
    expectEnglish(allText(screen.el));
  });

  it('Settings, with the consent and assist rows', () => {
    const screen = createSettings(createMemoryStorage(), { ...DEFAULT_SETTINGS }, {
      onChange: vi.fn(),
      onBack: vi.fn(),
      consent: { get: () => 'unasked', set: vi.fn() },
      assist: { get: () => false, set: vi.fn() },
    });
    screen.onShow?.();
    expect(screen.el.textContent).toContain('Graphics quality');
    // The language picker names Vietnamese in Vietnamese (#134): its title and that option are the one exception.
    expectEnglish(allText(screen.el), [en['screens.settings.language'], en['screens.settings.languageVi']]);
  });

  it('Pause, with the run line, the sandbox money and the overwrite question', () => {
    const storage = createMemoryStorage();
    saveGame(game(), '2', storage, 1000);
    const screen = createPause({
      onResume: vi.fn(),
      overwrite: (slot) => slotOverwrite(slot, storage),
      onSave: () => null,
      onSettings: vi.fn(),
      assist: () => false,
      setAssist: vi.fn(),
      onMenu: () => 'Browser storage is full or blocked.',
      subtitle: () => '',
      run: () => ({ seed: 42, label: 'Free play', sandbox: true, custom: false }),
      onAddMoney: () => true,
    });
    screen.onShow?.();
    screen.el.querySelector<HTMLElement>('[data-action="sandbox-money"]')!.click();
    expect(screen.el.textContent).toContain('Added 1,000,000 ₫');
    screen.el.querySelector<HTMLElement>('[data-save-slot="2"]')!.click();
    expect(screen.el.textContent).toContain('Overwrite');
    expectEnglish(allText(screen.el));
  });

  it('Bankruptcy, with no save to load', () => {
    const state = game();
    const screen = createBankrupt({ getState: () => state, latestSave: () => null, onRestart: vi.fn(), onLoadLatest: vi.fn() });
    screen.onShow?.();
    expect(screen.el.textContent).toContain('The shop went bankrupt');
    expectEnglish(allText(screen.el), [runLabel(state)]);
  });

  it('the loading line: components, a slow network, a tap that waits and a failure', () => {
    const gate = new SceneGate({ status: 'loading', progress: 0, slow: true, components: initialComponents() });
    const line = gate.statusLine();
    const btn = document.createElement('button');
    document.body.append(btn);
    gate.bind(btn);
    gate.enter(btn, vi.fn());
    expect(btn.textContent).toBe('Opening…');
    expectEnglish(allText(line) + allText(btn));
    gate.setComponent('shaders', { status: 'error' });
    expectEnglish(allText(line) + allText(btn));
  });

  it('toasts, the assist row and mark, phases and the open-day warnings', () => {
    const toasts = new Toasts();
    for (const name of ['A', 'B', 'C', 'D', 'E']) toasts.show({ level: 'success', icon: 'i-inventory', title: '', key: 'spend', merge: { verb: 'Bought', label: name, amount: 1000, moneyLeft: 9000 } });
    expect(toasts.el.textContent).toContain('Bought A, B, C and 2 more items');
    expectEnglish(allText(toasts.el));
    expectEnglish(allText(assistRow(vi.fn()).row) + allText(assistMark().el));
    expectEnglish([...PHASE_STEPS.map((s) => s.label), phaseLabel('report')].join('\n'));
    const state = game();
    state.staff = [];
    state.inventory = [];
    expect(openWarnings(state).length).toBeGreaterThan(1);
    expectEnglish(openWarnings(state).map((w) => `${w.text}\n${w.link}`).join('\n'));
    const storage = createMemoryStorage();
    saveGame(game(), '1', storage, 1000);
    expectEnglish(allText(overwriteBox('1', slotOverwrite('1', storage)!, { cancel: vi.fn(), confirm: vi.fn() }).box));
  });

  it('the week goal and challenge blocks', () => {
    const state = game();
    const view = weekGoalView(state);
    expect(view).not.toBeNull();
    expectEnglish(allText(weekGoalBlock({ ...view!, upgradeCharge: 1000, scaled: true }, (text) => document.createElement('a').appendChild(document.createTextNode(text)).parentElement!)));
    expectEnglish(cupsLineText({ score: 10, cups: 0 }));
    const challenge = challengeView(state);
    if (challenge) {
      const { name, description } = describeChallenge(state.week!.challenge!);
      expectEnglish(allText(challengeBlock(challenge)), [name, description, challenge.style ?? '']);
    }
  });
});

describe('#134 screens area: no Vietnamese left in the code', () => {
  /** The area's files (brief #134): screens but weekEnd.ts, core, the root src/ui files, main.ts and src/render. */
  const FILES = [
    ...fs.readdirSync('src/ui/screens', { recursive: true }).map((f) => `src/ui/screens/${f}`).filter((f) => f !== 'src/ui/screens/weekEnd.ts'),
    ...fs.readdirSync('src/ui/core', { recursive: true }).map((f) => `src/ui/core/${f}`),
    ...fs.readdirSync('src/ui').map((f) => `src/ui/${f}`),
    'src/main.ts',
    ...fs.readdirSync('src/render', { recursive: true }).map((f) => `src/render/${f}`),
  ].filter((f) => f.endsWith('.ts'));

  /** Lines that keep Vietnamese on purpose, each with why. */
  const ALLOWED: Record<string, string> = {
    "src/ui/core/download.ts:.replace(/[đĐ]/g, 'd')": 'turns đ into d in a file name',
    'src/ui/core/format.ts:return `${dong < 0 ? \'−\' : \'\'}${groupThousands(dong)}đ`;': 'the Vietnamese money format the vi catalogue uses',
    'src/ui/core/format.ts:return `${sign}${threeFigures(abs / 1_000_000_000)} tỷ`;': 'the Vietnamese compact money format',
    "src/ui/core/l10n.ts:return `${vi.replace(',', '.').replace(/ tr$/, 'M').replace(/ tỷ$/, 'B')} ₫`;": 'reads the Vietnamese compact format to write the English one',
    "src/ui/core/loadProgress.ts:const FONT_SAMPLE = 'Aa Đang chuẩn bị quán';": 'a font sample that needs the vietnamese subset, never shown',
  };

  /** Code lines (comments removed) holding a Vietnamese letter, as "file:line text". */
  function vietnameseLines(file: string, src: string): string[] {
    const code = src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
    return code.split('\n').flatMap((raw) => {
      const line = raw.replace(/(^|[^:'"`])\/\/.*$/, '$1').trim();
      return VIETNAMESE.test(line) ? [`${file}:${line}`] : [];
    });
  }

  it('scans the whole area', () => {
    expect(FILES.length).toBeGreaterThan(60);
    expect(FILES).toContain('src/ui/screens/settings.ts');
    expect(FILES).toContain('src/ui/weekGoal.ts');
    expect(FILES).not.toContain('src/ui/screens/weekEnd.ts');
  });

  it('every player-facing string of the area comes from the catalogue', () => {
    const found = FILES.flatMap((f) => vietnameseLines(f, fs.readFileSync(f, 'utf8'))).filter((l) => !(l in ALLOWED));
    expect(found).toEqual([]);
  });

  it.each([
    ["h('span', { text: 'Tiếp tục' })", 1],
    ['const x = `Ngày ${day}`;', 1],
    ["  label: 'Vừa', // medium", 1],
    ['a ? `x ${b ? `và ${n} mục` : \'\'}` : y', 1],
    ['// Tiếp tục', 0],
    ['/* Ván mới\n Tải game */', 0],
    ["const url = 'https://example.com'; // Mở", 0],
  ])('finds %s', (src, n) => {
    expect(vietnameseLines('x.ts', src)).toHaveLength(n);
  });
});
