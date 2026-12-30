import { describe, expect, it } from 'vitest';

// #120: a save is written over or removed only on the paths the design lists,
// so no autosave can overwrite another game. Every `setItem` / `removeItem`
// in src (any spelling: a call, `['setItem']`, a destructured or aliased
// method, a comment) is attributed to the nearest function declared before
// it and must be in ALLOWED with its count. A new one anywhere fails here
// until it is added with the reason it cannot touch `cst3d:save:*`.

// node:fs through a dynamically named import: the project has no Node types.
const FS_MODULE = 'node:fs';
interface Dirent {
  name: string;
  isDirectory(): boolean;
}
const fs = (await import(/* @vite-ignore */ FS_MODULE)) as {
  readFileSync(path: string, encoding: 'utf8'): string;
  readdirSync(path: string, options: { withFileTypes: true }): Dirent[];
};

function tsFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const path = `${dir}/${d.name}`;
    if (d.isDirectory()) return tsFiles(path);
    return d.name.endsWith('.ts') ? [path] : [];
  });
}

interface Source {
  path: string;
  text: string;
}

/** `file#function#method` → how many times, for every setItem/removeItem in the sources. */
export function storageWrites(sources: readonly Source[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const { path, text } of sources) {
    const fns = [...text.matchAll(/\bfunction\s+(\w+)/g)].map((m) => ({ at: m.index, name: m[1]! }));
    for (const m of text.matchAll(/\b(setItem|removeItem)\b/g)) {
      const fn = fns.filter((f) => f.at < m.index).at(-1)?.name ?? '<top>';
      const key = `${path}#${fn}#${m[1]}`;
      out[key] = (out[key] ?? 0) + 1;
    }
  }
  return out;
}

/** Every allowed write, with why it may (or cannot) touch a `cst3d:save:*` key. */
const ALLOWED: Record<string, [count: number, why: string]> = {
  'src/save/save.ts#saveGame#setItem': [1, 'Lưu vào Ô N, and a line\'s own autosave through writeLine (slot: WritableSlot, never the shared auto)'],
  'src/save/save.ts#deleteSave#removeItem': [1, 'Xoá in Tải game, after "Xoá vĩnh viễn"'],
  'src/save/lines.ts#retire#removeItem': [1, 'the parent of a line, after the line wrote, while its bytes still match'],
  'src/save/lines.ts#copyBytes#setItem': [1, 'migrateLayout: the older layout copied byte for byte to a free line key'],
  'src/save/lines.ts#dropMigrated#removeItem': [1, 'migrateLayout: the source, once copied and read back, while its bytes still match'],
  'src/save/storage.ts#<top>#setItem': [1, 'StorageLike itself'],
  'src/save/storage.ts#<top>#removeItem': [1, 'StorageLike itself'],
  'src/save/storage.ts#createMemoryStorage#setItem': [1, 'the in-memory StorageLike'],
  'src/save/storage.ts#createMemoryStorage#removeItem': [1, 'the in-memory StorageLike'],
  'src/save/settings.ts#saveSettings#setItem': [1, 'cst3d:settings only'],
  'src/save/returnMark.ts#<top>#setItem': [1, 'the type of sessionStorage'],
  'src/save/returnMark.ts#<top>#removeItem': [1, 'the type of sessionStorage'],
  'src/save/returnMark.ts#leaveMark#setItem': [1, 'cst3d:return in sessionStorage only'],
  'src/save/returnMark.ts#takeMark#removeItem': [1, 'cst3d:return in sessionStorage only'],
  'src/save/returnMark.ts#leaveDraft#setItem': [1, 'cst3d:draft in sessionStorage only'],
  'src/save/returnMark.ts#takeDraft#removeItem': [1, 'cst3d:draft in sessionStorage only'],
  'src/save/playlog.ts#appendPlayLog#setItem': [1, 'cst3d:playlog only'],
  'src/save/playlog.ts#clearPlayLog#removeItem': [1, 'cst3d:playlog only'],
  'src/ui/screens/game.ts#hintSpeed#setItem': [1, 'cst3d:hint:speed only'],
  'src/ui/hud/hireTip.ts#remember#setItem': [1, 'cst3d:hint:hire only'],
  'src/ui/hud/serveHints.ts#hide#setItem': [1, 'cst3d:hint:serve only'],
};

const allowedCounts = (): Record<string, number> => Object.fromEntries(Object.entries(ALLOWED).map(([k, [n]]) => [k, n]));

const sources = (): Source[] => tsFiles('src').map((path) => ({ path, text: fs.readFileSync(path, 'utf8') }));

/** The code of a TS source without its // and /* comments; string literals stay (their quotes are tracked). */
export function stripComments(text: string): string {
  let out = '';
  let i = 0;
  while (i < text.length) {
    const c = text[i]!;
    if (c === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') i++;
    } else if (c === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      i = end < 0 ? text.length : end + 2;
      out += ' ';
    } else if (c === "'" || c === '"' || c === '`') {
      let j = i + 1;
      while (j < text.length && text[j] !== c) j += text[j] === '\\' ? 2 : 1;
      out += text.slice(i, j + 1);
      i = j + 1;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

/** `file#function#token` → how many times `pattern` (one capture group) matches the code, by the nearest function declared before it. */
function tokensByFunction(sources: readonly Source[], pattern: RegExp): Record<string, number> {
  const out: Record<string, number> = {};
  for (const { path, text } of sources) {
    const code = stripComments(text);
    const fns = [...code.matchAll(/\bfunction\s+(\w+)/g)].map((m) => ({ at: m.index, name: m[1]! }));
    for (const m of code.matchAll(pattern)) {
      const fn = fns.filter((f) => f.at < m.index).at(-1)?.name ?? '<top>';
      const key = `${path}#${fn}#${m[1]}`;
      out[key] = (out[key] ?? 0) + 1;
    }
  }
  return out;
}

/**
 * Every use of saveGame / deleteSave in src, a call or an import (their own
 * declarations left out): each writes or removes a whole save key, so a new
 * caller must be listed here with the slot it may touch.
 */
export function saveCalls(sources: readonly Source[]): Record<string, number> {
  return tokensByFunction(sources, /(?<!\bfunction\s+)\b(saveGame|deleteSave)\b/g);
}

/** Every mention of the browser stores in src's code: only StorageLike reaches them, so nothing calls their `clear`. */
export function browserStores(sources: readonly Source[]): Record<string, number> {
  return tokensByFunction(sources, /\b(localStorage|sessionStorage)\b/g);
}

/**
 * `clear` in a statement that names a storage (`localStorage.clear()`,
 * `(s as Storage)['clear']()`, `const { clear } = localStorage`): it would
 * remove every save at once. `toasts.clear()` and other sets are left alone.
 */
export function storageClears(sources: readonly Source[]): string[] {
  const out: string[] = [];
  for (const { path, text } of sources) {
    const code = stripComments(text);
    for (const m of code.matchAll(/\bclear\b/g)) {
      const start = Math.max(code.lastIndexOf(';', m.index), code.lastIndexOf('{', m.index), code.lastIndexOf('}', m.index)) + 1;
      const ends = [';', '}'].map((c) => code.indexOf(c, m.index)).filter((n) => n >= 0);
      const statement = code.slice(start, ends.length ? Math.min(...ends) : code.length);
      if (/storage/i.test(statement)) out.push(`${path}: ${statement.trim()}`);
    }
  }
  return out;
}

const ALLOWED_SAVE_CALLS: Record<string, [count: number, why: string]> = {
  'src/save/save.ts#writeLine#saveGame': [1, "a line's own autosave key (line:<branchId>), never another game's"],
  'src/save/transfer.ts#<top>#saveGame': [1, 'the import'],
  'src/save/transfer.ts#importSave#saveGame': [1, 'Nhập file (#130) into Ô lưu N, after Tải game asked over any game there, checked again at the click'],
  'src/ui/screens/game.ts#<top>#saveGame': [1, 'the import'],
  'src/ui/screens/game.ts#saveToSlot#saveGame': [1, 'Lưu vào Ô lưu N, after Tạm dừng asked over a game this line did not write there (ca 22)'],
  'src/ui/screens/loadGame.ts#<top>#deleteSave': [1, 'the import'],
  'src/ui/screens/loadGame.ts#confirmDelete#deleteSave': [1, 'Xoá in Tải game, after "Xoá vĩnh viễn"'],
};

const ALLOWED_BROWSER_STORES: Record<string, [count: number, why: string]> = {
  'src/save/storage.ts#defaultStorage#localStorage': [2, 'the one place that hands the browser store out, as a StorageLike (no clear)'],
  'src/save/returnMark.ts#sessionStore#sessionStorage': [2, 'the one-time mark of an update (#265), no save in it'],
};

const counts = (allowed: Record<string, [number, string]>): Record<string, number> => Object.fromEntries(Object.entries(allowed).map(([k, [n]]) => [k, n]));

describe('writes into storage (#120)', () => {
  it('come only from the allowed functions in src, each as many times as listed', () => {
    expect(storageWrites(sources())).toEqual(allowedCounts());
  });

  it('every allowed entry says why', () => {
    for (const [key, [, why]] of Object.entries(ALLOWED)) expect(why.length, key).toBeGreaterThan(10);
  });

  // The scan must catch a new write however it is spelled: each variant added
  // to game.ts (or to a save function) changes the counts.
  const variants: [string, string, string][] = [
    ['a plain call', 'src/ui/screens/game.ts', "function bad(s: StorageLike) { s.setItem(saveKey('1'), 'x'); }"],
    ['a call split over lines', 'src/ui/screens/game.ts', "function bad(s: StorageLike) {\n  s\n    .removeItem(\n      saveKey('1'));\n}"],
    ['bracket access', 'src/ui/screens/game.ts', "function bad(s: StorageLike) { s['setItem'](saveKey('1'), 'x'); }"],
    ['a destructured method', 'src/ui/screens/game.ts', 'function bad(s: StorageLike) { const { removeItem } = s; removeItem(k); }'],
    ['an alias', 'src/ui/screens/game.ts', 'function bad(s: StorageLike) { const w = s.setItem.bind(s); w(k, v); }'],
    ['an arrow function inside an allowed function', 'src/save/lines.ts', "const sneak = (s: StorageLike) => s.removeItem(saveKey('2'));"],
    ['localStorage directly', 'src/ui/screens/loadGame.ts', "function bad() { localStorage.setItem('cst3d:save:1', ''); }"],
    ['a second write in saveGame', 'src/save/save.ts', 'storage.removeItem(saveKey(slot));'],
  ];
  for (const [name, path, code] of variants) {
    it(`catches ${name}`, () => {
      const mutated = sources().map((s) => {
        if (s.path !== path) return s;
        // Into a save function's body for save.ts, at the end of the file otherwise.
        const at = path === 'src/save/save.ts' ? s.text.indexOf('  const file: SaveFile = {') : s.text.length;
        return { path, text: `${s.text.slice(0, at)}\n${code}\n${s.text.slice(at)}` };
      });
      expect(storageWrites(mutated)).not.toEqual(allowedCounts());
    });
  }

  it('saveGame and deleteSave are used only where listed, never under another name', () => {
    expect(saveCalls(sources())).toEqual(counts(ALLOWED_SAVE_CALLS));
    for (const { path, text } of sources()) expect(stripComments(text), path).not.toMatch(/\b(saveGame|deleteSave)\s+as\b/);
  });

  it('no code empties a storage, and only storage.ts reaches the browser stores', () => {
    expect(storageClears(sources())).toEqual([]);
    expect(browserStores(sources())).toEqual(counts(ALLOWED_BROWSER_STORES));
  });

  it('every allowed call and store says why', () => {
    for (const [key, [, why]] of Object.entries({ ...ALLOWED_SAVE_CALLS, ...ALLOWED_BROWSER_STORES })) expect(why.length, key).toBeGreaterThan(5);
  });

  // Each spelling, added to game.ts, must change one of the three scans.
  const classVariants: [string, string][] = [
    ['localStorage.clear()', 'function bad() { localStorage.clear(); }'],
    ['window.localStorage.clear() over two lines', 'function bad() {\n  window.localStorage\n    .clear();\n}'],
    ['sessionStorage bracket clear', "function bad() { sessionStorage['clear'](); }"],
    ['a cast StorageLike', 'function bad(s: StorageLike) { (s as unknown as Storage).clear(); }'],
    ['a destructured clear', 'function bad() { const { clear } = globalThis.localStorage; clear(); }'],
    ['an alias of the store', 'function bad() { const ls = globalThis.localStorage; ls.clear(); }'],
    ['globalThis bracket access', "function bad() { const ls = globalThis['localStorage']; ls.clear(); }"],
    ['a new saveGame call', "function bad(s: GameState) { saveGame(s, '1'); }"],
    ['a saveGame call in an arrow', "const bad = (s: GameState) => saveGame(s, '2');"],
    ['saveGame passed on', 'function bad() { return [saveGame][0]; }'],
    ['a new deleteSave call', "function bad() { deleteSave('3'); }"],
  ];
  const scanAll = (src: Source[]) => ({
    clears: storageClears(src),
    calls: saveCalls(src),
    stores: browserStores(src),
    aliased: src.some((s) => /\b(saveGame|deleteSave)\s+as\b/.test(stripComments(s.text))),
  });
  for (const [name, code] of classVariants) {
    it(`catches ${name}`, () => {
      const clean = scanAll(sources());
      const mutated = scanAll(sources().map((s) => (s.path === 'src/ui/screens/game.ts' ? { path: s.path, text: `${s.text}\n${code}\n` } : s)));
      expect(mutated).not.toEqual(clean);
    });
  }

  it('catches the import of saveGame renamed (same count, another name)', () => {
    const clean = scanAll(sources());
    const renamed = sources().map((s) => (s.path === 'src/ui/screens/game.ts' ? { path: s.path, text: s.text.replace(' saveGame, ', ' saveGame as write, ') } : s));
    expect(renamed.find((s) => s.path === 'src/ui/screens/game.ts')!.text).toContain('saveGame as write');
    expect(scanAll(renamed)).not.toEqual(clean);
  });

  it('leaves out comments and other clears', () => {
    const src = [{ path: 'x.ts', text: "// saveGame, localStorage.clear()\n/* deleteSave */ function f(storage: StorageLike) { toasts.clear(); set.clear(); const u = 'https://x'; }" }];
    expect(storageClears(src)).toEqual([]);
    expect(saveCalls(src)).toEqual({});
    expect(browserStores(src)).toEqual({});
  });
});
