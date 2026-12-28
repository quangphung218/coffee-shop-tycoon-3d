/*
 * The Service Worker (#193). scripts/lib/service-worker.mjs writes it to
 * dist/sw.js after each build, with the two placeholders below filled in.
 * Plain JS: it runs outside the app bundle, as is.
 *
 * One cache holds one whole build: the page and every file it can ask for.
 * A new build never writes into the cache of the running one. It arrives as a
 * new sw.js with its own cache, waits, and takes over when the player presses
 * "Tải lại" (SKIP_WAITING) or once every tab is closed.
 *
 * With no room for its cache next to the old one, a build still installs
 * (#235): its pages come from the network, or from the older cache when the
 * network is down, and each start of one of its pages tries the cache again.
 */
/** Cache of this build; the name changes with any file of the build and with this script. */
const CACHE = '__CST_CACHE__';
/** [path from the scope, 'sha256-…'] of every file of the build; '' is the page. */
const FILES = /*CST_FILES*/ [];
/** Every cache of the game starts with this; other caches of the origin are left alone. */
const PREFIX = 'cst3d-';

const SCOPE = self.registration.scope;
const PAGE = SCOPE;
const URLS = new Set(FILES.map(([file]) => new URL(file, SCOPE).href));
/** Vite puts a content hash in each name here, so a name never changes its content. */
const HASHED = new URL('assets/', SCOPE).href;
/** Vary only names Accept-Encoding, which the Cache API cannot see. */
const ANY = { ignoreVary: true };

async function matches(bytes, integrity) {
  const sum = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return `sha256-${btoa(String.fromCharCode(...sum))}` === integrity;
}

/**
 * One file of the build, checked against its hash: right after a deploy the
 * CDN may still hand out the old page next to the new sw.js, and the two must
 * not end up in one cache. A hashed file an older build already holds is copied,
 * checked too: after "Thử lại" the cache of a page that did not start is still
 * there, and a damaged file in it must not come back.
 */
async function load([file, integrity]) {
  const url = new URL(file, SCOPE).href;
  const hashed = url.startsWith(HASHED);
  const held = hashed ? await caches.match(url, ANY) : undefined;
  // Read in full: the cache it comes from may be deleted below.
  const bytes = await held?.arrayBuffer();
  if (bytes && (await matches(bytes, integrity))) return [url, new Response(bytes, { headers: held.headers })];
  const res = await fetch(url, { integrity, cache: hashed ? 'default' : 'reload', credentials: 'same-origin' });
  if (!res.ok) throw new Error(`sw: ${url} answered ${res.status}`);
  return [url, res];
}

/** This build's cached answer. Never through caches.open(), which would make an empty cache. */
const own = (url) => caches.match(url, { ...ANY, cacheName: CACHE });
/** This build's cache holds every file: the page goes in last, so a cache cut short has none. */
const whole = async () => (await own(PAGE)) !== undefined;
const ours = async () => (await caches.keys()).filter((n) => n.startsWith(PREFIX));

/** Writes the downloaded build into its cache; leaves no cache behind when the browser has no room for it. */
async function keep(files) {
  // Left by an earlier deploy of this same build: made again, so it is the newest in caches.keys().
  await caches.delete(CACHE);
  try {
    const cache = await caches.open(CACHE);
    await Promise.all(files.filter(([url]) => url !== PAGE).map(([url, res]) => cache.put(url, res)));
    for (const [url, res] of files) if (url === PAGE) await cache.put(url, res);
  } catch (err) {
    console.warn('sw: no room to keep this build', err);
    await caches.delete(CACHE);
  }
}

/**
 * Downloads everything before the cache exists, so a download that fails (no
 * network, half a deploy) fails the install and leaves nothing behind; the
 * browser tries again at the next update check. fetch() with `integrity` answers
 * only once the whole file is in, so an error in keep() is the storage, never the
 * network: the build installs without a cache, and the page says "Có bản mới".
 */
async function install() {
  await keep(await Promise.all(FILES.map(load)));
}

/** The attempt of keepLater() under way: two tabs that start together share it. */
let keeping;
/** Tries again to keep a build that installed without room. */
function keepLater() {
  keeping ??= (async () => {
    if (await whole()) return;
    const files = await Promise.all(FILES.map(load));
    // A newer build has or is getting its cache; ours would come after it in caches.keys() and pass for the newest.
    if (self.registration.installing || self.registration.waiting) return;
    await keep(files);
  })()
    .catch(() => undefined) // offline: the next start tries again
    .finally(() => (keeping = undefined));
  return keeping;
}

/**
 * Deletes the caches of older builds, once this one is whole: until then they are
 * all there is without a network. caches.keys() is in creation order: a newer
 * build still installing comes after ours.
 */
async function dropOlder() {
  if (!(await whole())) return;
  const names = await ours();
  await Promise.all(names.slice(0, names.indexOf(CACHE)).map((n) => caches.delete(n)));
}

/** Open windows of the game, the ones an older worker still serves included. */
const windows = () => self.clients.matchAll({ type: 'window', includeUncontrolled: true });

/**
 * Ids of the pages that said they run this build (CLEAN). Lost when the browser
 * stops the idle worker: the older caches then stay until a visit with one page.
 */
const current = new Set();

self.addEventListener('install', (e) => e.waitUntil(install()));

self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      // An open tab still runs the older build and imports its chunks later: its cache stays until CLEAN.
      if ((await windows()).length === 0) await dropOlder();
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (e) => {
  const data = e.data ?? {};
  if (data.type === 'SKIP_WAITING') e.waitUntil(self.skipWaiting());
  // A started page of this very build (`entry` is its main chunk). Once every open page is one, no page needs an older cache.
  if (data.type === 'CLEAN' && URLS.has(data.entry)) {
    e.waitUntil(
      (async () => {
        if (e.source) current.add(e.source.id);
        await keepLater();
        if ((await windows()).every((c) => current.has(c.id))) await dropOlder();
      })(),
    );
  }
});

/** The newest copy an older build holds. Its page brings its own hashed chunks, so the build opens whole. */
async function older(url) {
  for (const name of (await ours()).reverse()) {
    const held = await caches.match(url, { ...ANY, cacheName: name });
    if (held) return held;
  }
  return undefined;
}

/**
 * The file from this build's cache, else (an older tab's chunk) from an older one's,
 * else from the network. A build without a cache whose network or site is down
 * gets the older build.
 */
async function answer(url, request) {
  const held = (await own(url)) ?? (url.startsWith(HASHED) ? await caches.match(url, ANY) : undefined);
  if (held) return held;
  // The HTTP cache may hold the page without its chunks: ask the site, so that offline the older build opens whole.
  const res = await fetch(request, url === PAGE ? { cache: 'no-cache' } : undefined).catch(() => undefined);
  if (res && res.status < 500) return res;
  return (await older(url)) ?? res ?? Response.error();
}

self.addEventListener('fetch', (e) => {
  const { request } = e;
  // HEAD is the page asking whether the site answers (main.ts online()): never from the cache.
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  url.search = '';
  url.hash = '';
  if (request.mode === 'navigate') {
    if (url.href === PAGE || url.href === `${SCOPE}index.html`) e.respondWith(answer(PAGE, request));
    return;
  }
  if (URLS.has(url.href) || url.href.startsWith(HASHED)) e.respondWith(answer(url.href, request));
});
