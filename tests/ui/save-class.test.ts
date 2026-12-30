// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LEGACY_AUTO, MANUAL_SLOTS, lineSlot, saveGame, saveKey, type SaveSlot, type WritableSlot } from '../../src/save/save';
import { DEFAULT_SETTINGS, saveSettings } from '../../src/save/settings';
import { createMemoryStorage, type StorageLike } from '../../src/save/storage';
import { step } from '../../src/sim';
import { scoreWeek } from '../../src/sim/week';
import { WEEK_LENGTH } from '../../src/sim/data/week';
import { createNewGame } from '../../src/sim/state';
import type { GameState } from '../../src/sim/types';
import { QUOTA_SAVE } from '../../src/ui/screens/game';
import { createShell, type Shell } from '../../src/ui/screens/shell';
import { menuButton } from './menuButton';

/**
 * The save class of bugs (#83–#86, #112, #120): a run is never lost or
 * overwritten without the player being told. Two shells on one storage stand
 * for two tabs of the same browser. Every line (each start of a run) writes
 * only its own autosave key, `cst3d:save:line:<id>`; Ô lưu 1–3 change only
 * when the player saves or deletes. "ca N" is row N of the case table in the
 * design review (runs/20261205-190039-reviewer-coffee-shop-tycoon-3d, §3).
 */

const T0 = 1_800_000_000_000;
const PREFIX = 'cst3d:save:';
const LINE_PREFIX = `${PREFIX}line:`;

const shells: Shell[] = [];
afterEach(() => {
  for (const s of shells.splice(0)) s.dispose();
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

type Tab = { root: HTMLElement; shell: Shell };

function tab(storage: StorageLike): Tab {
  const root = document.createElement('div');
  document.body.append(root);
  const shell = createShell({ root, storage, settings: { ...DEFAULT_SETTINGS }, seed: () => 7 });
  shells.push(shell);
  return { root, shell };
}

function close(...ts: Tab[]): void {
  for (const t of ts) {
    shells.splice(shells.indexOf(t.shell), 1);
    t.shell.dispose();
  }
}

function button(root: ParentNode, text: string): HTMLButtonElement {
  const b = menuButton(root, text) ?? [...root.querySelectorAll<HTMLButtonElement>('button')].find((x) => x.textContent?.includes(text) && !x.closest('[hidden]'));
  if (!b) throw new Error(`no button "${text}"`);
  return b;
}

function newRun(root: HTMLElement, name: string): void {
  button(root, 'Ván mới').click();
  const input = root.querySelector<HTMLInputElement>('.ui-screen:not([hidden]) input[type="text"]')!;
  input.value = name;
  root.querySelector<HTMLFormElement>('.ui-screen:not([hidden]) form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
}

/** Ends day `day` of the tab's run (state.day set to it), as the frame loop would. */
function endDay(shell: Shell, day: number): void {
  shell.state!.day = day;
  vi.setSystemTime(Date.now() + 60_000);
  shell.handleEvents([{ type: 'dayEnded', day }]);
}

function playUntil(s: Shell, minute: number): void {
  while (s.state!.minute < minute) {
    step(s.state!, 1);
    s.handleEvents(s.state!.events);
    s.state!.events = [];
  }
}

/** Tải game, then the load button of `slot`; never a confirm on the way (#120). */
function loadFrom(t: Tab, slot: SaveSlot): void {
  button(t.root, 'Tải game').click();
  const item = t.root.querySelector<HTMLElement>(`[data-slot="${slot}"]`);
  if (!item) throw new Error(`no Tải game entry for ${slot}`);
  item.querySelector<HTMLButtonElement>('.btn-primary')!.click();
  expect(t.root.querySelector('.confirm')).toBeNull();
}

/** Pause, then Về màn hình chính (#84 saves first). */
function quit(t: Tab): void {
  t.shell.openPause();
  button(t.root, 'Về màn hình chính').click();
  expect(t.shell.screen).toBe('menu');
}

function run(name: string, runId: string, day: number, extra: Partial<GameState> = {}): GameState {
  const s = createNewGame(name, 'normal', 7);
  Object.assign(s, { runId, day, ...extra });
  return s;
}

/** Writes `state` into `slot` as the game would, saved `ago` ms before now; returns the bytes. */
function seed(storage: StorageLike, slot: WritableSlot, state: GameState, ago: number): string {
  const r = saveGame(state, slot, storage, Date.now() - ago);
  if (!r.ok) throw new Error(r.error.message);
  return storage.getItem(saveKey(slot))!;
}

function read(storage: StorageLike, key: string): { shopName: string; day: number; minute: number; money: number } | null {
  const text = storage.getItem(key);
  if (text === null) return null;
  const { state } = JSON.parse(text) as { state: GameState };
  return { shopName: state.shopName, day: state.day, minute: state.minute, money: state.money };
}

/** Every `cst3d:save:*` key and its bytes. */
function snapshot(storage: StorageLike): Map<string, string> {
  const out = new Map<string, string>();
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i)!;
    if (key.startsWith(PREFIX)) out.set(key, storage.getItem(key)!);
  }
  return out;
}

const lineKeys = (storage: StorageLike): string[] => [...snapshot(storage).keys()].filter((k) => k.startsWith(LINE_PREFIX)).sort();

/** "Name@day" of every line key, sorted. */
function autos(storage: StorageLike): string[] {
  return lineKeys(storage)
    .map((k) => read(storage, k)!)
    .map((v) => `${v.shopName}@${v.day}`)
    .sort();
}

/** Bytes of Ô lưu 1–3. */
const manual = (storage: StorageLike): (string | null)[] => MANUAL_SLOTS.map((s) => storage.getItem(saveKey(s)));

/** The tab's own line key. */
const ownKey = (t: Tab): string => saveKey(lineSlot(t.shell.state!.branchId!));

const alerts = (t: Tab): string => [...t.root.querySelectorAll('.toasts [role="alert"]')].map((e) => e.textContent).join('|');
const toastText = (t: Tab): string => t.root.querySelector('.toasts')?.textContent ?? '';
/** #161: a failed day-end autosave says why in the Daily Report's footer (shown here), not in a toast. */
const reportAlert = (t: Tab): string => {
  t.shell.state!.phase = 'report';
  t.shell.update();
  return t.shell.report.el.querySelector('.rpt-save[role="alert"]')?.textContent ?? '';
};

/** Ván mới then Mở cửa, as the issue steps do. */
function openRun(t: Tab, name: string): void {
  newRun(t.root, name);
  const hire = t.shell.state!.candidates[0]!;
  expect(t.shell.dispatch({ type: 'hire_staff', candidateId: hire.id, role: hire.role })).toBe(true);
  expect(t.shell.dispatch({ type: 'start_day' })).toBe(true);
  t.shell.handleEvents(t.shell.state!.events);
  t.shell.state!.events = [];
}

/**
 * Tab `t` goes to the background, so it autosaves mid-day. Every shell hears
 * the one document's visibilitychange: the other tabs are made to skip their
 * save (a bankrupt run is not saved), as they are not the tab being hidden.
 */
function switchAway(t: Tab, all: Tab[]): void {
  const others = all.filter((x) => x !== t && x.shell.state);
  for (const o of others) o.shell.state!.bankrupt = true;
  vi.setSystemTime(Date.now() + 60_000);
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  document.dispatchEvent(new Event('visibilitychange'));
  hidden.mockRestore();
  for (const o of others) o.shell.state!.bankrupt = false;
}

/** Back on tab `t`: Tạm dừng opened when it was hidden; play on. */
function playOn(t: Tab, minute: number): void {
  if (t.shell.screen === 'pause') button(t.root, 'Tiếp tục').click();
  playUntil(t.shell, minute);
}

/** `n` switches between the tabs in turn, each playing 20 more minutes. */
function switchTurns(tabs: Tab[], n: number): void {
  let minute = tabs[0]!.shell.state!.minute;
  for (let i = 0; i < n; i++) {
    const t = tabs[i % tabs.length]!;
    minute += 20;
    playOn(t, minute);
    switchAway(t, tabs);
  }
}

describe('case table: every line autosaves into its own key (#120)', () => {
  it('ca 1 (#83): two tabs, two new runs, taking turns over days 1–2: one key each, Ô lưu 1–3 empty, no toast', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const storage = createMemoryStorage();
    const a = tab(storage);
    newRun(a.root, 'Quán A');
    const b = tab(storage);
    newRun(b.root, 'Quán B');
    endDay(a.shell, 1);
    endDay(b.shell, 1);
    endDay(a.shell, 2);
    endDay(b.shell, 2);
    expect(autos(storage)).toEqual(['Quán A@2', 'Quán B@2']);
    expect(manual(storage)).toEqual([null, null, null]);
    expect(toastText(a) + toastText(b)).toBe('');
  });

  it('ca 2 (#83, 074040): two tabs on Tiếp tục of one autosave: the first write retires it, then neither tab writes over the other', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const storage = createMemoryStorage();
    seed(storage, lineSlot('r'), run('Quán R', 'run-r', 5, { branchId: 'r' }), 60_000);
    const a = tab(storage);
    button(a.root, 'Tiếp tục').click();
    const b = tab(storage);
    button(b.root, 'Tiếp tục').click();
    expect([a.shell.state!.day, b.shell.state!.day]).toEqual([5, 5]);
    endDay(b.shell, 6);
    expect(storage.getItem(saveKey(lineSlot('r')))).toBeNull();
    endDay(a.shell, 7);
    endDay(b.shell, 7);
    expect(read(storage, ownKey(a))).toMatchObject({ shopName: 'Quán R', day: 7 });
    expect(read(storage, ownKey(b))).toMatchObject({ shopName: 'Quán R', day: 7 });
    expect(lineKeys(storage)).toEqual([ownKey(a), ownKey(b)].sort());
    expect(alerts(a) + alerts(b)).toBe('');
  });

  it('ca 3 (#112): two runs in two tabs, ten tab switches: exactly two keys, Ô lưu 1–3 empty, never held', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const storage = createMemoryStorage();
    const a = tab(storage);
    openRun(a, 'Quán A');
    const b = tab(storage);
    openRun(b, 'Quán B');
    switchTurns([a, b], 10);
    expect(lineKeys(storage)).toEqual([ownKey(a), ownKey(b)].sort());
    expect(manual(storage)).toEqual([null, null, null]);
    expect(alerts(a) + alerts(b)).toBe('');
  });

  it('ca 4 (154658): two of the player\'s saves, two tabs switching ten times: Ô lưu 1–2 byte for byte, one key per tab', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const storage = createMemoryStorage();
    seed(storage, '1', run('Của tôi 1', 'own-1', 3), 300_000);
    seed(storage, '2', run('Của tôi 2', 'own-2', 4), 240_000);
    const before = manual(storage);
    const a = tab(storage);
    openRun(a, 'Quán A');
    const b = tab(storage);
    openRun(b, 'Quán B');
    switchTurns([a, b], 10);
    expect(manual(storage)).toEqual(before);
    expect(lineKeys(storage)).toEqual([ownKey(a), ownKey(b)].sort());
    expect(alerts(a) + alerts(b)).toBe('');
  });

  it('ca 4 variant: one of the player\'s saves and three tabs taking turns', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const storage = createMemoryStorage();
    seed(storage, '1', run('Của tôi', 'own-1', 3), 300_000);
    const before = manual(storage);
    const tabs = ['Quán A', 'Quán B', 'Quán C'].map((name) => {
      const t = tab(storage);
      openRun(t, name);
      return t;
    });
    switchTurns(tabs, 12);
    expect(manual(storage)).toEqual(before);
    expect(lineKeys(storage)).toEqual(tabs.map(ownKey).sort());
    expect(tabs.map(alerts).join('')).toBe('');
  });

  it('ca 5 (080804, 074040): loading an older manual save of a run asks nothing and keeps that run\'s later autosave', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const storage = createMemoryStorage();
    const later = seed(storage, lineSlot('r'), run('Quán R', 'run-r', 8, { branchId: 'r' }), 60_000);
    seed(storage, '1', run('Quán R', 'run-r', 3, { branchId: 'r0' }), 300_000);
    seed(storage, '2', run('Quán K', 'run-k', 2), 280_000);
    seed(storage, '3', run('Quán L', 'run-l', 2), 260_000);
    const slots = manual(storage);
    const t = tab(storage);
    loadFrom(t, '1');
    endDay(t.shell, 4);
    expect(storage.getItem(saveKey(lineSlot('r')))).toBe(later);
    expect(read(storage, ownKey(t))).toMatchObject({ shopName: 'Quán R', day: 4 });
    expect(manual(storage)).toEqual(slots);
  });

  it('ca 6 (#120 part 1, 182702): the only copy of a later day is never written over while an older save plays through it', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const storage = createMemoryStorage();
    const only = seed(storage, lineSlot('r'), run('Quán R', 'run-r', 7, { branchId: 'r', money: 777_000 }), 60_000);
    seed(storage, '1', run('Quán R', 'run-r', 3, { branchId: 'r0' }), 300_000);
    seed(storage, '2', run('Quán K', 'run-k', 2), 280_000);
    seed(storage, '3', run('Quán L', 'run-l', 2), 260_000);
    const slots = manual(storage);
    const t = tab(storage);
    loadFrom(t, '1');
    for (let day = 3; day <= 8; day++) {
      endDay(t.shell, day);
      expect(alerts(t), `day ${day}`).toBe('');
    }
    expect(storage.getItem(saveKey(lineSlot('r')))).toBe(only);
    expect(read(storage, ownKey(t))).toMatchObject({ day: 8 });
    expect(manual(storage)).toEqual(slots);
  });

  /** L:w = W day 3, newest; Ô lưu 1–2 the player's. Tiếp tục opens W, played on to the end of day 5. */
  function continueW(): { storage: StorageLike; t: Tab; w: string; before: Map<string, string> } {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const storage = createMemoryStorage();
    seed(storage, '1', run('Của tôi 1', 'own-1', 2), 300_000);
    seed(storage, '2', run('Của tôi 2', 'own-2', 2), 240_000);
    const w = seed(storage, lineSlot('w'), run('Quán W', 'run-w', 3, { branchId: 'w' }), 60_000);
    const t = tab(storage);
    button(t.root, 'Tiếp tục').click();
    expect(t.shell.state!.shopName).toBe('Quán W');
    return { storage, t, w, before: snapshot(storage) };
  }

  it('ca 7 (#120 part 2, 184806 R1): a write refused for bad data (#86) touches no key; the line it came from stays', () => {
    const { storage, t, w, before } = continueW();
    t.shell.state!.money = Number.NaN;
    endDay(t.shell, 5);
    expect(storage.getItem(saveKey(lineSlot('w')))).toBe(w);
    expect(snapshot(storage)).toEqual(before);
    expect(alerts(t)).toBe('');
    expect(reportAlert(t)).toContain('Dữ liệu ván đang lỗi');
  });

  it('ca 8 (184806 R2, 091927): storage full: no key changes and the toast says what to free; "Thử lưu lại" then writes, and only then retires the parent', () => {
    const { storage, t, w, before } = continueW();
    const setItem = storage.setItem;
    storage.setItem = (key, value) => {
      if (key.startsWith(LINE_PREFIX)) throw new DOMException('full', 'QuotaExceededError');
      setItem(key, value);
    };
    t.shell.state!.phase = 'report';
    endDay(t.shell, 5);
    t.shell.update();
    expect(snapshot(storage)).toEqual(before);
    expect(storage.getItem(saveKey(lineSlot('w')))).toBe(w);
    expect(alerts(t)).toBe('');
    expect(reportAlert(t)).toContain(QUOTA_SAVE);
    storage.setItem = setItem;
    t.shell.report.el.querySelector<HTMLButtonElement>('[data-action="retry-save"]')!.click();
    expect(read(storage, ownKey(t))).toMatchObject({ shopName: 'Quán W', day: 5 });
    expect(storage.getItem(saveKey(lineSlot('w')))).toBeNull();
  });

  it('ca 9 (161202): a manual save loaded and played, the tab closed, then another run saves: both lines kept, Ô lưu 3 empty', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const storage = createMemoryStorage();
    const r1 = seed(storage, lineSlot('r1'), run('Quán R', 'run-r', 10, { branchId: 'r1' }), 60_000);
    seed(storage, '2', run('Quán R', 'run-r', 3, { branchId: 'r0' }), 300_000);
    const t1 = tab(storage);
    loadFrom(t1, '2');
    endDay(t1.shell, 4);
    const r2 = ownKey(t1);
    close(t1);
    const t2 = tab(storage);
    newRun(t2.root, 'Quán Q');
    endDay(t2.shell, 1);
    expect(storage.getItem(saveKey(lineSlot('r1')))).toBe(r1);
    expect(read(storage, r2)).toMatchObject({ shopName: 'Quán R', day: 4 });
    expect(autos(storage)).toEqual(['Quán Q@1', 'Quán R@10', 'Quán R@4']);
    expect(storage.getItem(saveKey('3'))).toBeNull();
  });

  it('ca 10 (171109 P1): a new run in another tab leaves two lines of one run and a manual save byte for byte', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const storage = createMemoryStorage();
    seed(storage, lineSlot('a'), run('Quán R', 'run-r', 5, { branchId: 'a' }), 120_000);
    seed(storage, '2', run('Quán R', 'run-r', 2, { branchId: 'r0' }), 300_000);
    seed(storage, lineSlot('b'), run('Quán R', 'run-r', 6, { branchId: 'b' }), 60_000);
    const before = snapshot(storage);
    const t = tab(storage);
    newRun(t.root, 'Quán S');
    endDay(t.shell, 1);
    const after = snapshot(storage);
    for (const [key, text] of before) expect(after.get(key), key).toBe(text);
    expect(autos(storage)).toEqual(['Quán R@5', 'Quán R@6', 'Quán S@1']);
  });

  it('ca 11 (171109 P2): loading an older manual save asks nothing and leaves the other lines alone', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const storage = createMemoryStorage();
    seed(storage, '1', run('Của tôi', 'own-1', 1), 400_000);
    seed(storage, '2', run('Quán W', 'run-w', 2, { branchId: 'w0' }), 300_000);
    const wa = seed(storage, lineSlot('wa'), run('Quán W', 'run-w', 5, { branchId: 'wa', money: 555_000 }), 120_000);
    const x = seed(storage, lineSlot('x'), run('Quán X', 'run-x', 1, { branchId: 'x' }), 60_000);
    const t = tab(storage);
    loadFrom(t, '2');
    endDay(t.shell, 6);
    expect(storage.getItem(saveKey(lineSlot('wa')))).toBe(wa);
    expect(storage.getItem(saveKey(lineSlot('x')))).toBe(x);
    expect(read(storage, ownKey(t))).toMatchObject({ shopName: 'Quán W', day: 6 });
  });

  it('ca 12 (180537 #1): two tabs on Tiếp tục writing in turn, both closed, then a new run: both tabs\' lines are kept', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const storage = createMemoryStorage();
    seed(storage, lineSlot('r'), run('Quán R', 'run-r', 4, { branchId: 'r' }), 60_000);
    const a = tab(storage);
    button(a.root, 'Tiếp tục').click();
    const b = tab(storage);
    button(b.root, 'Tiếp tục').click();
    endDay(a.shell, 5);
    expect(storage.getItem(saveKey(lineSlot('r')))).toBeNull();
    endDay(b.shell, 5);
    endDay(a.shell, 6);
    endDay(a.shell, 7);
    close(a, b);
    const c = tab(storage);
    newRun(c.root, 'Quán S');
    endDay(c.shell, 1);
    expect(autos(storage)).toEqual(['Quán R@5', 'Quán R@7', 'Quán S@1']);
  });

  it('ca 13 (180537 #2): the autosave a line opened changed since (another tab played on): it is not retired', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const storage = createMemoryStorage();
    seed(storage, lineSlot('b1'), run('Quán B', 'run-b', 8, { branchId: 'b1' }), 60_000);
    const t = tab(storage);
    loadFrom(t, lineSlot('b1'));
    // The tab that plays b1 writes day 9 after this tab opened day 8.
    const day9 = seed(storage, lineSlot('b1'), run('Quán B', 'run-b', 9, { branchId: 'b1' }), 0);
    endDay(t.shell, 9);
    expect(storage.getItem(saveKey(lineSlot('b1')))).toBe(day9);
    expect(read(storage, ownKey(t))).toMatchObject({ shopName: 'Quán B', day: 9 });
  });

  /** Ô lưu 1 = the player's save of R at 5/09:00 (newest); L:r = the end of day 4 of R. */
  function reloadSetup(): { storage: StorageLike; r: string; slot1: string } {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const storage = createMemoryStorage();
    const r = seed(storage, lineSlot('r'), run('Quán R', 'run-r', 4, { branchId: 'r', minute: 22 * 60 }), 300_000);
    const slot1 = seed(storage, '1', run('Quán R', 'run-r', 5, { branchId: 'r', minute: 9 * 60 }), 60_000);
    return { storage, r, slot1 };
  }

  it('ca 14 (180537): play on, then load Ô lưu 1 again: nothing copied, nothing asked, never held; L:r has no parent and stays', () => {
    const { storage, r, slot1 } = reloadSetup();
    const t = tab(storage);
    loadFrom(t, '1');
    endDay(t.shell, 5);
    const first = ownKey(t);
    quit(t);
    loadFrom(t, '1');
    endDay(t.shell, 5);
    expect(storage.getItem(saveKey(lineSlot('r')))).toBe(r);
    expect(storage.getItem(saveKey('1'))).toBe(slot1);
    expect(lineKeys(storage)).toEqual([first, ownKey(t), saveKey(lineSlot('r'))].sort());
    expect(alerts(t)).toBe('');
  });

  it('ca 14 variant: Ô lưu 1–3 full, Tiếp tục opens Ô lưu 1: it autosaves into a new key at once', () => {
    const { storage, r } = reloadSetup();
    seed(storage, '2', run('Của tôi 2', 'own-2', 1), 200_000);
    seed(storage, '3', run('Của tôi 3', 'own-3', 1), 190_000);
    const slots = manual(storage);
    const t = tab(storage);
    button(t.root, 'Tiếp tục').click();
    expect(t.shell.state!.minute).toBe(9 * 60);
    endDay(t.shell, 5);
    expect(read(storage, ownKey(t))).toMatchObject({ shopName: 'Quán R', day: 5 });
    expect(storage.getItem(saveKey(lineSlot('r')))).toBe(r);
    expect(manual(storage)).toEqual(slots);
    expect(alerts(t)).toBe('');
  });

  it('ca 15 (180537): two lines of one run in two tabs, the one behind keeps writing: never held, each its own key', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const storage = createMemoryStorage();
    seed(storage, lineSlot('r'), run('Quán R', 'run-r', 4, { branchId: 'r' }), 60_000);
    const a = tab(storage);
    button(a.root, 'Tiếp tục').click();
    const b = tab(storage);
    button(b.root, 'Tiếp tục').click();
    for (let i = 0; i < 4; i++) {
      endDay(b.shell, 6 + 2 * i);
      endDay(a.shell, 5 + i);
    }
    expect(read(storage, ownKey(a))).toMatchObject({ day: 8 });
    expect(read(storage, ownKey(b))).toMatchObject({ day: 12 });
    expect(lineKeys(storage)).toEqual([ownKey(a), ownKey(b)].sort());
    expect(alerts(a) + alerts(b)).toBe('');
  });

  it('ca 16 (182702): a manual save at the same day and minute as an autosave but with more bought: loading it keeps the autosave', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const storage = createMemoryStorage();
    const r = seed(storage, lineSlot('r'), run('Quán R', 'run-r', 5, { branchId: 'r', minute: 9 * 60 }), 120_000);
    seed(storage, '1', run('Quán R', 'run-r', 5, { branchId: 'r', minute: 9 * 60, money: 1_234_000 }), 60_000);
    const t = tab(storage);
    loadFrom(t, '1');
    endDay(t.shell, 5);
    expect(storage.getItem(saveKey(lineSlot('r')))).toBe(r);
  });

  it('ca 17 (182702 LINEAGE_MAX): Tiếp tục → write → leave, 40 times: always exactly one key, Ô lưu 1–3 empty', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const storage = createMemoryStorage();
    seed(storage, lineSlot('r'), run('Quán R', 'run-r', 1, { branchId: 'r' }), 60_000);
    const t = tab(storage);
    for (let i = 0; i < 40; i++) {
      button(t.root, 'Tiếp tục').click();
      endDay(t.shell, 2 + i);
      quit(t);
      expect(lineKeys(storage), `round ${i}`).toHaveLength(1);
    }
    expect(autos(storage)).toEqual(['Quán R@41']);
    expect(manual(storage)).toEqual([null, null, null]);
  });

  it('ca 20 (091927): storage that cannot be read: no setItem and no removeItem at all, and a storage toast', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const storage = createMemoryStorage();
    const t = tab(storage);
    newRun(t.root, 'Quán Đọc');
    const writes: string[] = [];
    const getItem = vi.spyOn(storage, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    vi.spyOn(storage, 'setItem').mockImplementation((k) => void writes.push(`set ${k}`));
    vi.spyOn(storage, 'removeItem').mockImplementation((k) => void writes.push(`remove ${k}`));
    endDay(t.shell, 1);
    expect(getItem).toHaveBeenCalled();
    expect(writes.filter((w) => w.includes(PREFIX))).toEqual([]);
    expect(alerts(t)).toBe('');
    expect(reportAlert(t)).toContain('Bộ nhớ trình duyệt');
  });

  it('ca 23: Chơi lại twice from the week summary, then the end of day 1: another tab\'s line stays, a new key is added', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const storage = createMemoryStorage();
    const x = seed(storage, lineSlot('x'), run('Quán X', 'run-x', 3, { branchId: 'x' }), 60_000);
    const t = tab(storage);
    const done = createNewGame('Hết Tuần', 'normal', 7);
    done.day = WEEK_LENGTH;
    done.phase = 'report';
    done.week!.result = scoreWeek(done)!;
    t.shell.startGame(done);
    t.shell.report.el.querySelector<HTMLButtonElement>('.rpt-foot .btn-primary')!.click();
    expect(t.shell.screen).toBe('weekEnd');
    const replay = t.root.querySelector<HTMLButtonElement>('.ui-screen:not([hidden]) [data-action="replay"]')!;
    replay.click();
    replay.click();
    expect(t.shell.state!.day).toBe(1);
    endDay(t.shell, 1);
    expect(storage.getItem(saveKey(lineSlot('x')))).toBe(x);
    expect(autos(storage)).toEqual(['Hết Tuần@1', 'Quán X@3']);
  });

  it('ca 28: the parent stays when the line\'s first write fails; the next good write retires it while its bytes still match', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const storage = createMemoryStorage();
    const p = seed(storage, lineSlot('p'), run('Quán P', 'run-p', 3, { branchId: 'p' }), 60_000);
    const t = tab(storage);
    button(t.root, 'Tiếp tục').click();
    const money = t.shell.state!.money;
    t.shell.state!.money = Number.NaN;
    endDay(t.shell, 3);
    expect(storage.getItem(saveKey(lineSlot('p')))).toBe(p);
    t.shell.state!.money = money;
    endDay(t.shell, 4);
    expect(storage.getItem(saveKey(lineSlot('p')))).toBeNull();
    expect(autos(storage)).toEqual(['Quán P@4']);
  });

  it('a parent changed between opening and the first write (the bytes opened are the ones compared) is kept', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const storage = createMemoryStorage();
    const opened = seed(storage, lineSlot('p'), run('Quán P', 'run-p', 3, { branchId: 'p' }), 60_000);
    const t = tab(storage);
    const state = JSON.parse(opened).state as GameState;
    // Another tab writes p between this tab reading it and starting it.
    const newer = seed(storage, lineSlot('p'), run('Quán P', 'run-p', 4, { branchId: 'p' }), 0);
    t.shell.startGame(state, lineSlot('p'), opened);
    endDay(t.shell, 4);
    expect(storage.getItem(saveKey(lineSlot('p')))).toBe(newer);
  });

  it('a game opened from Ô lưu 1–3 never removes that slot', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const storage = createMemoryStorage();
    const own = seed(storage, '1', run('Của tôi', 'own-1', 3), 60_000);
    const t = tab(storage);
    button(t.root, 'Tiếp tục').click();
    endDay(t.shell, 4);
    quit(t);
    expect(storage.getItem(saveKey('1'))).toBe(own);
  });

  it('the older builds\' shared autosave, if it could not be moved, is listed, opened, and retired by the first write', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const storage = createMemoryStorage();
    const text = seed(storage, '1', run('Quán Cũ', 'run-c', 6), 60_000);
    storage.removeItem(saveKey('1'));
    // migrateLayout cannot write line keys this time (ca 27).
    const setItem = storage.setItem;
    storage.setItem = (key, value) => {
      if (key.startsWith(LINE_PREFIX)) throw new Error('quota');
      setItem(key, value);
    };
    setItem(saveKey(LEGACY_AUTO), text);
    const t = tab(storage);
    storage.setItem = setItem;
    expect(storage.getItem(saveKey(LEGACY_AUTO))).toBe(text);
    loadFrom(t, LEGACY_AUTO);
    endDay(t.shell, 7);
    expect(storage.getItem(saveKey(LEGACY_AUTO))).toBeNull();
    expect(autos(storage)).toEqual(['Quán Cũ@7']);
  });

  it('ca 25: Tải game lists an autosave that does not load as Hỏng, with Xoá', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const storage = createMemoryStorage();
    storage.setItem(saveKey(LEGACY_AUTO), '{"version":999,');
    const t = tab(storage);
    expect(storage.getItem(saveKey(LEGACY_AUTO))).toBeNull();
    const [key] = lineKeys(storage);
    expect(storage.getItem(key!)).toBe('{"version":999,');
    button(t.root, 'Tải game').click();
    const item = t.root.querySelector<HTMLElement>(`[data-slot="${key!.slice(PREFIX.length)}"]`)!;
    expect(item.textContent).toContain('Hỏng');
    button(item, 'Xoá').click();
    button(item, 'Xoá vĩnh viễn').click();
    expect(lineKeys(storage)).toEqual([]);
  });

});

/** Tạm dừng's "Lưu vào Ô lưu N" button. */
const saveButton = (t: Tab, slot: string): HTMLButtonElement => t.root.querySelector<HTMLButtonElement>(`.ui-screen:not([hidden]) [data-save-slot="${slot}"]`)!;
/** The "Ghi đè?" box on Tạm dừng, or null. */
const askBox = (t: Tab): HTMLElement | null => t.root.querySelector<HTMLElement>('.ui-screen:not([hidden]) .w-pause .confirm');
const pauseStatus = (t: Tab): string => t.root.querySelector('.ui-screen:not([hidden]) .w-pause .status-line')!.textContent ?? '';

/** Pause (if not yet) and press Ô lưu `slot`. */
function pressSlot(t: Tab, slot: string): void {
  if (t.shell.screen !== 'pause') t.shell.openPause();
  saveButton(t, slot).click();
}

describe('ca 22: Lưu vào Ô lưu N over a game this line never wrote there asks first, naming it', () => {
  it('names the game and day; Huỷ keeps the bytes; Ghi đè writes; the slot this line just wrote saves at once', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const storage = createMemoryStorage();
    const q = seed(storage, '2', run('Quán Q', 'run-q', 4), 60_000);
    const t = tab(storage);
    newRun(t.root, 'Quán R');
    pressSlot(t, '2');
    expect(askBox(t)!.textContent).toContain('Ô lưu 2 đang giữ ván Quán Q (ngày 4). Ghi đè?');
    expect(storage.getItem(saveKey('2'))).toBe(q);
    expect(pauseStatus(t)).toBe('');
    button(askBox(t)!, 'Huỷ').click();
    expect(askBox(t)).toBeNull();
    expect(storage.getItem(saveKey('2'))).toBe(q);
    expect(document.activeElement).toBe(saveButton(t, '2'));
    // Asked again on the next press, then written.
    pressSlot(t, '2');
    expect(askBox(t)!.textContent).toContain('Quán Q (ngày 4)');
    button(askBox(t)!, 'Ghi đè').click();
    expect(askBox(t)).toBeNull();
    expect(read(storage, saveKey('2'))).toMatchObject({ shopName: 'Quán R', day: 1 });
    expect(pauseStatus(t)).toContain('Đã lưu vào Ô lưu 2');
    expect(document.activeElement).toBe(saveButton(t, '2'));
    // The slot this line wrote: no question, a later moment written.
    t.shell.state!.day = 2;
    vi.setSystemTime(Date.now() + 60_000);
    pressSlot(t, '2');
    expect(askBox(t)).toBeNull();
    expect(read(storage, saveKey('2'))).toMatchObject({ shopName: 'Quán R', day: 2 });
    // Empty slots save at once too.
    pressSlot(t, '3');
    expect(askBox(t)).toBeNull();
    expect(read(storage, saveKey('3'))).toMatchObject({ shopName: 'Quán R' });
  });

  it('a slot that does not load, or storage that cannot be read, is asked about too', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const storage = createMemoryStorage();
    storage.setItem(saveKey('3'), '{"version":999,');
    const t = tab(storage);
    newRun(t.root, 'Quán R');
    pressSlot(t, '3');
    expect(askBox(t)!.textContent).toContain('Ô lưu 3 đang giữ một bản lưu không đọc được. Ghi đè?');
    button(askBox(t)!, 'Ghi đè').click();
    expect(read(storage, saveKey('3'))).toMatchObject({ shopName: 'Quán R' });
    // getItem throws for Ô lưu 1: not taken for empty.
    const getItem = storage.getItem;
    storage.getItem = (key) => {
      if (key === saveKey('1')) throw new Error('blocked');
      return getItem(key);
    };
    pressSlot(t, '1');
    expect(askBox(t)!.textContent).toContain('Ô lưu 1 đang giữ một bản lưu không đọc được');
    button(askBox(t)!, 'Huỷ').click();
    storage.getItem = getItem;
    expect(storage.getItem(saveKey('1'))).toBeNull();
  });

  it('a slot another tab wrote after this line names that game', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const storage = createMemoryStorage();
    const a = tab(storage);
    newRun(a.root, 'Quán A');
    pressSlot(a, '2');
    expect(askBox(a)).toBeNull();
    const b = tab(storage);
    newRun(b.root, 'Quán B');
    b.shell.state!.day = 3;
    pressSlot(b, '2');
    expect(askBox(b)!.textContent).toContain('Ô lưu 2 đang giữ ván Quán A (ngày 1)');
    button(askBox(b)!, 'Ghi đè').click();
    const bBytes = storage.getItem(saveKey('2'));
    expect(pauseStatus(a)).toContain('Đã lưu vào Ô lưu 2');
    pressSlot(a, '2');
    expect(askBox(a)!.textContent).toContain('Ô lưu 2 đang giữ ván Quán B (ngày 3)');
    // The last "Đã lưu" is not left beside the question.
    expect(pauseStatus(a)).toBe('');
    expect(storage.getItem(saveKey('2'))).toBe(bBytes);
  });

  it('Ghi đè after another tab saved there while asking names the new game, and writes nothing', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const storage = createMemoryStorage();
    seed(storage, '2', run('Quán Q', 'run-q', 4), 60_000);
    const a = tab(storage);
    newRun(a.root, 'Quán A');
    pressSlot(a, '2');
    expect(askBox(a)!.textContent).toContain('Quán Q (ngày 4)');
    const b = tab(storage);
    newRun(b.root, 'Quán B');
    pressSlot(b, '2');
    button(askBox(b)!, 'Ghi đè').click();
    const bBytes = storage.getItem(saveKey('2'));
    expect(read(storage, saveKey('2'))).toMatchObject({ shopName: 'Quán B' });
    button(askBox(a)!, 'Ghi đè').click();
    expect(askBox(a)!.textContent).toContain('Ô lưu 2 đang giữ ván Quán B (ngày 1)');
    expect(storage.getItem(saveKey('2'))).toBe(bBytes);
    expect(document.activeElement).toBe(button(askBox(a)!, 'Huỷ'));
    button(askBox(a)!, 'Ghi đè').click();
    expect(read(storage, saveKey('2'))).toMatchObject({ shopName: 'Quán A' });
  });

  it('Ghi đè after the slot changed while asking, even to the same name and day, asks again', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const storage = createMemoryStorage();
    seed(storage, '2', run('Quán Q', 'run-q', 4), 60_000);
    const a = tab(storage);
    newRun(a.root, 'Quán A');
    pressSlot(a, '2');
    const changed = seed(storage, '2', run('Quán Q', 'run-q', 4, { money: 777_000 }), 30_000);
    button(askBox(a)!, 'Ghi đè').click();
    expect(askBox(a)!.textContent).toContain('Quán Q (ngày 4)');
    expect(storage.getItem(saveKey('2'))).toBe(changed);
  });

  it('a slot emptied while asking (Xoá in another tab) is written at once on Ghi đè', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const storage = createMemoryStorage();
    seed(storage, '2', run('Quán Q', 'run-q', 4), 60_000);
    const a = tab(storage);
    newRun(a.root, 'Quán A');
    pressSlot(a, '2');
    storage.removeItem(saveKey('2'));
    button(askBox(a)!, 'Ghi đè').click();
    expect(askBox(a)).toBeNull();
    expect(read(storage, saveKey('2'))).toMatchObject({ shopName: 'Quán A' });
  });

  it('Ghi đè on a full storage keeps the old game, says so, and asks again next time', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const storage = createMemoryStorage();
    const q = seed(storage, '2', run('Quán Q', 'run-q', 4), 60_000);
    const a = tab(storage);
    newRun(a.root, 'Quán A');
    pressSlot(a, '2');
    const setItem = storage.setItem;
    storage.setItem = (key, value) => {
      if (key === saveKey('2')) throw new DOMException('full', 'QuotaExceededError');
      setItem(key, value);
    };
    button(askBox(a)!, 'Ghi đè').click();
    storage.setItem = setItem;
    expect(storage.getItem(saveKey('2'))).toBe(q);
    expect(askBox(a)).toBeNull();
    expect(pauseStatus(a)).toContain('Không lưu được');
    saveButton(a, '2').click();
    expect(askBox(a)!.textContent).toContain('Quán Q (ngày 4)');
  });

  it('a new line in the same tab (Ván mới, or loading Ô lưu N) is asked about the slot the last line wrote', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const storage = createMemoryStorage();
    const t = tab(storage);
    newRun(t.root, 'Quán A');
    pressSlot(t, '1');
    expect(askBox(t)).toBeNull();
    button(t.root, 'Về màn hình chính').click();
    newRun(t.root, 'Quán Mới');
    pressSlot(t, '1');
    expect(askBox(t)!.textContent).toContain('Ô lưu 1 đang giữ ván Quán A (ngày 1)');
    button(askBox(t)!, 'Huỷ').click();
    button(t.root, 'Về màn hình chính').click();
    // Loaded from Ô lưu 1: a new line too, asked once, then its own.
    loadFrom(t, '1');
    pressSlot(t, '1');
    expect(askBox(t)!.textContent).toContain('Ô lưu 1 đang giữ ván Quán A (ngày 1)');
    button(askBox(t)!, 'Ghi đè').click();
    pressSlot(t, '1');
    expect(askBox(t)).toBeNull();
  });

  it('closing Tạm dừng while asking drops the question and keeps the slot', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const storage = createMemoryStorage();
    const q = seed(storage, '2', run('Quán Q', 'run-q', 4), 60_000);
    const t = tab(storage);
    newRun(t.root, 'Quán R');
    pressSlot(t, '2');
    expect(askBox(t)).not.toBeNull();
    button(t.root, 'Tiếp tục').click();
    t.shell.openPause();
    expect(askBox(t)).toBeNull();
    expect(saveButton(t, '2')).not.toBeNull();
    expect(storage.getItem(saveKey('2'))).toBe(q);
  });
});

describe('autosave on leaving the tab with storage full (#120, saveOnLeave)', () => {
  it('the toast says what to free, without any day ending', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const storage = createMemoryStorage();
    const t = tab(storage);
    newRun(t.root, 'Quán Đầy');
    const setItem = storage.setItem;
    storage.setItem = (key, value) => {
      if (key.startsWith(LINE_PREFIX)) throw new DOMException('full', 'QuotaExceededError');
      setItem(key, value);
    };
    expect(alerts(t)).toBe('');
    switchAway(t, [t]);
    expect(lineKeys(storage)).toEqual([]);
    expect(alerts(t)).toContain('Không tự lưu được');
    expect(alerts(t)).toContain(QUOTA_SAVE);
  });
});

describe('Tải game lists every autosave', () => {
  it('newest first, each with Xoá, then Ô lưu 1–3; no load confirm and no rescue note', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const storage = createMemoryStorage();
    seed(storage, lineSlot('old'), run('Quán Cũ', 'run-o', 2, { branchId: 'old' }), 300_000);
    seed(storage, lineSlot('new'), run('Quán Mới', 'run-n', 4, { branchId: 'new' }), 60_000);
    seed(storage, lineSlot('mid'), run('Quán Giữa', 'run-m', 3, { branchId: 'mid' }), 120_000);
    seed(storage, '2', run('Của tôi', 'own-2', 1), 30_000);
    const t = tab(storage);
    button(t.root, 'Tải game').click();
    const items = [...t.root.querySelectorAll<HTMLElement>('.ui-screen:not([hidden]) [data-slot]')];
    expect(items.map((i) => i.dataset.slot)).toEqual(['line:new', 'line:mid', 'line:old', '1', '2', '3']);
    for (const item of items.slice(0, 3)) {
      expect(item.textContent).toContain('Tự lưu');
      button(item, 'Xoá');
    }
    expect(t.root.querySelector('[data-rescue], [data-autosave-warning]')).toBeNull();
    button(items[1]!, 'Xoá').click();
    button(items[1]!, 'Xoá vĩnh viễn').click();
    expect(autos(storage)).toEqual(['Quán Cũ@2', 'Quán Mới@4']);
  });

  it('Ván mới shows no autosave warning, however full Ô lưu 1–3 are', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const storage = createMemoryStorage();
    for (const s of MANUAL_SLOTS) seed(storage, s, run(`Của tôi ${s}`, `own-${s}`, 1), 100_000);
    seed(storage, lineSlot('x'), run('Quán X', 'run-x', 9, { branchId: 'x' }), 60_000);
    const t = tab(storage);
    button(t.root, 'Ván mới').click();
    expect(t.root.querySelector('[data-autosave-warning]')).toBeNull();
    expect(t.root.querySelector('.ui-screen:not([hidden])')?.textContent).not.toContain('ghi đè');
  });
});

describe('#84 Về màn hình chính from pause', () => {
  it('ca 21: autosaves mid-day first, so Tiếp tục returns to the same moment', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const storage = createMemoryStorage();
    const t = tab(storage);
    newRun(t.root, 'Quit Test');
    const hire = t.shell.state!.candidates[0]!;
    expect(t.shell.dispatch({ type: 'hire_staff', candidateId: hire.id, role: hire.role })).toBe(true);
    expect(t.shell.dispatch({ type: 'start_day' })).toBe(true);
    t.shell.handleEvents(t.shell.state!.events);
    t.shell.state!.events = [];
    playUntil(t.shell, 13 * 60);
    const at = { day: t.shell.state!.day, minute: t.shell.state!.minute, staff: t.shell.state!.staff.length, money: t.shell.state!.money };
    quit(t);
    expect(t.shell.state).toBeNull();
    button(t.root, 'Tiếp tục').click();
    const back = t.shell.state!;
    expect({ day: back.day, minute: back.minute, staff: back.staff.length, money: back.money }).toEqual(at);
  });

  it('ca 21 variant: does not save a bankrupt run', () => {
    const storage = createMemoryStorage();
    const t = tab(storage);
    newRun(t.root, 'Phá Sản');
    endDay(t.shell, 1);
    const before = snapshot(storage);
    t.shell.state!.bankrupt = true;
    t.shell.state!.day = 2;
    t.shell.openPause();
    button(t.root, 'Về màn hình chính').click();
    expect(snapshot(storage)).toEqual(before);
  });

  it('asks before leaving when the save fails; Huỷ stays, the second button leaves', () => {
    const storage = createMemoryStorage();
    const t = tab(storage);
    newRun(t.root, 'Lỗi Lưu');
    storage.setItem = () => {
      throw new Error('denied');
    };
    t.shell.openPause();
    button(t.root, 'Về màn hình chính').click();
    expect(t.shell.state).not.toBeNull();
    expect(t.shell.screen).toBe('pause');
    const box = t.root.querySelector('.ui-screen:not([hidden]) .confirm')!;
    expect(box.textContent).toContain('Chưa lưu được');
    button(box, 'Huỷ').click();
    expect(t.shell.screen).toBe('pause');
    expect(t.root.querySelector('.ui-screen:not([hidden]) .confirm')).toBeNull();
    button(t.root, 'Về màn hình chính').click();
    button(t.root.querySelector('.ui-screen:not([hidden]) .confirm')!, 'Vẫn về').click();
    expect(t.shell.state).toBeNull();
    expect(t.shell.screen).toBe('menu');
  });

  it('with storage full, the leave question says to free room in Quán khác', () => {
    const storage = createMemoryStorage();
    const t = tab(storage);
    newRun(t.root, 'Đầy Bộ Nhớ');
    storage.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
    t.shell.openPause();
    button(t.root, 'Về màn hình chính').click();
    expect(t.root.querySelector('.ui-screen:not([hidden]) .confirm')!.textContent).toContain('xoá bớt bản trong Quán khác');
  });

  it('leaving never touches another tab\'s line', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const storage = createMemoryStorage();
    const t = tab(storage);
    newRun(t.root, 'Cuối Tuần');
    endDay(t.shell, 1);
    const other = seed(storage, lineSlot('x'), run('Quán Khác', 'run-x', 1, { branchId: 'x' }), 0);
    quit(t);
    expect(storage.getItem(saveKey(lineSlot('x')))).toBe(other);
    expect(autos(storage)).toEqual(['Cuối Tuần@1', 'Quán Khác@1']);
  });

  it('"Về màn hình chính" on the week-end screen saves the same way before leaving', () => {
    const storage = createMemoryStorage();
    const t = tab(storage);
    const done = createNewGame('Hết Tuần', 'normal', 7);
    done.day = WEEK_LENGTH;
    done.phase = 'report';
    done.week!.result = scoreWeek(done)!;
    t.shell.startGame(done);
    t.shell.report.el.querySelector<HTMLButtonElement>('.rpt-foot .btn-primary')!.click();
    expect(t.shell.screen).toBe('weekEnd');
    expect(lineKeys(storage)).toEqual([]);
    t.root.querySelector<HTMLButtonElement>('.ui-screen:not([hidden]) [data-action="menu"]')!.click();
    expect(t.shell.screen).toBe('menu');
    expect(autos(storage)).toEqual([`Hết Tuần@${WEEK_LENGTH}`]);
  });
});

describe('#85 storage that does not last', () => {
  const volatile = (): StorageLike => createMemoryStorage({ persistent: false });

  it('the report footer and the toast do not say the day was saved', () => {
    const t = tab(volatile());
    newRun(t.root, 'Riêng Tư');
    expect(t.shell.dispatch({ type: 'start_day' })).toBe(true);
    for (let i = 0; i < 2000 && t.shell.state!.phase !== 'report'; i++) {
      step(t.shell.state!, 1);
      t.shell.handleEvents(t.shell.state!.events);
      t.shell.state!.events = [];
    }
    t.shell.update();
    expect(t.shell.report.visible).toBe(true);
    expect(t.shell.report.el.textContent).not.toContain('Đã tự lưu');
    expect(t.shell.report.el.textContent).toContain('Chưa tự lưu được');
    // No "Thử lưu tay" advice: saving by hand does not last either.
    expect(toastText(t)).not.toContain('lưu tay');
  });

  it('saving into a slot by hand says it was not saved', () => {
    const t = tab(volatile());
    newRun(t.root, 'Riêng Tư');
    t.shell.openPause();
    t.root.querySelector<HTMLButtonElement>('.ui-screen:not([hidden]) [data-save-slot="1"]')!.click();
    const status = t.root.querySelector('.ui-screen:not([hidden]) .status-line')!.textContent ?? '';
    expect(status).not.toContain('Đã lưu vào');
    expect(status).toContain('Không lưu được');
    // The slot holds this line, if only in memory: pressing again asks nothing (ca 22).
    t.root.querySelector<HTMLButtonElement>('.ui-screen:not([hidden]) [data-save-slot="1"]')!.click();
    expect(t.root.querySelector('.ui-screen:not([hidden]) .w-pause .confirm')).toBeNull();
  });

  it('ca 18: Về màn hình chính leaves at once; Tiếp tục opens the run in this session, and day 2 still autosaves', () => {
    const storage = volatile();
    const t = tab(storage);
    newRun(t.root, 'Riêng Tư');
    endDay(t.shell, 1);
    quit(t);
    button(t.root, 'Tiếp tục').click();
    expect(t.shell.state?.shopName).toBe('Riêng Tư');
    t.shell.dispatch({ type: 'next_day' });
    endDay(t.shell, 2);
    expect(autos(storage)).toEqual(['Riêng Tư@2']);
    expect(alerts(t)).toBe('');
  });

  it('the main menu and Ván mới warn once that the run will be lost; a normal storage shows no warning', () => {
    const warn = 'Trình duyệt đang chặn bộ nhớ: ván chơi sẽ mất khi đóng tab';
    const shown = (root: HTMLElement): string =>
      [...root.querySelectorAll<HTMLElement>('.ui-screen:not([hidden]) [data-storage-warning]')].filter((el) => !el.hidden).map((el) => el.textContent).join('|');
    const blocked = tab(volatile()).root;
    expect(shown(blocked)).toBe(warn);
    button(blocked, 'Ván mới').click();
    expect(shown(blocked)).toBe(warn);
    const normal = tab(createMemoryStorage()).root;
    expect(shown(normal)).toBe('');
    // The menu foot no longer says where saves live (#179); Tải game warns instead.
    expect(normal.querySelector('.ui-screen:not([hidden])')?.textContent).not.toContain('Lưu trên trình duyệt này');
    button(normal, 'Ván mới').click();
    expect(shown(normal)).toBe('');
  });

  it('settings report that they were not saved', () => {
    expect(saveSettings({ ...DEFAULT_SETTINGS }, volatile())).toBe(false);
    expect(saveSettings({ ...DEFAULT_SETTINGS }, createMemoryStorage())).toBe(true);
  });
});

describe('#86 a run whose state went bad', () => {
  it('ca 19: a NaN money keeps the last good autosave and the manual slot, and says the data is wrong, not the storage', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const storage = createMemoryStorage();
    const r = seed(storage, lineSlot('r'), run('Quán R', 'run-r', 3, { branchId: 'r' }), 60_000);
    const own = seed(storage, '2', run('Của tôi', 'own-2', 1), 120_000);
    const t = tab(storage);
    button(t.root, 'Tiếp tục').click();
    t.shell.state!.money = Number.NaN;
    t.shell.openPause();
    t.root.querySelector<HTMLButtonElement>('.ui-screen:not([hidden]) [data-save-slot="2"]')!.click();
    expect(storage.getItem(saveKey('2'))).toBe(own);
    expect(t.root.querySelector('.ui-screen:not([hidden]) .status-line')!.textContent).toContain('Dữ liệu ván đang lỗi');
    button(t.root, 'Tiếp tục').click();
    endDay(t.shell, 4);
    expect(storage.getItem(saveKey(lineSlot('r')))).toBe(r);
    expect(lineKeys(storage)).toEqual([saveKey(lineSlot('r'))]);
    expect(alerts(t)).toBe('');
    const alert = reportAlert(t);
    expect(alert).toContain('Chưa tự lưu được ngày 4');
    expect(alert).toContain('Dữ liệu ván đang lỗi');
    expect(alert).not.toContain('Bộ nhớ trình duyệt');
  });
});
