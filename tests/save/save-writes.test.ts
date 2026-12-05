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
  'src/save/playlog.ts#appendPlayLog#setItem': [1, 'cst3d:playlog only'],
  'src/save/playlog.ts#clearPlayLog#removeItem': [1, 'cst3d:playlog only'],
  'src/ui/screens/game.ts#hintSpeed#setItem': [1, 'cst3d:hint:speed only'],
  'src/ui/hud/serveHints.ts#hide#setItem': [1, 'cst3d:hint:serve only'],
};

const allowedCounts = (): Record<string, number> => Object.fromEntries(Object.entries(ALLOWED).map(([k, [n]]) => [k, n]));

const sources = (): Source[] => tsFiles('src').map((path) => ({ path, text: fs.readFileSync(path, 'utf8') }));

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
});
