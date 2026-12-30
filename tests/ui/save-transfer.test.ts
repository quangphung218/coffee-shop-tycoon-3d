// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SAVE_VERSION, lineSlot, saveGame, saveKey, type WritableSlot } from '../../src/save/save';
import { DEFAULT_SETTINGS } from '../../src/save/settings';
import { createMemoryStorage, type StorageLike } from '../../src/save/storage';
import { IMPORT_MAX_BYTES } from '../../src/save/transfer';
import { createNewGame } from '../../src/sim/state';
import type { GameState } from '../../src/sim/types';
import { createAnalytics, type AnalyticsEnv } from '../../src/ui/analytics';
import { saveFileName } from '../../src/ui/core/download';
import { INVALID_SAVE } from '../../src/ui/screens/game';
import { createLoadGame } from '../../src/ui/screens/loadGame';
import { createShell, type Shell } from '../../src/ui/screens/shell';
import { menuButton } from './menuButton';

// #130 on Tải game: "Xuất file" on every entry that loads, "Nhập file" into Ô lưu 1–3.

const T0 = 1_800_000_000_000;

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function game(name: string, day: number, extra: Partial<GameState> = {}): GameState {
  const s = createNewGame(name, 'normal', 5);
  Object.assign(s, { runId: `run-${name}`, day, ...extra });
  return s;
}

function seed(storage: StorageLike, slot: WritableSlot, state: GameState, at = T0 - 60_000): string {
  const r = saveGame(state, slot, storage, at);
  if (!r.ok) throw new Error(r.error.message);
  return storage.getItem(saveKey(slot))!;
}

/** Every key of the storage and its bytes. */
function snapshot(storage: StorageLike): Map<string, string> {
  const out = new Map<string, string>();
  for (let i = 0; i < storage.length; i++) out.set(storage.key(i)!, storage.getItem(storage.key(i)!)!);
  return out;
}

function open(storage: StorageLike) {
  const onLoaded = vi.fn();
  const screen = createLoadGame(storage, { onLoaded, onBack: vi.fn() });
  document.body.append(screen.el);
  screen.el.hidden = false;
  screen.onShow?.();
  return { screen, el: screen.el, onLoaded };
}

const q = <T extends HTMLElement = HTMLElement>(root: ParentNode, sel: string): T | null => root.querySelector<T>(sel);
function button(root: ParentNode, text: string): HTMLButtonElement {
  const b = menuButton(root, text) ?? [...root.querySelectorAll<HTMLButtonElement>('button')].find((x) => x.textContent?.includes(text) && !x.closest('[hidden]'));
  if (!b) throw new Error(`no button "${text}"`);
  return b;
}
const importGroup = (root: ParentNode): HTMLElement => q(root, '[data-group="import"]')!;
const fileInput = (root: ParentNode): HTMLInputElement => q<HTMLInputElement>(importGroup(root), 'input[type="file"]')!;
const importStatus = (root: ParentNode): HTMLElement => q(importGroup(root), '.status-line')!;
/** The line under a slot that says what the import did (UX-608). */
const slotNote = (root: ParentNode, slot: string): HTMLElement | null => q(root, `[data-slot="${slot}"] [data-note="import"]`);
const pick = (root: ParentNode, slot: string): HTMLButtonElement => q<HTMLButtonElement>(importGroup(root), `[data-import-slot="${slot}"]`)!;
const askBox = (root: ParentNode): HTMLElement | null => q(importGroup(root), '.confirm');

/** A picked file: its size, and text() resolving when the test says (or at once). */
function fakeFile(text: string, size = text.length) {
  let resolve!: (t: string) => void;
  let reject!: (e: unknown) => void;
  const done = new Promise<string>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { file: { name: 'x.cst3d.json', size, text: () => done } as unknown as File, resolve: () => resolve(text), reject: () => reject(new Error('read')) };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

/** Picks `text` as the file and waits for it to be read. */
async function choose(root: ParentNode, text: string, size?: number): Promise<void> {
  const f = fakeFile(text, size);
  const input = fileInput(root);
  Object.defineProperty(input, 'files', { value: [f.file], configurable: true });
  input.dispatchEvent(new Event('change'));
  f.resolve();
  await flush();
}

function fileOf(state: GameState, extra: Record<string, unknown> = {}): string {
  return JSON.stringify({ version: SAVE_VERSION, savedAt: T0 - 3_600_000, analyticsConsent: 'unasked', state: { ...state, events: [] }, ...extra });
}

describe('#130 Xuất file', () => {
  it('names the file after the shop (no accents), the day and the save date', () => {
    const at = new Date(2026, 11, 9, 10).getTime();
    expect(saveFileName({ shopName: 'Cà Phê Đêm!', day: 12, savedAt: at })).toBe('coffee-shop-ca-phe-dem-day12-20261209.cst3d.json');
    expect(saveFileName({ shopName: '***', day: 1, savedAt: 0 }, at)).toBe('coffee-shop-quan-day1-20261209.cst3d.json');
  });

  it('is on every entry that loads (autosaves and Ô lưu), named for screen readers; not on empty or broken ones', () => {
    const storage = createMemoryStorage();
    seed(storage, lineSlot('a'), game('Quán A', 3));
    seed(storage, '1', game('Quán Một', 9));
    storage.setItem(saveKey('3'), '{not json');
    const { el } = open(storage);
    const names = [...el.querySelectorAll('[data-action="export"]')].map((b) => b.getAttribute('aria-label'));
    expect(names).toEqual(['Xuất file Quán A, ngày 3, tự lưu', 'Xuất file Quán Một, ngày 9, Ô lưu 1']);
    for (const b of el.querySelectorAll<HTMLButtonElement>('[data-action="export"]')) expect(b.textContent).toContain('Xuất file');
    // The first primary button (Tải) still takes the focus when the screen opens.
    expect(q(el, '[data-slot="line:a"] .btn-primary')!.textContent).toContain('Tải');
  });

  it('downloads the slot bytes as they are at the click, not when the list was drawn', async () => {
    const storage = createMemoryStorage();
    seed(storage, '1', game('Quán Một', 9));
    const { el } = open(storage);
    // Another tab saves a later moment into Ô lưu 1 after the list was drawn.
    const later = seed(storage, '1', game('Quán Một', 10), T0);
    const blobs: Blob[] = [];
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });
    const { createObjectURL, revokeObjectURL } = URL;
    URL.createObjectURL = vi.fn((b: Blob) => (blobs.push(b), 'blob:save'));
    URL.revokeObjectURL = vi.fn();
    try {
      q<HTMLButtonElement>(el, '[data-slot="1"] [data-action="export"]')!.click();
    } finally {
      URL.createObjectURL = createObjectURL;
      URL.revokeObjectURL = revokeObjectURL;
    }
    expect(blobs).toHaveLength(1);
    expect(await blobs[0]!.text()).toBe(later);
    expect(names[0]).toMatch(/^coffee-shop-quan-mot-day10-\d{8}\.cst3d\.json$/);
    expect(q(el, '[data-note="export"]')).toBeNull();
  });

  it('says so in the entry when the browser has no blob URLs, and changes nothing', () => {
    const storage = createMemoryStorage();
    seed(storage, '2', game('Quán Hai', 4));
    const before = snapshot(storage);
    const { el } = open(storage);
    const { createObjectURL } = URL;
    (URL as { createObjectURL?: unknown }).createObjectURL = undefined;
    try {
      q<HTMLButtonElement>(el, '[data-slot="2"] [data-action="export"]')!.click();
      q<HTMLButtonElement>(el, '[data-slot="2"] [data-action="export"]')!.click();
    } finally {
      URL.createObjectURL = createObjectURL;
    }
    const notes = el.querySelectorAll('[data-slot="2"] [data-note="export"]');
    expect(notes).toHaveLength(1);
    expect(notes[0]!.getAttribute('role')).toBe('alert');
    expect(notes[0]!.textContent).toContain('Không xuất được file');
    expect(snapshot(storage)).toEqual(before);
  });

  it('a slot broken after the list was drawn says why, like Tải, and downloads nothing', () => {
    const storage = createMemoryStorage();
    seed(storage, '1', game('Quán Một', 9));
    const { el } = open(storage);
    storage.setItem(saveKey('1'), '{broken');
    const create = vi.fn();
    const { createObjectURL } = URL;
    URL.createObjectURL = create;
    try {
      q<HTMLButtonElement>(el, '[data-slot="1"] [data-action="export"]')!.click();
    } finally {
      URL.createObjectURL = createObjectURL;
    }
    expect(create).not.toHaveBeenCalled();
    expect(q(el, '[data-slot="1"] [role="alert"]')!.textContent).toContain('Không mở được bản lưu');
  });
});

describe('#130 Nhập file', () => {
  it('has a labelled file input taking .json, opened by a keyboard-reachable button', () => {
    const { el } = open(createMemoryStorage());
    const input = fileInput(el);
    expect(input.accept).toBe('.json,application/json');
    const label = q(el, `label[for="${input.id}"]`);
    expect(label?.textContent).toBe('Chọn file bản lưu (.json) để nhập');
    const opener = button(importGroup(el), 'Nhập file');
    expect(opener.tagName).toBe('BUTTON');
    expect(opener.getAttribute('type')).toBe('button');
    const click = vi.spyOn(input, 'click').mockImplementation(() => {});
    opener.click();
    expect(click).toHaveBeenCalledOnce();
  });

  it('a good file asks which Ô lưu, writes an empty one at once, then lists it and focuses its Tải', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const storage = createMemoryStorage();
    seed(storage, '1', game('Quán Một', 9));
    const { el } = open(storage);
    await choose(el, fileOf(game('Quán Xa', 12)));
    expect(importGroup(el).textContent).toContain('File có ván Quán Xa (ngày 12). Ghi vào ô nào?');
    expect(document.activeElement).toBe(pick(el, '1'));
    expect(pick(el, '2').getAttribute('aria-label')).toBe('Nhập vào ô lưu 2');
    pick(el, '2').click();
    expect(askBox(el)).toBeNull();
    expect(JSON.parse(storage.getItem(saveKey('2'))!).state).toMatchObject({ shopName: 'Quán Xa', day: 12 });
    expect(q(el, '[data-slot="2"]')!.textContent).toContain('Quán Xa');
    // UX-608: said under the slot just written, where focus lands; the foot of the screen says nothing.
    expect(slotNote(el, '2')!.textContent).toContain('Đã nhập ván Quán Xa vào Ô lưu 2.');
    expect(importStatus(el).textContent).toBe('');
    expect(document.activeElement).toBe(q(el, '[data-slot="2"] [data-action="load"]'));
    // Back to the Nhập file button for the next file.
    expect(pick(el, '1')).toBeNull();
    button(importGroup(el), 'Nhập file');
  });

  const refused: [string, string, string][] = [
    ['not JSON', 'not json at all', 'File này không phải bản lưu của game. Hãy chọn file đã xuất từ game này.'],
    ['JSON that is no save', JSON.stringify({ musicVolume: 1 }), 'không phải bản lưu của game'],
    ['a newer game', JSON.stringify({ version: SAVE_VERSION + 1, savedAt: 1, state: game('Q', 1) }), 'phiên bản game mới hơn'],
    ['a broken save', JSON.stringify({ version: SAVE_VERSION, savedAt: 1, state: { ...game('Q', 1), phase: 'night' } }), 'bị hỏng hoặc thiếu thông tin'],
    // #130 review: migration threw on this one, and the screen said nothing.
    ['a v1 save with a menu of [null]', JSON.stringify({ version: 1, state: { shopName: 'x', menu: [null] } }), 'bị hỏng hoặc thiếu thông tin'],
  ];
  for (const [what, text, says] of refused) {
    it(`refuses ${what} in Vietnamese and changes no slot`, async () => {
      const storage = createMemoryStorage();
      seed(storage, '1', game('Quán Một', 9));
      seed(storage, lineSlot('a'), game('Quán A', 2));
      const before = snapshot(storage);
      const { el } = open(storage);
      await choose(el, text);
      const status = importStatus(el);
      expect(status.getAttribute('role')).toBe('alert');
      expect(status.textContent).toContain('Không nhập được.');
      expect(status.textContent).toContain(says);
      expect(pick(el, '1')).toBeNull();
      expect(document.activeElement).toBe(button(importGroup(el), 'Nhập file'));
      expect(snapshot(storage)).toEqual(before);
    });
  }

  it('refuses a file over the size limit without reading it', async () => {
    const storage = createMemoryStorage();
    const { el } = open(storage);
    const f = fakeFile(fileOf(game('Q', 1)), IMPORT_MAX_BYTES + 1);
    const text = vi.spyOn(f.file, 'text');
    Object.defineProperty(fileInput(el), 'files', { value: [f.file], configurable: true });
    fileInput(el).dispatchEvent(new Event('change'));
    await flush();
    expect(text).not.toHaveBeenCalled();
    expect(importStatus(el).textContent).toContain('File quá lớn');
    expect(storage.length).toBe(0);
  });

  it('a file the browser cannot read says so', async () => {
    const { el } = open(createMemoryStorage());
    const f = fakeFile('');
    Object.defineProperty(fileInput(el), 'files', { value: [f.file], configurable: true });
    fileInput(el).dispatchEvent(new Event('change'));
    f.reject();
    await flush();
    expect(importStatus(el).textContent).toContain('Trình duyệt không đọc được file này.');
  });

  it('shows only the last file picked when an earlier one finishes reading after it', async () => {
    const { el } = open(createMemoryStorage());
    const slow = fakeFile(fileOf(game('Quán Chậm', 2)));
    const fast = fakeFile(fileOf(game('Quán Nhanh', 3)));
    const input = fileInput(el);
    Object.defineProperty(input, 'files', { value: [slow.file], configurable: true });
    input.dispatchEvent(new Event('change'));
    Object.defineProperty(input, 'files', { value: [fast.file], configurable: true });
    input.dispatchEvent(new Event('change'));
    fast.resolve();
    await flush();
    slow.resolve();
    await flush();
    expect(importGroup(el).textContent).toContain('Quán Nhanh');
    expect(importGroup(el).textContent).not.toContain('Quán Chậm');
  });

  it('over a filled Ô lưu asks first (outside the slot entry); Huỷ keeps it; Ghi đè writes', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const storage = createMemoryStorage();
    const one = seed(storage, '1', game('Quán Một', 9));
    const { el } = open(storage);
    await choose(el, fileOf(game('Quán Xa', 12)));
    pick(el, '1').click();
    const box = askBox(el)!;
    expect(box.textContent).toContain('Ô lưu 1 đang giữ ván Quán Một (ngày 9). Ghi đè?');
    expect(box.closest('li')).toBeNull();
    expect(q(el, '[data-slot="1"] .confirm')).toBeNull();
    expect(document.activeElement).toBe(button(box, 'Huỷ'));
    button(box, 'Huỷ').click();
    expect(askBox(el)).toBeNull();
    expect(storage.getItem(saveKey('1'))).toBe(one);
    expect(document.activeElement).toBe(pick(el, '1'));
    pick(el, '1').click();
    button(askBox(el)!, 'Ghi đè').click();
    expect(JSON.parse(storage.getItem(saveKey('1'))!).state.shopName).toBe('Quán Xa');
    expect(slotNote(el, '1')!.textContent).toContain('Đã nhập ván Quán Xa vào Ô lưu 1.');
  });

  it('a slot that does not load is asked about too', async () => {
    const storage = createMemoryStorage();
    storage.setItem(saveKey('3'), '{"version":999,');
    const { el } = open(storage);
    await choose(el, fileOf(game('Quán Xa', 12)));
    pick(el, '3').click();
    expect(askBox(el)!.textContent).toContain('Ô lưu 3 đang giữ một bản lưu không đọc được. Ghi đè?');
  });

  it('Ghi đè after the slot changed while asking (same name and day, other bytes) asks again and writes nothing', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const storage = createMemoryStorage();
    seed(storage, '2', game('Quán Q', 4));
    const { el } = open(storage);
    await choose(el, fileOf(game('Quán Xa', 12)));
    pick(el, '2').click();
    // Another tab saves the same shop and day, with other bytes, into Ô lưu 2.
    const changed = seed(storage, '2', game('Quán Q', 4, { money: 777_000 }), T0 - 1_000);
    button(askBox(el)!, 'Ghi đè').click();
    expect(askBox(el)!.textContent).toContain('Ô lưu 2 đang giữ ván Quán Q (ngày 4). Ghi đè?');
    expect(storage.getItem(saveKey('2'))).toBe(changed);
    expect(document.activeElement).toBe(button(askBox(el)!, 'Huỷ'));
    // Another game there now: named anew.
    seed(storage, '2', game('Quán B', 7), T0 - 500);
    button(askBox(el)!, 'Ghi đè').click();
    expect(askBox(el)!.textContent).toContain('Quán B (ngày 7)');
    button(askBox(el)!, 'Ghi đè').click();
    expect(JSON.parse(storage.getItem(saveKey('2'))!).state.shopName).toBe('Quán Xa');
  });

  it('an empty slot filled by another tab between the list and the click is asked about', async () => {
    const storage = createMemoryStorage();
    const { el } = open(storage);
    await choose(el, fileOf(game('Quán Xa', 12)));
    const other = seed(storage, '3', game('Quán Khác', 2));
    pick(el, '3').click();
    expect(askBox(el)!.textContent).toContain('Quán Khác (ngày 2)');
    expect(storage.getItem(saveKey('3'))).toBe(other);
  });

  it('a slot emptied while asking is written on Ghi đè', async () => {
    const storage = createMemoryStorage();
    seed(storage, '2', game('Quán Q', 4));
    const { el } = open(storage);
    await choose(el, fileOf(game('Quán Xa', 12)));
    pick(el, '2').click();
    storage.removeItem(saveKey('2'));
    button(askBox(el)!, 'Ghi đè').click();
    expect(JSON.parse(storage.getItem(saveKey('2'))!).state.shopName).toBe('Quán Xa');
  });

  it('full storage: says so, keeps the slot and the slot choice', async () => {
    const storage = createMemoryStorage();
    const { el } = open(storage);
    await choose(el, fileOf(game('Quán Xa', 12)));
    storage.setItem = () => {
      throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
    };
    pick(el, '2').click();
    expect(storage.getItem(saveKey('2'))).toBeNull();
    expect(importStatus(el).textContent).toContain('Không lưu được: bộ nhớ trình duyệt đầy hoặc bị chặn.');
    expect(document.activeElement).toBe(pick(el, '2'));
  });

  it('storage that does not last (blocked browser) says the import is not kept', async () => {
    const storage = createMemoryStorage({ persistent: false });
    const { el } = open(storage);
    await choose(el, fileOf(game('Quán Xa', 12)));
    pick(el, '1').click();
    expect(slotNote(el, '1')!.getAttribute('role')).toBe('alert');
    expect(slotNote(el, '1')!.textContent).toContain('Không lưu được');
  });

  it('leaving Tải game while choosing a slot and coming back starts over', async () => {
    const { screen, el } = open(createMemoryStorage());
    await choose(el, fileOf(game('Quán Xa', 12)));
    expect(pick(el, '1')).not.toBeNull();
    screen.onShow?.();
    expect(pick(el, '1')).toBeNull();
    button(importGroup(el), 'Nhập file');
  });
});

describe('#130 in the game', () => {
  const shells: Shell[] = [];
  afterEach(() => {
    for (const s of shells.splice(0)) s.dispose();
  });

  function fakeEnv(): AnalyticsEnv {
    return {
      document: { createElement: () => ({ setAttribute() {} }), head: { appendChild() {} } } as unknown as AnalyticsEnv['document'],
      window: { goatcounter: { count: vi.fn() } },
    };
  }

  it("a file saying analytics yes does not turn on this browser's no", async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const storage = createMemoryStorage();
    const mine = game('Quán Tôi', 2);
    mine.branchId = 'mine';
    expect(saveGame(mine, lineSlot('mine'), storage, T0 - 60_000, 'no').ok).toBe(true);
    const analytics = createAnalytics(fakeEnv);
    const root = document.createElement('div');
    document.body.append(root);
    const shell = createShell({ root, storage, settings: { ...DEFAULT_SETTINGS }, seed: () => 7, analytics });
    shells.push(shell);
    expect(analytics.consent()).toBe('no');
    button(root, 'Tải game').click();
    await choose(root, fileOf(game('Quán Bạn', 30), { analyticsConsent: 'yes' }));
    pick(root, '1').click();
    q<HTMLButtonElement>(root, '[data-slot="1"] [data-action="load"]')!.click();
    expect(shell.state?.shopName).toBe('Quán Bạn');
    expect(analytics.consent()).toBe('no');
  });

  it('a game that loads the imported slot plays as a new line and leaves Ô lưu 1 as imported', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 });
    const storage = createMemoryStorage();
    const root = document.createElement('div');
    document.body.append(root);
    const shell = createShell({ root, storage, settings: { ...DEFAULT_SETTINGS }, seed: () => 7 });
    shells.push(shell);
    button(root, 'Tải game').click();
    await choose(root, fileOf(game('Quán Bạn', 30, { branchId: 'their-line' })));
    pick(root, '1').click();
    const imported = storage.getItem(saveKey('1'));
    q<HTMLButtonElement>(root, '[data-slot="1"] [data-action="load"]')!.click();
    expect(shell.state!.branchId).not.toBe('their-line');
    vi.setSystemTime(T0 + 60_000);
    shell.handleEvents([{ type: 'dayEnded', day: 30 }]);
    expect(storage.getItem(saveKey('1'))).toBe(imported);
    expect(storage.getItem(saveKey(lineSlot(shell.state!.branchId!)))).not.toBeNull();
  });

  it('Tạm dừng over a filled Ô lưu with a game a save cannot hold says why and asks nothing (shared Ghi đè check)', () => {
    const storage = createMemoryStorage();
    const one = seed(storage, '1', game('Quán Một', 9));
    const root = document.createElement('div');
    document.body.append(root);
    const shell = createShell({ root, storage, settings: { ...DEFAULT_SETTINGS }, seed: () => 7 });
    shells.push(shell);
    shell.startGame(game('Quán Chơi', 3));
    shell.state!.money = Number.NaN;
    shell.openPause();
    q<HTMLButtonElement>(root, '.w-pause [data-save-slot="1"]')!.click();
    expect(q(root, '.w-pause .confirm')).toBeNull();
    expect(q(root, '.w-pause .status-line')!.textContent).toContain(INVALID_SAVE);
    expect(storage.getItem(saveKey('1'))).toBe(one);
  });
});
