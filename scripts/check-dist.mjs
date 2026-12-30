// Checks the built page after `vite build` (#93): the CSP <meta> that the
// loadingScreen plugin adds must be in dist/index.html, before any script, and
// every inline script must be allowed by a sha256 hash in script-src. Unit
// tests cover contentSecurityPolicy()/withCsp() on hand-made HTML only, so a
// plugin change that drops the CSP would otherwise pass every test.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { precacheList, readPrecache } from './lib/service-worker.mjs';

const file = process.argv[2] ?? 'dist/index.html';
const html = readFileSync(file, 'utf8');
const fail = (msg) => {
  console.error(`check-dist: ${file}: ${msg}`);
  process.exit(1);
};

const metas = [...html.matchAll(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]*)"/gi)];
if (metas.length !== 1) fail(`expected exactly one Content-Security-Policy <meta>, found ${metas.length}`);
const firstScript = html.search(/<script\b/i);
if (firstScript !== -1 && metas[0].index > firstScript) fail('the CSP <meta> comes after the first <script>');

const scriptSrc = metas[0][1].split(';').map((d) => d.trim()).find((d) => d.startsWith('script-src '));
if (!scriptSrc) fail('CSP has no script-src');
for (const m of html.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)) {
  const hash = `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`;
  if (!scriptSrc.includes(hash)) fail(`inline script is not allowed by script-src (missing ${hash})`);
}
console.log('check-dist: CSP ok');

// #135: the share card (src/ui/share/weekCard.ts) is its own chunk, loaded on
// the first "Chia sẻ" click; WEEK_CARD_MARK is in that chunk and in no game-*.js.
const MARK = 'cst3d-week-card';
const assets = join(dirname(file), 'assets');
let names;
try {
  names = readdirSync(assets).filter((n) => n.endsWith('.js'));
} catch {
  fail(`no ${assets} folder`);
}
const cards = names.filter((n) => /^weekCard-[\w-]+\.js$/.test(n));
if (cards.length !== 1) fail(`expected one weekCard-*.js chunk in ${assets}, found ${cards.length}`);
if (!readFileSync(join(assets, cards[0]), 'utf8').includes(MARK)) fail(`${cards[0]} does not hold the week card (${MARK})`);
const games = names.filter((n) => /^game-[\w-]+\.js$/.test(n));
if (games.length === 0) fail(`no game-*.js chunk in ${assets}`);
for (const g of games) if (readFileSync(join(assets, g), 'utf8').includes(MARK)) fail(`${g} holds the week card: load it with import()`);
console.log(`check-dist: ${cards[0]} is its own chunk`);

// #191: the English catalogue is its own chunk, listed as `en` for the boot
// script to preload, and not in `scene`, whose progress a Vietnamese player
// (who never loads it) would wait on. 'Loading English…' is only in that catalogue.
const slot = /__cstAssets = (\{.*?\})\);/.exec(html);
if (!slot) fail('no __cstAssets list in the boot script');
const lists = JSON.parse(slot[1]);
if (lists.en?.length !== 1) fail(`expected one English catalogue file in __cstAssets.en, found ${lists.en?.length ?? 'no list'}`);
const enFile = lists.en[0][0];
const EN_TEXT = 'Loading English…';
if (!readFileSync(join(dirname(file), enFile), 'utf8').includes(EN_TEXT)) fail(`${enFile} does not hold the English catalogue`);
for (const n of names) if (`assets/${n}` !== enFile && readFileSync(join(assets, n), 'utf8').includes(EN_TEXT)) fail(`${n} holds the English catalogue: load it with loadLocale()`);
if ([...lists.boot, ...lists.scene].some(([f]) => f === enFile)) fail(`${enFile} is also in the boot or scene list`);
console.log(`check-dist: ${enFile} is its own chunk`);

// #266: the Blender models load after the scene shows. One file, named by one
// chunk, and that chunk is in neither list: the menu and the scene do not wait for it.
const early = new Set([...lists.boot, ...lists.scene].map(([f]) => f));
const glbs = readdirSync(assets).filter((n) => n.endsWith('.glb'));
if (glbs.length !== 1) fail(`expected one .glb file in ${assets}, found ${glbs.length}`);
for (const glb of glbs) {
  const users = names.filter((n) => readFileSync(join(assets, n), 'utf8').includes(glb));
  if (users.length !== 1) fail(`expected one chunk that loads ${glb}, found ${users.length}`);
  for (const f of [glb, users[0]]) if (early.has(`assets/${f}`)) fail(`${f} is in the boot or scene list: load it with import() after the scene`);
  console.log(`check-dist: ${glb} loads after the scene`);
}

// #193: the Service Worker's precache list must be the build, file for file. A
// file missing from it breaks offline play (or a lazy chunk after the next
// deploy); a wrong hash stops the worker from ever installing.
const dist = dirname(file);
let worker;
try {
  worker = readFileSync(join(dist, 'sw.js'), 'utf8');
} catch {
  fail(`no ${join(dist, 'sw.js')}`);
}
const csp = metas[0][1].split(';').map((d) => d.trim());
if (!csp.includes("worker-src 'self'")) fail("CSP must have worker-src 'self' for ./sw.js");
const listed = readPrecache(worker);
if (listed === null) {
  if (!worker.includes('registration.unregister()')) fail('sw.js has neither a precache list nor the kill switch');
  console.log('check-dist: sw.js is the KILL SWITCH (SERVICE_WORKER off): installed workers remove themselves');
} else {
  const want = new Map(precacheList(dist));
  const got = new Map(listed);
  for (const [f, hash] of want) {
    if (!got.has(f)) fail(`sw.js does not precache ${f || 'index.html'}`);
    if (got.get(f) !== hash) fail(`sw.js has an old hash for ${f || 'index.html'}`);
  }
  // Straight from the folders too, so a new entry in NOT_PRECACHED cannot hide one of these.
  for (const dir of ['assets', 'icons3d']) for (const n of readdirSync(join(dist, dir))) if (!got.has(`${dir}/${n}`)) fail(`sw.js does not precache ${dir}/${n}`);
  for (const f of got.keys()) if (!want.has(f)) fail(`sw.js precaches ${f}, which is not in the build`);
  for (const f of ['', enFile, ...lists.boot.map(([b]) => b), ...lists.scene.map(([s]) => s)]) if (!got.has(f)) fail(`sw.js does not precache ${f || 'index.html'}`);
  if (/__CST_CACHE__|CST_FILES/.test(worker)) fail('sw.js still has a placeholder');
  console.log(`check-dist: sw.js precaches all ${got.size} files of the build`);
}
