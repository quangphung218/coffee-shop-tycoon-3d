/*
 * The Service Worker (#193). scripts/lib/service-worker.mjs writes it to
 * dist/sw.js after each build, with the two placeholders below filled in.
 * Plain JS: it runs outside the app bundle, as is.
 *
 * One cache holds one whole build: the page and every file it can ask for.
 * A new build never writes into the cache of the running one. It arrives as a
 * new sw.js with its own cache, waits, and takes over when the player presses
 * "Tải lại" (SKIP_WAITING) or once every tab is closed.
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

/**
 * Downloads everything before the cache exists, so a failed install leaves
 * nothing behind; the browser tries again at the next update check.
 */
async function install() {
  const files = await Promise.all(FILES.map(load));
  // Left by an earlier deploy of this same build: made again, so it is the newest in caches.keys().
  await caches.delete(CACHE);
  try {
    const cache = await caches.open(CACHE);
    await Promise.all(files.map(([url, res]) => cache.put(url, res)));
  } catch (err) {
    await caches.delete(CACHE);
    throw err;
  }
}

/** Deletes the caches of older builds. caches.keys() is in creation order: a newer build still installing comes after ours. */
async function dropOlder() {
  const names = (await caches.keys()).filter((n) => n.startsWith(PREFIX));
  const own = names.indexOf(CACHE);
  await Promise.all(names.slice(0, Math.max(0, own)).map((n) => caches.delete(n)));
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
        if ((await windows()).every((c) => current.has(c.id))) await dropOlder();
      })(),
    );
  }
});

/** The file from this build's cache, else (an older tab's chunk) from an older one's, else from the network. */
async function answer(url, request) {
  const cache = await caches.open(CACHE);
  const held = (await cache.match(url, ANY)) ?? (url.startsWith(HASHED) ? await caches.match(url, ANY) : undefined);
  return held ?? fetch(request);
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
