// Writes dist/sw.js (#193). Runs at the end of every `vite build`
// (vite.config.ts) and reads the files really in the output folder, public/
// included, so the precache list cannot drift from the build.
// scripts/check-dist.mjs compares the two again.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** Files of the build no player's browser asks for: the worker itself and the picture of link previews. */
export const NOT_PRECACHED = ['sw.js', 'og.jpg'];

const FILES_SLOT = '/*CST_FILES*/ []';
const CACHE_SLOT = '__CST_CACHE__';

/** Every file under `dir`, as sorted paths with '/' from it. */
export function listFiles(dir, base = '') {
  return readdirSync(join(dir, base), { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? listFiles(dir, `${base}${e.name}/`) : [`${base}${e.name}`]))
    .filter((f) => !f.split('/').pop().startsWith('.'))
    .sort();
}

/** [path, 'sha256-…'] of each file the worker keeps; the page is '' (the address players open). */
export function precacheList(dir) {
  return listFiles(dir)
    .filter((f) => !NOT_PRECACHED.includes(f))
    .map((f) => [f === 'index.html' ? '' : f, `sha256-${createHash('sha256').update(readFileSync(join(dir, f))).digest('base64')}`]);
}

/** Text of sw.js: `template` with the list and a cache name that changes with the list or the template. */
export function workerSource(template, files) {
  if (!template.includes(FILES_SLOT) || !template.includes(CACHE_SLOT)) throw new Error('src/sw/sw.js has lost a placeholder');
  const listed = template.replace(FILES_SLOT, () => JSON.stringify(files));
  return listed.replace(CACHE_SLOT, `cst3d-${createHash('sha256').update(listed).digest('hex').slice(0, 12)}`);
}

/** Writes `dir`/sw.js: the worker, or with `on` false the kill switch. */
export function writeServiceWorker(dir, on) {
  const read = (name) => readFileSync(new URL(`../../src/sw/${name}`, import.meta.url), 'utf8');
  writeFileSync(join(dir, 'sw.js'), on ? workerSource(read('sw.js'), precacheList(dir)) : read('kill.js'));
}

/** The list inside a built sw.js, or null for the kill switch. */
export function readPrecache(source) {
  const m = /^const FILES = (\[.*\]);$/m.exec(source);
  return m ? JSON.parse(m[1]) : null;
}
