// @vitest-environment jsdom
// #136: Chơi tự do and Tuỳ chỉnh on the new-game screen, the seed in the pause
// menu, "+1 tr đ", Chơi lại keeping the mode, and the labels in Việc and
// Tổng kết tuần.
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../../src/save/settings';
import { writeLine } from '../../src/save/save';
import { createMemoryStorage } from '../../src/save/storage';
import { SANDBOX_MONEY, SANDBOX_RULES_TEXT } from '../../src/sim/custom';
import { WEEK_LENGTH } from '../../src/sim/data/week';
import { createNewGame as createGameState } from '../../src/sim/state';
import { scoreWeek } from '../../src/sim/week';
import { createNewGame, SANDBOX_CHOICE, SEED_ERROR, type NewGameActions } from '../../src/ui/screens/newGame';
import { SANDBOX_MONEY_LABEL } from '../../src/ui/screens/pause';
import { registerPrepPanels } from '../../src/ui/panels';
import { createLoadGame } from '../../src/ui/screens/loadGame';
import { styleBuyReason, styleConfirmText } from '../../src/ui/panels/styles';
import { trainLabel } from '../../src/ui/panels/staff';
import { STYLES } from '../../src/sim/data/styles';
import type { Staff } from '../../src/sim/types';
import { createShell, type Shell } from '../../src/ui/screens/shell';
import { menuButton as menuCardButton } from './menuButton';

function q<T extends HTMLElement = HTMLElement>(root: ParentNode, sel: string): T {
  const el = root.querySelector<T>(sel);
  if (!el) throw new Error(`missing ${sel}`);
  return el;
}

function submit(form: HTMLFormElement): void {
  form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
}

function setNavigatorClipboard(value: unknown): void {
  Object.defineProperty(navigator, 'clipboard', { value, configurable: true });
}

afterEach(() => {
  document.body.innerHTML = '';
  setNavigatorClipboard(undefined);
});

function form(extra: Partial<NewGameActions> = {}) {
  const onStart = vi.fn();
  const onBack = vi.fn();
  let next = 1000;
  const screen = createNewGame({ onStart, onBack, randomSeed: () => next++, ...extra });
  document.body.append(screen.el);
  screen.el.hidden = false;
  screen.onShow?.();
  const el = screen.el;
  return {
    screen,
    onStart,
    onBack,
    el,
    seed: q<HTMLInputElement>(el, 'input[name="seed"]'),
    money: q<HTMLSelectElement>(el, 'select[name="start-money"]'),
    details: q<HTMLDetailsElement>(el, 'details.ng-custom'),
    radio: (v: string) => q<HTMLInputElement>(el, `input[name="difficulty"][value="${v}"]`),
    go: () => submit(q<HTMLFormElement>(el, 'form')),
  };
}

describe('new-game screen: Chơi tự do and Tuỳ chỉnh', () => {
  it('offers Chơi tự do as a fourth choice, saying what it opens and leaves out', () => {
    const f = form();
    const choices = [...f.el.querySelectorAll<HTMLInputElement>('input[name="difficulty"]')].map((r) => r.value);
    expect(choices).toEqual(['easy', 'normal', 'hard', SANDBOX_CHOICE]);
    const card = f.radio(SANDBOX_CHOICE).closest('.choice')!;
    expect(card.textContent).toContain('Chơi tự do');
    expect(card.textContent).toContain('Không phá sản');
    expect(card.textContent).toContain('Không có mục tiêu tuần, thử thách, thành tích, Tem');
  });

  it('keeps Tuỳ chỉnh closed and shows the random seed the game will use', () => {
    const f = form();
    expect(f.details.open).toBe(false);
    expect(f.seed.value).toBe('1000');
    f.go();
    expect(f.onStart).toHaveBeenCalledWith('Cà Phê Gió Mùa', 'normal', { seed: 1000, sandbox: false, custom: null });
  });

  it('starts Chơi tự do on the Normal numbers with the seed typed in', () => {
    const f = form();
    f.radio(SANDBOX_CHOICE).checked = true;
    f.seed.value = ' 2026 ';
    f.seed.dispatchEvent(new Event('input'));
    f.go();
    expect(f.onStart).toHaveBeenCalledWith('Cà Phê Gió Mùa', 'normal', { seed: 2026, sandbox: true, custom: null });
  });

  it('passes a start money other than the difficulty’s as custom values, and none when equal', () => {
    const f = form();
    f.radio('hard').checked = true;
    f.radio('hard').dispatchEvent(new Event('change'));
    expect(f.money.options[0]!.textContent).toBe('Theo độ khó (1.200.000đ)');
    f.money.value = '5000000';
    f.go();
    expect(f.onStart).toHaveBeenLastCalledWith('Cà Phê Gió Mùa', 'hard', { seed: 1000, sandbox: false, custom: { startMoney: 5_000_000 } });
    f.radio('normal').checked = true;
    f.money.value = '2000000';
    f.go();
    expect(f.onStart.mock.lastCall![2].custom).toBeNull();
  });

  it('offers Lượng khách and Kiên nhẫn ×0,5–×2, at ×1 until picked, and passes what was picked', () => {
    const f = form();
    for (const name of ['customerMult', 'patienceMult']) {
      const select = q<HTMLSelectElement>(f.el, `select[name="${name}"]`);
      expect(select.value).toBe('1');
      expect([...select.options].map((o) => o.textContent)).toEqual(['×0,5', '×0,75', '×1 (theo độ khó)', '×1,25', '×1,5', '×2']);
      // Each select has its label.
      expect(f.el.querySelector(`label[for="${select.id}"]`)).not.toBeNull();
    }
    q<HTMLSelectElement>(f.el, 'select[name="patienceMult"]').value = '1.25';
    f.go();
    expect(f.onStart).toHaveBeenLastCalledWith('Cà Phê Gió Mùa', 'normal', { seed: 1000, sandbox: false, custom: { startMoney: 2_000_000, patienceMult: 1.25 } });
  });

  it('refuses a seed that is not a whole number in range: opens Tuỳ chỉnh, names the field, starts nothing', () => {
    for (const bad of ['', 'abc', '-3', '4294967296']) {
      const f = form();
      f.seed.value = bad;
      f.go();
      expect(f.onStart, bad).not.toHaveBeenCalled();
      expect(f.details.open).toBe(true);
      expect(f.seed.getAttribute('aria-invalid')).toBe('true');
      const summary = q(f.el, '.error-summary');
      expect(summary.hidden).toBe(false);
      expect(summary.textContent).toContain(SEED_ERROR);
      expect(document.activeElement).toBe(summary);
      // Fixing it clears the error at once.
      f.seed.value = '42';
      f.seed.dispatchEvent(new Event('input'));
      expect(f.seed.hasAttribute('aria-invalid')).toBe(false);
      expect(summary.hidden).toBe(true);
      document.body.innerHTML = '';
    }
  });

  it('lists both fields when the name and the seed are wrong', () => {
    const f = form();
    q<HTMLInputElement>(f.el, 'input[name="shop-name"]').value = ' ';
    f.seed.value = 'x';
    f.go();
    const summary = q(f.el, '.error-summary');
    expect(summary.querySelectorAll('li')).toHaveLength(2);
    expect(summary.textContent).toContain('Cần sửa 2 mục');
  });

  it('keeps a typed seed when the player leaves and comes back, and draws a new one otherwise', () => {
    const f = form();
    expect(f.seed.value).toBe('1000');
    f.screen.onShow?.();
    expect(f.seed.value).toBe('1001');
    f.seed.value = '2026';
    f.seed.dispatchEvent(new Event('input'));
    f.screen.onEscape?.();
    f.screen.onShow?.();
    expect(f.seed.value).toBe('2026');
    // Once a game started from it, the next visit draws a fresh one.
    f.go();
    f.screen.onShow?.();
    expect(f.seed.value).toBe('1002');
  });

  it('copies the seed, and says the seed when the browser cannot copy', async () => {
    const f = form();
    const status = q(f.el, '[data-seed-status]');
    setNavigatorClipboard(undefined);
    q<HTMLButtonElement>(f.el, '[data-action="copy-seed"]').click();
    await vi.waitFor(() => expect(status.textContent).toBe('Không chép được. Seed: 1000'));

    const writeText = vi.fn().mockResolvedValue(undefined);
    setNavigatorClipboard({ writeText });
    q<HTMLButtonElement>(f.el, '[data-action="copy-seed"]').click();
    await vi.waitFor(() => expect(status.textContent).toBe('Đã chép seed 1000'));
    expect(writeText).toHaveBeenCalledWith('1000');

    setNavigatorClipboard({ writeText: vi.fn().mockRejectedValue(new Error('denied')) });
    q<HTMLButtonElement>(f.el, '[data-action="copy-seed"]').click();
    await vi.waitFor(() => expect(status.textContent).toBe('Không chép được. Seed: 1000'));
  });
});

describe('panels in Chơi tự do ask no Tem', () => {
  it('lets a Tem-priced style be bought with money alone, and says so in the confirm', () => {
    const style = STYLES.find((st) => st.tickets > 0 && st.price > 0)!;
    const sandbox = createGameState('Quán', 'normal', 1, { sandbox: true });
    sandbox.money = style.price;
    sandbox.week!.index = 50;
    expect(styleBuyReason(sandbox, style)).toBeNull();
    expect(styleConfirmText(sandbox, style)).not.toContain('Tem');
    const normal = createGameState('Quán', 'normal', 1);
    normal.money = style.price;
    normal.week!.index = 50;
    expect(styleBuyReason(normal, style)).not.toBeNull();
    expect(styleConfirmText(normal, style)).toContain(`${style.tickets} Tem`);
  });

  it('prices training to level 4 without Tem', () => {
    const member = { id: 1, name: 'An', wagePerDay: 200000, level: 3, exp: 0 } as unknown as Staff;
    expect(trainLabel(member)).toContain('Tem');
    expect(trainLabel(member, { mode: 'sandbox' })).not.toContain('Tem');
  });
});

describe('Tải game', () => {
  it('tells a Chơi tự do autosave from a normal one', () => {
    const storage = createMemoryStorage();
    const sandbox = createGameState('Quán tự do', 'normal', 1, { sandbox: true });
    sandbox.branchId = 'a';
    writeLine(sandbox, undefined, storage, 20);
    const normal = createGameState('Quán thường', 'normal', 1);
    normal.branchId = 'b';
    writeLine(normal, undefined, storage, 10);
    const screen = createLoadGame(storage, { onLoaded: vi.fn(), onBack: vi.fn() });
    document.body.append(screen.el);
    screen.onShow?.();
    const rows = [...screen.el.querySelectorAll('[data-group="autosave"] .slot-detail')].map((d) => d.textContent ?? '');
    expect(rows[0]).toContain('Tự lưu\u00a0· Chơi tự do · Ngày 1');
    expect(rows[1]).toContain('Tự lưu · Ngày 1');
    expect(rows[1]).not.toContain('Chơi tự do');
  });
});

describe('shell: seed, Chơi tự do and Chơi lại', () => {
  let shell: Shell | null = null;
  afterEach(() => {
    shell?.dispose();
    shell = null;
  });

  function boot(): { root: HTMLElement; s: Shell } {
    const root = document.createElement('div');
    document.body.append(root);
    let n = 500;
    shell = createShell({ root, storage: createMemoryStorage(), settings: { ...DEFAULT_SETTINGS }, seed: () => n++ });
    return { root, s: shell };
  }
  const visible = (root: HTMLElement): HTMLElement => q(root, '.ui-screen:not([hidden])');
  const menuButton = (root: HTMLElement, text: string): HTMLButtonElement =>
    menuCardButton(root, text) ?? [...root.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.includes(text) && !b.closest('[hidden]'))!;

  function newRun(root: HTMLElement, opts: { seed?: string; sandbox?: boolean; money?: string; customers?: string; patience?: string } = {}): void {
    menuButton(root, 'Ván mới').click();
    const screen = visible(root);
    if (opts.seed !== undefined) {
      const seed = q<HTMLInputElement>(screen, 'input[name="seed"]');
      seed.value = opts.seed;
      seed.dispatchEvent(new Event('input'));
    }
    if (opts.sandbox) q<HTMLInputElement>(screen, `input[value="${SANDBOX_CHOICE}"]`).checked = true;
    if (opts.money) q<HTMLSelectElement>(screen, 'select[name="start-money"]').value = opts.money;
    if (opts.customers) q<HTMLSelectElement>(screen, 'select[name="customerMult"]').value = opts.customers;
    if (opts.patience) q<HTMLSelectElement>(screen, 'select[name="patienceMult"]').value = opts.patience;
    submit(q<HTMLFormElement>(screen, 'form'));
  }

  it('starts on the seed typed in; a plain game shows no seed line and no money button in the pause menu (UX-611)', () => {
    const { root, s } = boot();
    newRun(root, { seed: '2026' });
    expect(s.state!.seed).toBe(2026);
    expect(s.state!.mode).toBeUndefined();
    expect(s.state!.custom ?? null).toBeNull();
    s.openPause();
    const pause = visible(root);
    expect(q(pause, '.pause-run').hidden).toBe(true);
    expect(q(pause, '[data-action="sandbox-money"]').hidden).toBe(true);
  });

  it('starts on the random seed the form showed when Tuỳ chỉnh was left alone', () => {
    const { root, s } = boot();
    menuButton(root, 'Ván mới').click();
    const shown = q<HTMLInputElement>(visible(root), 'input[name="seed"]').value;
    submit(q<HTMLFormElement>(visible(root), 'form'));
    expect(String(s.state!.seed)).toBe(shown);
  });

  it('adds 1 tr đ from the pause menu in Chơi tự do', () => {
    const { root, s } = boot();
    newRun(root, { sandbox: true, money: '5000000' });
    expect(s.state!.mode).toBe('sandbox');
    expect(s.state!.money).toBe(5_000_000);
    s.openPause();
    const pause = visible(root);
    expect(q(pause, '.pause-run').hidden).toBe(false);
    expect(q(pause, '[data-run]').textContent).toMatch(/^Seed \d+\u00a0· Chơi tự do\u00a0· Ván tuỳ chỉnh\u00a0· Vốn 5 tr đ$/);
    const add = q<HTMLButtonElement>(pause, '[data-action="sandbox-money"]');
    expect(add.hidden).toBe(false);
    expect(add.textContent).toBe(SANDBOX_MONEY_LABEL);
    add.click();
    expect(s.state!.money).toBe(5_000_000 + SANDBOX_MONEY);
    expect(q(pause, '[role="status"]').textContent).toContain('Đã thêm 1.000.000đ');
  });

  it('shows the money and both multipliers of a custom game beside the seed in the pause menu', () => {
    const { root, s } = boot();
    newRun(root, { seed: '2026', customers: '1.5', patience: '0.75' });
    expect(s.state!.custom).toEqual({ startMoney: 2_000_000, customerMult: 1.5, patienceMult: 0.75 });
    s.openPause();
    expect(q(visible(root), '.pause-run').hidden).toBe(false);
    // No-break space before "·": a wrapped line never starts with it.
    expect(q(visible(root), '[data-run]').textContent).toBe('Seed 2026\u00a0· Thường\u00a0· Ván tuỳ chỉnh\u00a0· Vốn 2 tr đ\u00a0· Khách ×1,5\u00a0· Kiên nhẫn ×0,75');
  });

  it('copies the seed from the pause menu of a custom game', async () => {
    const { root, s } = boot();
    newRun(root, { seed: '77', customers: '1.5' });
    const writeText = vi.fn().mockResolvedValue(undefined);
    setNavigatorClipboard({ writeText });
    s.openPause();
    q<HTMLButtonElement>(visible(root), '[data-action="copy-seed"]').click();
    await vi.waitFor(() => expect(q(visible(root), '[role="status"]').textContent).toContain('Đã chép seed 77'));
    expect(writeText).toHaveBeenCalledWith('77');
  });

  /** Ends week day 7 and opens Tổng kết tuần, as the report's button does. */
  function toWeekEnd(s: Shell): void {
    const game = s.state!;
    game.day = WEEK_LENGTH;
    game.phase = 'report';
    game.week!.result = scoreWeek(game)!;
    s.handleEvents([
      { type: 'dayEnded', day: WEEK_LENGTH },
      { type: 'week_ended', result: game.week!.result },
    ]);
    s.update();
    s.report.el.querySelector<HTMLButtonElement>('.rpt-foot .btn-primary')!.click();
  }

  it('Chơi lại keeps Chơi tự do and the custom money on a fresh seed', () => {
    const { root, s } = boot();
    newRun(root, { sandbox: true, money: '10000000', seed: '9' });
    toWeekEnd(s);
    const weekEnd = q(document.body, '[data-screen="weekEnd"]');
    expect(weekEnd.textContent).toContain(SANDBOX_RULES_TEXT);
    expect(q(weekEnd, '.rpt-sub').textContent).toContain('Chơi tự do\u00a0· Ván tuỳ chỉnh');
    // No goal, cups or reward in Chơi tự do.
    expect(weekEnd.textContent).not.toMatch(/cúp:|Thưởng tuần/);
    const replay = q<HTMLButtonElement>(weekEnd, '[data-action="replay"]');
    replay.click();
    replay.click();
    expect(s.state!.day).toBe(1);
    expect(s.state!.mode).toBe('sandbox');
    expect(s.state!.custom).toEqual({ startMoney: 10_000_000 });
    expect(s.state!.money).toBe(10_000_000);
    expect(s.state!.seed).not.toBe(9);
  });

  it('Chơi lại keeps the customer and patience multipliers', () => {
    const { root, s } = boot();
    newRun(root, { customers: '2', patience: '0.5', seed: '9' });
    toWeekEnd(s);
    const replay = q<HTMLButtonElement>(document.body, '[data-screen="weekEnd"] [data-action="replay"]');
    replay.click();
    replay.click();
    expect(s.state!.day).toBe(1);
    expect(s.state!.custom).toEqual({ startMoney: 2_000_000, customerMult: 2, patienceMult: 0.5 });
    expect(s.state!.seed).not.toBe(9);
  });

  it('Chơi lại of a normal game stays normal', () => {
    const { s } = boot();
    s.startGame(createGameState('Quán', 'hard', 3));
    toWeekEnd(s);
    const replay = q<HTMLButtonElement>(document.body, '[data-screen="weekEnd"] [data-action="replay"]');
    replay.click();
    replay.click();
    expect(s.state!.mode).toBeUndefined();
    expect(s.state!.custom).toBeUndefined();
    expect(s.state!.difficulty).toBe('hard');
  });

  it('Việc hides the gift, week goal, challenge and achievements in Chơi tự do and says why', () => {
    const { root, s } = boot();
    s.startGame(createGameState('Quán', 'normal', 3, { sandbox: true }));
    s.update();
    const off = registerPrepPanels();
    onTestFinished(off);
    s.hud.openPanel('tasks');
    const panel = q(root, '.prep');
    const note = q(panel, '[data-sandbox-note]');
    expect(note.hidden).toBe(false);
    expect(note.textContent).toBe(SANDBOX_RULES_TEXT);
    for (const sel of ['.gift', '[data-action="achievements"]']) expect(q(panel, sel).classList.contains('is-sandbox-off'), sel).toBe(true);
  });

  it('Việc keeps the gift and achievements in a normal game', () => {
    const { root, s } = boot();
    s.startGame(createGameState('Quán', 'normal', 3));
    s.update();
    const off = registerPrepPanels();
    onTestFinished(off);
    s.hud.openPanel('tasks');
    const panel = q(root, '.prep');
    expect(q(panel, '[data-sandbox-note]').hidden).toBe(true);
    expect(panel.querySelector('.is-sandbox-off')).toBeNull();
  });
});
