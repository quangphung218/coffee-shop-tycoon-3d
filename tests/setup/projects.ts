/**
 * Which test files share a worker's modules. Vitest normally starts every file
 * with an empty module cache, and loading the simulation again for each of 368
 * files took a third of the run. A file whose text shows nothing that outlives
 * it (a mock, fake timers, a global, a language) runs with `isolate: false`;
 * every other file keeps a module cache of its own. page.ts empties the page of
 * jsdom between files.
 */

// The project has no Node types; a dynamic name keeps tsc out of it.
const FS_MODULE = 'node:fs';
const fs = (await import(/* @vite-ignore */ FS_MODULE)) as {
  readFileSync(path: string, encoding: 'utf8'): string;
  readdirSync(path: string, options: { recursive: true }): string[];
};

/** What a file may leave behind for the next one in the same worker. */
const LEAVES_STATE = /\bvi\s*\.\s*(?!fn\b)|globalThis|setLocale|\bimport\(|process\.env|Object\.defineProperty|\.prototype\b/;

export function sharesModules(source: string): boolean {
  return !LEAVES_STATE.test(source);
}

/** Paths from the repo root, sorted: test files that share modules. */
export function sharedTestFiles(root = 'tests'): string[] {
  return fs
    .readdirSync(root, { recursive: true })
    .map((file) => `${root}/${file.replaceAll('\\', '/')}`)
    .filter((file) => file.endsWith('.test.ts') && sharesModules(fs.readFileSync(file, 'utf8')))
    .sort();
}
