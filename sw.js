/*
 * The Service Worker (#193). scripts/lib/service-worker.mjs writes it to
 * dist/sw.js after each build, with the three placeholders below filled in.
 * Plain JS: it runs outside the app bundle, as is.
 *
 * One cache holds one whole build: the page and every file it can ask for.
 * A new build never writes into the cache of the running one. It arrives as a
 * new sw.js with its own cache, waits, and takes over when the player presses
 * "Nhận hàng" (SKIP_WAITING) or once every tab is closed.
 *
 * With no room for its cache next to the old one, a build still installs
 * (#235): its first page comes from the network, or the older build from its
 * cache when the network is down. Once that page runs, the older cache makes room,
 * and the older build does not open again.
 */
/** Cache of this build; the name changes with any file of the build and with this script. */
const CACHE = 'cst3d-c542b96526f1';
/** [path from the scope, 'sha256-…'] of every file of the build; '' is the page. */
const FILES = [["apple-touch-icon.png","sha256-9sf26yCHfBFcAH+iJmjzfkiw4itUvBe+/jiWP7wqVkk="],["assets/confetti-DUS-4n-l.js","sha256-GnpizyqXQOM7RejUQoMz7/EWL5J4N0DbbPsiQY1ybDE="],["assets/en-w24lC2XJ.js","sha256-ZzMO86K46WNfhqcPFxfcZhAXbY4PLJhSWJUF/UnVLF8="],["assets/equipment-C7uVytWR.js","sha256-qkl0g8q6n0t0CCpL6IbdjSCIVJhMdK6ahyn3vot9XqQ="],["assets/game-C7KGzzX6.js","sha256-N73fc+fMjze5SnUPB+oq+jYl8XF73sjqX4RJG7ntkUo="],["assets/game-CSe8mBZy.css","sha256-nnFg5oRc6sZd7WtqKeauTkvOVMFnbyEwr3xmCxVXatE="],["assets/ground-BdWKplgb.js","sha256-3FQQAkXiRJ4hsHJO9GJpPrA0qDhlQe5ssr+5Orz5koo="],["assets/index-BGoVUzH9.js","sha256-71/e709gaaeXxU98Fgfz5iRXOE0NwG7O02mQNBarCWM="],["assets/index-BozgBiDC.css","sha256-UTu6iLOoNyOWIg2ftPhxsblWvXJW7IUPWA+EdeLWEbw="],["assets/models-Bd3CycGD.js","sha256-SpWPu0gUWO334neH0OBxeZH1XMQvNDdPm7iOptU16dw="],["assets/nunito-latin-400-normal-r8SDr6Up.woff2","sha256-pZBuFc62j3PTssIHa0BXw/btQBGG1WKDtFzhKUTKBzU="],["assets/nunito-latin-700-normal-Dort48En.woff2","sha256-+okwC5u7O9D2DWmRqgVZZdmOLMyie/hoj+DDnNx5aEY="],["assets/nunito-vietnamese-400-normal-BHkVbP3T.woff2","sha256-KnVWFiaKkoVUESHxT2kPkr6jLhkierIMnbOuvGMKV68="],["assets/nunito-vietnamese-700-normal-Ch8EUCfz.woff2","sha256-DinCjJpEI4f+XpjKYqZt/iv7exyHPunQgbQvBWWviFg="],["assets/rolldown-runtime-P3Pd_6ND.js","sha256-LFXBMzBOXl8szP2wz33mbY7g8UclIC/RUzCE/p8vMA4="],["assets/scene-CUCzvC3K.js","sha256-fr65kiA3+heYTZ/gdLIROSDV1WCymLdgzZJf/Pnx8UM="],["assets/serveCommands-IT8N8Eom.js","sha256-M9viAh6r8RwWWOrGpKqsn5fR69GbxSjTgZOxuQWuTSA="],["assets/shop-models-CiCYTtBm.glb","sha256-Q9GJHkHLY6DMwh/wCO/DcIK618fTiGwZqKZu3eQP2us="],["assets/shopScene-DTA98nNE.js","sha256-8ExuzibI7Li4wRAAFCpTKY4M6Gs3z4Ik0XQ7FtW34Cs="],["assets/three-Dej_tVDA.js","sha256-cEK6U5eR5gkH2qOL4SJu/YZUf2HEB1kv6CcPL8D517o="],["assets/uniforms-CLwde--b.js","sha256-4eI7vZiqVdH+DKi+623Tb+hcwhFkAYx0ZpvI1eGmWPA="],["assets/weekCard-9NUh7CpH.js","sha256-LmDW9ufw0Cq8XcDZhL80xM7mkxLcp9lxnYbg3osQkqc="],["favicon.svg","sha256-1QipFONT9n45kIsEcm71jun3A2TynpK6Ptl0gphI+9M="],["icon-192.png","sha256-CyGnGaUFMojdSBOjf1D6LYNbeDuaydY97sSgHEIaHZE="],["icon-512-maskable.png","sha256-LHy6LYdHB+yL7aTnlApuzUzUAEtwPAMm7gvPB9UGqbE="],["icon-512.png","sha256-Q7AzYX1VHucSTHb+f7JVu72vqtRPhGIa9oTsH3pGpR8="],["icons3d/atlas.json","sha256-QL6QuPDouwiPUTYK5Vzz1ZEe/dSC5B5H+7glkXfLQhI="],["icons3d/atlas@1x.webp","sha256-ADooC6q7MPT1lYKx0WcATOufUGWBG8lCZ8x4WRSgHkI="],["icons3d/atlas@2x.webp","sha256-hx5iKeWEHeym6X1agCbKzmOjWq1PyraVbqhXgp+4S6g="],["icons3d/index.html","sha256-2ybaM5wm943vjkYewle9pz8Q0L4VoCA8/EsijR22I3I="],["icons3d/svg.json","sha256-aDN/xAfjhyNaFPEpMOQryVS2FAyHIz4JAtbG4lnKBuM="],["icons3d/tiers.json","sha256-nTHboDqZ6uDcbACoXKeQ9Qs8ypHm1Yk0jFDA/uvvYVE="],["icons3d/tiers@1x.webp","sha256-xhDdClP6rkROo3HdM6TYJmdabrvPyCFGMBCKcTHaHjM="],["icons3d/tiers@2x.webp","sha256-3PsDZ4lLAS5AdujPD7H1Hg8aD2uoP+MINCIzQQ4kwB4="],["","sha256-QZKUyGXphmul1ld2kfiNPlf5GzO6Llf45TfSuIfsGTY="],["manifest.webmanifest","sha256-4l3kkylQSG2OkjCQYImL0wa4MCBo10fuWR3OOn/OiAY="],["street-day-wide.webp","sha256-5Ro5F33VaFAwmOMbOacuJzrd/b8Ae6y2u4nPAun+O7E="],["street-day.webp","sha256-/cDXf8EMcxlIxYDbTwLW/d58i9jynPUSuMxAv/TPpgk="],["street-evening-wide.webp","sha256-TiFzeCkXXsxAU5VhPTuUiVtJownS2YcReWGLZ6FIr2U="],["street-evening.webp","sha256-6XeF1msjCKtZ839oPLwV0JNndSrC5PO5qNLv89Pfb84="]];
/** What players see in the last versions, newest first (src/data/player-notes.json); the page of an older build asks for it (NOTES, #265). */
const NOTES = [{"version":"0.64.1","vi":["Tên khách và gợi ý phục vụ vừa khung chữ"],"en":["Guest names and serving hints fit their tags"]},{"version":"0.64.0","vi":["Từ tuần 3, mỗi tuần phố có một chuyện mới","Nhạc đổi theo giờ, trời mưa nghe tiếng mưa","Khuôn mặt, mái tóc và ghế trong quán đẹp hơn"],"en":["From week 3, the street has a weekly story","Music follows the hour and rain can be heard","Nicer faces, hair and chairs in the shop"]},{"version":"0.63.0","vi":["Màn mở đầu có con phố và quán cà phê","Khách và nhân viên gập được tay và chân"],"en":["The first screen shows the street and shop","People bend their elbows and knees"]},{"version":"0.62.0","vi":["Khách thân tặng quán món đồ có câu chuyện","Quà của khách bày ngay trong quán 3D"],"en":["Friends give the shop gifts with a story","Gifts from guests stand in the 3D shop"]},{"version":"0.61.4","vi":["Cà phê trong tách trên bàn hiện đủ hình tròn"],"en":["Coffee in the cups on tables shows whole"]},{"version":"0.61.2","vi":["Kho báo sẵn số tiền còn thiếu"],"en":["The stock page shows the money still needed"]},{"version":"0.61.1","vi":["Gợi ý nhập hàng tính cả khách từ chiến dịch"],"en":["Suggested stock counts guests from campaigns"]},{"version":"0.61.0","vi":["Sáu vị khách nhớ lần ghé trước","Bài học ngày 1 theo đúng việc đang làm"],"en":["Six guests remember their last visit","Day 1 lessons follow what you do"]},{"version":"0.60.1","vi":["Nút Tuyển chọn sẵn vai quán đang cần"],"en":["Hire picks the role the shop needs"]},{"version":"0.60.0","vi":["Khách chờ lâu thì có gợi ý thuê thêm Pha chế"],"en":["Long waits bring a tip to hire a new Barista"]}];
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
 * A hashed file an older build already holds, copied and checked against its
 * hash: after "Thử lại" the cache of a page that did not start is still there, and
 * a damaged file in it must not come back. Undefined when it must be downloaded.
 */
async function copy([file, integrity]) {
  const url = new URL(file, SCOPE).href;
  const held = url.startsWith(HASHED) ? await caches.match(url, ANY) : undefined;
  // Read in full: the cache it comes from may be deleted below.
  const bytes = await held?.arrayBuffer();
  return bytes && (await matches(bytes, integrity)) ? [url, new Response(bytes, { headers: held.headers })] : undefined;
}

/**
 * One file of the build from the site, checked against its hash: right after a
 * deploy the CDN may still hand out the old page next to the new sw.js, and the
 * two must not end up in one cache.
 */
async function download([file, integrity]) {
  const url = new URL(file, SCOPE).href;
  const res = await fetch(url, { integrity, cache: url.startsWith(HASHED) ? 'default' : 'reload', credentials: 'same-origin' });
  if (!res.ok) throw new Error(`sw: ${url} answered ${res.status}`);
  return [url, new Response(await res.arrayBuffer(), { headers: res.headers })];
}

/** This build's cached answer. Never through caches.open(), which would make an empty cache. */
const own = (url) => caches.match(url, { ...ANY, cacheName: CACHE });
/** Whether the cache `name` holds `url`. An answer nobody reads keeps its cache on the disk after caches.delete(), so it is let go here. */
async function holds(name, url) {
  const held = await caches.match(url, { ...ANY, cacheName: name });
  await held?.body?.cancel();
  return held !== undefined;
}
/** This build's cache holds every file: the page goes in last, so a cache cut short has none. */
const whole = () => holds(CACHE, PAGE);
const ours = async () => (await caches.keys()).filter((n) => n.startsWith(PREFIX));

/** Writes the downloaded build into its cache; leaves no cache behind when the browser has no room for it. */
async function keep(files) {
  // Left by an earlier deploy of this same build: made again, so it is the newest in caches.keys().
  await caches.delete(CACHE);
  try {
    const cache = await caches.open(CACHE);
    // One at a time: Chrome goes on counting the files still being written when their cache is deleted.
    const page = files.filter(([url]) => url === PAGE);
    for (const [url, res] of [...files.filter(([url]) => url !== PAGE), ...page]) await cache.put(url, res);
  } catch (err) {
    console.warn('sw: no room to keep this build', err);
    await caches.delete(CACHE);
  }
}

/**
 * Downloads everything before the cache exists, so a download that fails (no
 * network, half a deploy) fails the install and leaves nothing behind; the
 * browser tries again at the next update check. download() reads each file to its
 * end, so an error in keep() is the storage, never the network: the build
 * installs without a cache, and the page still offers it.
 */
async function install() {
  await keep(await Promise.all(FILES.map(async (f) => (await copy(f)) ?? download(f))));
}

/**
 * Jobs of settle(), one after the other: two tabs that start together must not write and
 * delete the same caches at once. One that fails, as offline, is tried again at the next start.
 */
let turn = Promise.resolve();
const inTurn = (job) => (turn = turn.then(job).catch(() => undefined));

/** Whether the last page that said CLEAN sees this worker as the waiting one. */
let waits = false;
/**
 * A newer build than this one waits to take over. This worker may be the waiting
 * one itself: Firefox has no self.serviceWorker to tell by, so the page says it.
 */
const newerWaits = () => {
  const { waiting } = self.registration;
  return Boolean(waiting) && (self.serviceWorker ? waiting !== self.serviceWorker : !waits);
};

/**
 * Keeps a build that installed without room, once it runs in every open page. The
 * older caches go before the download, not after it: no page needs them, and
 * should the browser stop the worker meanwhile, no older build can open.
 */
async function keepLater() {
  if (await whole()) return;
  // A newer build has or is getting its cache; ours would come after it in caches.keys() and pass for the newest.
  const newer = () => Boolean(self.registration.installing) || newerWaits();
  if (newer()) return;
  const copies = await Promise.all(FILES.map(copy));
  await retireOthers(true);
  const files = await Promise.all(FILES.map((f, i) => copies[i] ?? download(f)));
  if (!newer()) await keep(files);
}

/**
 * An older build must not open any more once a newer one has run. It would open
 * the saves of the newer one, drop what it does not know and save them again; no
 * build at all offline is better than that. With `all`, no open page needs the other
 * caches and they go whole, which makes room. Otherwise only their page goes: the
 * open tabs of an older build still find their chunks.
 * A newer build that waits keeps its cache: the game tells it too, and it does this itself.
 */
async function retireOthers(all) {
  if (newerWaits()) return;
  for (const name of await ours()) {
    if (name === CACHE) continue;
    // One still installing puts its page in last, so it loses nothing here.
    if (all && !self.registration.installing) await caches.delete(name);
    else await (await caches.open(name)).delete(PAGE, ANY);
  }
}

/** Whether another build's cache holds the page's main chunk: the page then came from there. */
async function heldElsewhere(entry) {
  for (const name of await ours()) if (name !== CACHE && (await holds(name, entry))) return true;
  return false;
}

/**
 * A page has started: `entry` is its main chunk, `ran` says that its 3D scene
 * and the game came up. A build that does not run must not cost the player the one that does.
 */
async function settle({ entry, ran }) {
  if (URLS.has(entry)) {
    // Once every open page is of this build, no page needs an older cache.
    const all = await allCurrent();
    if (all && ran) await keepLater();
    if (all) await dropOlder();
    if (ran && !(await whole())) await retireOthers(all);
  } else if (ran && !(await heldElsewhere(entry))) {
    // From the network: a build newer than this one, which had no room for its cache.
    await retireOthers((await windows()).length <= 1);
  }
}

/**
 * Deletes the caches of older builds, once this one is whole (keepLater() makes
 * room otherwise). caches.keys() is in creation order: a newer build still
 * installing comes after ours.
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
const allCurrent = async () => (await windows()).every((c) => current.has(c.id));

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
  if (data.type === 'CLEAN') {
    if (e.source && URLS.has(data.entry)) current.add(e.source.id);
    waits = data.waits === true;
    e.waitUntil(inTurn(() => settle(data)));
  }
  if (data.type === 'NOTES') e.ports[0]?.postMessage(NOTES);
  // Does this build open with no network (#265)?
  if (data.type === 'KEPT') e.waitUntil((async () => e.ports[0]?.postMessage(await whole()))());
  // Does the page run this very build? Not when an older cache holds its main chunk: another file changed then.
  if (data.type === 'RUNS') {
    e.waitUntil((async () => e.ports[0]?.postMessage(URLS.has(data.entry) && !(await heldElsewhere(data.entry))))());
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
 * else from the network. A build without a cache gets the older build when the
 * network is down or the site answers an error, 404 included.
 */
async function answer(url, request) {
  const held = (await own(url)) ?? (url.startsWith(HASHED) ? await caches.match(url, ANY) : undefined);
  if (held) return held;
  // The HTTP cache may hold the page without its chunks: ask the site, so that offline the older build opens whole.
  const res = await fetch(request, url === PAGE ? { cache: 'no-cache' } : undefined).catch(() => undefined);
  if (res && res.status < 400) return res;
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
