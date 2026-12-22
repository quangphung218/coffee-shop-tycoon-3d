// Checks the built page after `vite build` (#93): the CSP <meta> that the
// loadingScreen plugin adds must be in dist/index.html, before any script, and
// every inline script must be allowed by a sha256 hash in script-src. Unit
// tests cover contentSecurityPolicy()/withCsp() on hand-made HTML only, so a
// plugin change that drops the CSP would otherwise pass every test.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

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
