// Checks the Service Worker (#193) end to end in a real Chrome, on real
// builds behind a stand-in for GitHub Pages (scripts/lib/pages-server.mjs).
// Run with `npm run sw`. Each case has its own browser context:
//   first     the worker installs after cst:world, one cache, no notice
//   offline   server stopped: the page reaches cst:world, Tiếp tục opens the
//             save, the lazy chunks (English, confetti, week card) load
//   update    a new build is deployed during an open day: nothing shows until the
//             day is over (#265), then "Nhận hàng" saves the game and starts the
//             new build on the next day, one cache left
//   mark      the way back after "Nhận hàng" works one time: a plain reload, or a
//             broken mark, opens the menu
//   nonet     no room for a cache and the server gone before the press: no reload,
//             "Hàng chưa tới, mai có lại.", and the next day starts in the old build
//   slownet   the same with a site that never answers: given up after 3 s
//   cached    the new build has its cache and the server is gone: it opens offline
//   later     "Để mai": the next day starts at once without a word about the build,
//             in the old one; the box is back the evening after
//   notes     the card shows what is new in the build that waits (#265)
//   nosave    the storage takes no save: "Nhận hàng" says so and never reloads
//   panel     the report left by a link to a panel: the panel is open in the morning
//   pause     "Nhận hàng" in Tạm dừng, in the middle of a day: back to that minute
//   tabs      two tabs: one reloads, the other keeps its day, can still import
//             its old lazy chunk, which the server no longer has, and has the box
//             at the end of the day
//   menu      the notice on the Main Menu of the next visit
//   link      a `#save=` link opened on a page the worker serves
//   mixed     new sw.js next to an old index.html (CDN mid-deploy): not
//             installed, the old build keeps working, the next check gets it
//   newer     a `#save=` link of a newer build opened on the old one: a plain
//             reload opens the new build with the link still on offer
//   broken    a cached build that fails at start: "Thử lại" offline keeps the
//             worker, online it gets the new build
//   noscene   a cached build whose 3D chunk fails: it still says "Có hàng mới về",
//             and "Thử lại" on the loading list gets the new build
//   nogame    no room, and a build whose game chunk fails: the cache of the old
//             build stays, and with the server down that one opens
//   both      two tabs both move to the new build: the old cache goes
//   damaged   a damaged file in the cache: "Thử lại" and the visit after it work
//   full      no room for a second cache (#235): the box comes, "Nhận hàng"
//             saves the game and opens the new build from the network, once;
//             its cache then takes the place of the old one, and with the server
//             down the new build opens, never the old one on the newer save
//   fullaway  the same, but the player closes the game and comes back offline:
//             the old build opens with the save
//   gone      no room, and the site answers 404: the old build still opens
//   third     no room, and a third build is deployed: the page opens on it from
//             the network and shows no notice
//             The next four play the new build with no room, then come back with the
//             server down: the old build must not open, and an item only the new
//             build knows must still be in the save
//   ahead     the third build, opened from the network under the second's worker
//   cutoff    the network drops right after "Nhận hàng"
//   oldtab    a tab of the old build is open meanwhile, and still finds its chunks
//   retry     the new build came by "Thử lại", which removes the worker first
//   dropped   the network drops while the new build downloads, with room and
//             without: no notice, the old build goes on; the next check gets it
//   sandbox   the game in an iframe with `sandbox`, which may not use a worker
//   kill      a build with the kill switch, which answers no question about notes: no registration and no cache left,
//             the next visit comes from the network and registers nothing
// SW_ONLY=update,tabs runs those cases only. Exits 1 on any FAIL.
import { cpSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { launchBrowser } from './lib/browser.mjs';
import { startPages } from './lib/pages-server.mjs';
import { acquirePerfLock } from './lib/perf-lock.mjs';
import { loadSim, newGame, saveText } from './lib/saves.mjs';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const WAIT_MS = 20_000;
/** 19:50, ten minutes before the doors close: the day ends in seconds at 8×. */
const LATE_MINUTE = 19 * 60 + 50;
/** Cases at the same time, each in its own context of the one browser. */
const AT_ONCE = 3;
const SETTINGS = { musicVolume: 0, sfxVolume: 0, quality: 'low', gameSpeed: 1, cameraKeys: 'qe-wasd', language: 'vi' };

const NEW_ITEM = 'wall_check_sw';

/**
 * Builds the tree into `outDir` as version `tag`: the main, English and
 * confetti chunks each get a line of their own, so their hashed names differ
 * between tags. `main` and `scene` are extra code at the top of main.ts and of
 * the 3D chunk, `oldSaves` makes the build refuse today's saves as newer ones,
 * `off` turns the kill switch on, `item` adds a wall style (NEW_ITEM) older builds
 * do not know and drop from a save.
 */
async function buildAs(outDir, tag, { version = tag, main = '', scene = '', game = '', oldSaves = false, off = false, item = false } = {}) {
  // Always set: SERVICE_WORKER in vite.config.ts may be 'off' in the repo.
  process.env.CST_SW = off ? 'off' : 'on';
  try {
    await build({
      root: ROOT,
      logLevel: 'error',
      define: { __APP_VERSION__: JSON.stringify(version) },
      build: { outDir, emptyOutDir: true },
      plugins: [
        {
          name: 'check-sw-tag',
          enforce: 'pre',
          transform(code, id) {
            const at = id.replace(ROOT, '');
            if (at === '/src/main.ts') return `${main}\n${code}\nglobalThis.__cstBuild = ${JSON.stringify(tag)};\n`;
            if (at === '/src/render/scene/index.ts' && scene) return `${scene}\n${code}`;
            if (at === '/src/game.ts' && game) return `${game}\n${code}`;
            if (at === '/src/save/slots.ts' && oldSaves) {
              const old = code.replace(/SAVE_VERSION = (\d+)/, (_, n) => `SAVE_VERSION = ${n - 1}`);
              if (old === code) throw new Error('check-sw: SAVE_VERSION is not in slots.ts');
              return old;
            }
            if (at === '/src/sim/data/styles.ts' && item) {
              const more = code.replace(/(\{ id: )'wall_mint'(.*\n)/, (line, a, b) => `${a}'${NEW_ITEM}'${b}  ${line}`);
              if (more === code) throw new Error('check-sw: wall_mint is not in styles.ts');
              return more;
            }
            if (at === '/src/ui/fx/confetti.ts' || at === '/src/i18n/en.ts') return `${code}\nglobalThis.__cstLazy = ${JSON.stringify(tag)};\n`;
            return null;
          },
        },
      ],
    });
  } finally {
    delete process.env.CST_SW;
  }
}

const chunk = (dir, name) => readdirSync(join(dir, 'assets')).find((f) => new RegExp(`^${name}-[\\w-]+\\.js$`).test(f));

/** What the browser holds for the game: registrations and cache names with their sizes. */
const held = (page) =>
  page.evaluate(async () => {
    const names = await caches.keys();
    return {
      registrations: (await navigator.serviceWorker.getRegistrations()).length,
      caches: await Promise.all(names.map(async (n) => ({ name: n, files: (await (await caches.open(n)).keys()).length }))),
    };
  });

const buildOf = (page) => page.evaluate(() => globalThis.__cstBuild);
const world = (page) => page.waitForFunction(() => performance.getEntriesByName('cst:world').length > 0, null, { timeout: WAIT_MS });
/** Polls async `fn` in the page until it is truthy (page.waitForFunction takes the promise itself as truthy). */
async function until(page, what, fn, ms = WAIT_MS) {
  const end = Date.now() + ms;
  while (!(await page.evaluate(fn))) {
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await sleep(100);
  }
}
/** The worker of this page's build is active and in charge. */
const installed = (page) => until(page, 'the worker to be active', async () => (await navigator.serviceWorker.getRegistration())?.active?.state === 'activated' && navigator.serviceWorker.controller !== null);
/** What the hourly check of an open tab does (appUpdate.ts check()). */
const askForUpdate = (page) => page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update().then(() => 'ok', (e) => String(e)));
const oneCache = (page) => until(page, 'one cache', async () => (await caches.keys()).length === 1, 10_000).then(() => true, () => false);
/** Bytes the browser counts for the game. */
const usage = (page) => page.evaluate(async () => (await navigator.storage.estimate()).usage);
/**
 * Leaves the game `spare` bytes more storage than it uses now, or lifts the limit
 * without `spare`. The limit lasts as long as the DevTools session, so it is held
 * by a blank page: a page of the game would count as an open window.
 */
async function limiter(context, origin) {
  const cdp = await context.newCDPSession(await context.newPage());
  return async (spare) => {
    if (spare === undefined) return void (await cdp.send('Storage.overrideQuotaForOrigin', { origin }));
    const { usage } = await cdp.send('Storage.getUsageAndQuota', { origin });
    await cdp.send('Storage.overrideQuotaForOrigin', { origin, quotaSize: Math.round(usage) + spare });
    const now = await cdp.send('Storage.getUsageAndQuota', { origin });
    if (!now.overrideActive) throw new Error('check-sw: the storage limit is not on');
  };
}
/** As in the issue: less than a build takes (about 2.3 MB). */
const SPARE = 600_000;
/** Whether every save of the game in this browser owns NEW_ITEM; false without a save. */
const hasItem = (page) =>
  page.evaluate((id) => {
    const saves = Object.keys(localStorage).filter((k) => k.startsWith('cst3d:save:')).map((k) => JSON.parse(localStorage.getItem(k))).filter((f) => f?.state);
    return saves.length > 0 && saves.every((f) => f.state.styles?.owned?.includes(id));
  }, NEW_ITEM);
/** Gives the saves NEW_ITEM, as bought in the new build. */
const giveItem = (page) =>
  page.evaluate((id) => {
    for (const k of Object.keys(localStorage).filter((k) => k.startsWith('cst3d:save:'))) {
      const file = JSON.parse(localStorage.getItem(k));
      if (!file?.state) continue;
      const { chosen = {}, owned = [], unlocked = [] } = file.state.styles ?? {};
      file.state.styles = { chosen, owned: [...owned, id], unlocked };
      localStorage.setItem(k, JSON.stringify(file));
    }
  }, NEW_ITEM);
/** The update check of this page has ended: nothing is being installed. */
const settled = (page) => until(page, 'the install to end', async () => !(await navigator.serviceWorker.getRegistration())?.installing);
const clock = (page) => page.locator('.hud [data-stat="clock"]').textContent();

async function main() {
  const lock = await acquirePerfLock(ROOT, { label: 'check-sw' });
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'cst-sw-')));
  const dirs = Object.fromEntries(['v1', 'v2', 'v3', 'off', 'broken', 'noscene', 'nogame', 'old', 'mixed'].map((d) => [d, join(tmp, d)]));
  let browser;
  const rows = [];
  try {
    // An older version than every player note, so the notes of v2 are news to it.
    await buildAs(dirs.v1, 'v1', { version: '0.0.1' });
    await buildAs(dirs.v2, 'v2', { item: true });
    await buildAs(dirs.v3, 'v3', { item: true });
    await buildAs(dirs.off, 'off', { off: true });
    await buildAs(dirs.broken, 'broken', { main: "if (!globalThis.__never) throw new Error('check-sw: broken build');" });
    await buildAs(dirs.noscene, 'noscene', { scene: "if (!globalThis.__never) throw new Error('check-sw: broken scene');" });
    await buildAs(dirs.nogame, 'nogame', { game: "if (!globalThis.__never) throw new Error('check-sw: broken game');" });
    await buildAs(dirs.old, 'old', { oldSaves: true });
    cpSync(dirs.v2, dirs.mixed, { recursive: true });
    cpSync(join(dirs.v1, 'index.html'), join(dirs.mixed, 'index.html'));

    const mods = await loadSim(ROOT, { transfer: '/src/save/transfer.ts' });
    const state = newGame(mods);
    state.phase = 'peak';
    state.minute = 12 * 60;
    const save = saveText(mods.save, state, Date.now() - 60_000);
    // The last minutes of a day, for the cases that need its end.
    state.minute = LATE_MINUTE;
    const lateSave = saveText(mods.save, state, Date.now() - 60_000);
    const payload = await mods.transfer.encodeTransfer(save.text);

    browser = await launchBrowser({ headless: process.env.SW_HEADED !== '1' });

    /** One case: its own server and browser profile. `run` gets helpers and returns the list of failures. */
    const only = process.env.SW_ONLY?.split(',');
    const queue = [];
    const runCase = (name, run, { late = false } = {}) => {
      if (!only || only.includes(name)) queue.push(() => runOne(name, run, late ? lateSave : save));
    };
    const runOne = async (name, run, save) => {
      const server = await startPages({ dir: dirs.v1, maxAge: 600 });
      const context = await browser.newContext({ serviceWorkers: 'allow', viewport: { width: 1280, height: 800 } });
      await context.addInitScript(
        ({ save, settings }) => {
          // The sandboxed iframe has no storage.
          if (self.origin === 'null') return;
          // Was the Main Menu on the screen at any frame of this load?
          const look = () => {
            if (document.querySelector('nav.w-menu')?.checkVisibility()) globalThis.__menuSeen = true;
            requestAnimationFrame(look);
          };
          requestAnimationFrame(look);
          if (!localStorage.getItem('cst3d:settings')) localStorage.setItem('cst3d:settings', JSON.stringify(settings));
          // Once per profile: later loads must see what the game saved itself.
          if (!localStorage.getItem('check-sw:seeded')) {
            localStorage.setItem('check-sw:seeded', '1');
            localStorage.setItem(save.key, save.text);
          }
        },
        { save, settings: SETTINGS },
      );
      const errors = [];
      const open = async (hash = '') => {
        const page = await context.newPage();
        page.on('pageerror', (e) => errors.push(String(e)));
        await page.goto(server.url + hash);
        await world(page);
        return page;
      };
      /** First visit: the build is served from the network and its worker installed. */
      const firstVisit = async () => {
        const page = await open();
        await installed(page);
        return page;
      };
      const resume = async (page) => {
        await page.locator('nav.w-menu .btn-primary:visible').click();
        await page.locator('.hud [data-action="pause"]').waitFor();
      };
      const cardOf = (page) => page.locator('.w-delivery:visible');
      /** The card stands at its place: it takes no press in its first 0.4 s (CARD_GUARD_MS), and Playwright takes the turn of its bounce for a stop. */
      const cardUp = async (page) => {
        await cardOf(page).waitFor({ timeout: WAIT_MS });
        await cardOf(page).evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
      };
      const takeOf = (page) => cardOf(page).locator('[data-action="update"]');
      const dayOf = (page) => page.locator('.hud [data-stat="day"]').textContent();
      const ready = (page) => until(page, 'the new build to wait', async () => Boolean((await navigator.serviceWorker.getRegistration())?.waiting));
      /** After "Nhận hàng": the game is open again by itself, the menu never showed. */
      const back = async (page) => {
        await page.locator('.hud [data-action="pause"]').waitFor({ timeout: WAIT_MS });
        check(!(await page.evaluate(() => globalThis.__menuSeen)), 'the save opens by itself, without the menu');
      };
      /** Plays the late save to its report; nothing about a build before that. */
      const toReport = async (page) => {
        // Hidden while another tab was in front: the day is paused.
        const go = page.locator('.w-pause .btn-primary');
        if (await go.isVisible()) await go.click();
        await page.evaluate(() => {
          globalThis.__early = 0;
          const look = () => {
            if (document.querySelector('.w-delivery')?.checkVisibility() || [...document.querySelectorAll('.toast')].some((t) => /bản mới|hàng mới về/i.test(t.textContent))) globalThis.__early++;
            if (globalThis.__early !== null) requestAnimationFrame(look);
          };
          look();
        });
        await page.keyboard.press('Digit4');
        await page.locator('.rpt-layer:not([hidden]) [data-action="next-day"]').waitFor({ timeout: 60_000 });
        const early = await page.evaluate(() => {
          const n = globalThis.__early;
          globalThis.__early = null;
          return n;
        });
        check(early === 0, 'nothing shown from opening to the report');
      };
      /** …then "Sang ngày mới": the card is up. */
      const toNight = async (page) => {
        await toReport(page);
        await page.locator('.rpt-layer:not([hidden]) [data-action="next-day"]').click();
        await cardUp(page);
      };
      /** The shop stands on the morning of the day after the late save. */
      const isMorning = (page) => page.locator('.hud [data-action="open"]').waitFor({ timeout: 5000 }).then(async () => /^Ngày 2\b/.test(await dayOf(page)), () => false);
      const press = (page, button) => Promise.all([page.waitForEvent('load', { timeout: WAIT_MS }), button.click()]);
      /** Plays the saved day for a moment and lets the game save it, as when the tab closes. */
      const play = async (page) => {
        await resume(page);
        const at = await clock(page);
        await page.waitForFunction((t) => document.querySelector('.hud [data-stat="clock"]').textContent !== t, at, { timeout: WAIT_MS });
        await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
      };
      /** v1 in the cache, v2 deployed and installed without room; its notice shows in the page returned. */
      const cramped = async () => {
        const limit = await limiter(context, new URL(server.url).origin);
        const page = await firstVisit();
        // Offline must mean the worker's caches, not the browser's HTTP cache.
        server.state.maxAge = 0;
        await limit(SPARE);
        server.state.dir = dirs.v2;
        await askForUpdate(page);
        await page.locator('.w-menu [data-menu-line="update"]').waitFor({ timeout: WAIT_MS });
        return page;
      };
      const takeUpdate = async (page) => {
        await Promise.all([page.waitForEvent('load', { timeout: WAIT_MS }), page.locator('.w-menu [data-menu-line="update"] [data-action="update"]').click()]);
        await world(page);
      };
      /**
       * Plays the newer build of `page` with an item of its own, closes every tab, comes
       * back with the server down and plays whatever opens, then reads the save online.
       */
      const keepsSave = async (page, build, offline) => {
        check((await buildOf(page)) === build, `${build} opens`);
        await giveItem(page);
        await play(page);
        check(await hasItem(page), `${build} plays and saves its new item`);
        // Only what the worker does at the start counts: give it time, as a real visit does.
        await sleep(2000);
        for (const p of context.pages()) if (p.url().startsWith(server.url)) await p.close();
        await server.stop();
        const off = await context.newPage();
        const opened = await off.goto(server.url).then(() => true, () => false);
        let got = 'nothing';
        if (opened) {
          await world(off);
          got = await buildOf(off);
          await play(off);
        }
        await off.close();
        const back = await startPages({ dir: server.state.dir, maxAge: 0, port: server.port });
        try {
          const last = await open();
          check(await hasItem(last), `the item is still in the save after a visit offline, which opened ${got}`);
          check(offline.includes(got), `offline opens ${offline.join(' or ')} (${got})`);
          // Chrome gives back the space of deleted caches once it stops the worker, as it does when idle.
          const cdp = await context.newCDPSession(last);
          await cdp.send('ServiceWorker.enable');
          await cdp.send('ServiceWorker.stopAllWorkers');
          await last.reload();
          await world(last);
          const kept = await until(last, 'the build to be kept', async () => (await caches.keys()).length === 1 && Boolean(await caches.match('./', { ignoreVary: true }))).then(() => true, () => false);
          check(kept && (await buildOf(last)) === build, `the next visit online keeps ${build}, and only it (${JSON.stringify((await held(last)).caches)})`);
        } finally {
          await back.stop();
        }
      };
      const fails = [];
      const notes = [];
      const check = (ok, what) => (ok ? notes : fails).push(what);
      try {
        await run({ server, context, open, firstVisit, resume, check, errors, notes, cramped, takeUpdate, keepsSave, dayOf, cardUp, cardOf, takeOf, ready, toReport, toNight, isMorning, press, back });
        check(errors.length === 0, `page errors: ${errors.join(' | ') || 'none'}`);
      } catch (err) {
        fails.push(String(err?.message ?? err).split('\n')[0]);
      } finally {
        await context.close();
        await server.stop();
      }
      rows.push({ name, pass: fails.length === 0, notes, fails });
      console.log(`${fails.length === 0 ? 'PASS' : 'FAIL'} ${name}${fails.length ? `: ${fails.join('; ')}` : ` (${notes.join('; ')})`}`);
    };

    runCase('first', async ({ server, open, check }) => {
      const page = await open();
      const early = server.state.requests.some((r) => r.path === 'sw.js');
      check(!early || (await page.evaluate(() => performance.getEntriesByName('cst:world').length > 0)), 'sw.js asked for after cst:world');
      await installed(page);
      const h = await held(page);
      check(h.registrations === 1 && h.caches.length === 1, `1 registration, 1 cache (${JSON.stringify(h)})`);
      await sleep(1000);
      check(await page.locator('.w-menu [data-menu-line="update"]').isHidden(), 'no update notice on a first visit');
    });

    runCase('offline', async ({ server, context, firstVisit, open, resume, check }) => {
      const page = await firstVisit();
      await page.close();
      await server.stop();
      let refused = false;
      await fetch(server.url).catch(() => (refused = true));
      check(refused, 'server is down');
      const off = await open();
      check((await buildOf(off)) === 'v1', 'page and 3D scene open with the server down');
      await resume(off);
      const from = await clock(off);
      await off.waitForFunction((t) => document.querySelector('.hud [data-stat="clock"]').textContent !== t, from, { timeout: WAIT_MS });
      check(true, `Tiếp tục opens the saved day at ${from}`);
      for (const name of ['en', 'confetti', 'weekCard']) {
        const file = chunk(dirs.v1, name);
        check(await off.evaluate((f) => import(f).then(() => true, () => false), new URL(`assets/${file}`, server.url).href), `${name} chunk loads offline`);
      }
      await off.evaluate(() => localStorage.setItem('cst3d:settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('cst3d:settings')), language: 'en' })));
      await off.close();
      const en = await open();
      check((await en.locator('html').getAttribute('lang')) === 'en', 'the game opens in English offline');
      // The other cases run at Thấp, which draws no Blender model (#266).
      await context.addInitScript(() => localStorage.setItem('cst3d:settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('cst3d:settings')), quality: 'medium' })));
      const medium = await open();
      check(await medium.waitForFunction(() => performance.getEntriesByName('cst:models').length > 0, null, { timeout: WAIT_MS }).then(() => true, () => false), 'the Blender models come from the cache at Vừa');
    });

    runCase('update', async ({ server, firstVisit, resume, check, dayOf, cardOf, takeOf, ready, toNight, isMorning, press, back }) => {
      const page = await firstVisit();
      await resume(page);
      await page.evaluate(() => (window.__sameLoad = true));
      server.state.dir = dirs.v2;
      check((await askForUpdate(page)) === 'ok', 'update check ran');
      await ready(page);
      const at = await clock(page);
      await sleep(3000);
      check((await cardOf(page).count()) === 0 && (await page.evaluate(() => window.__sameLoad === true)) && (await clock(page)) !== at, `no reload and no notice by itself: the day went on from ${at} to ${await clock(page)}`);
      await toNight(page);
      await press(page, takeOf(page));
      await world(page);
      check((await buildOf(page)) === 'v2', 'Nhận hàng starts the new build');
      check(await oneCache(page), `one cache left (${JSON.stringify((await held(page)).caches)})`);
      await back(page);
      check((await isMorning(page)) && (await page.evaluate(() => sessionStorage.length)) === 0, `the next day starts (${await dayOf(page)}), the mark is gone`);
    }, { late: true });

    runCase('mark', async ({ server, firstVisit, resume, check, cardOf, takeOf, ready, toNight, isMorning, press, back }) => {
      const page = await firstVisit();
      await resume(page);
      server.state.dir = dirs.v2;
      await askForUpdate(page);
      await ready(page);
      await toNight(page);
      await press(page, takeOf(page));
      await world(page);
      await back(page);
      for (const mark of [null, '{"slot":"line:gone","from":"v1"}', '{']) {
        await page.evaluate((m) => m && sessionStorage.setItem('cst3d:return', m), mark);
        await page.reload();
        await world(page);
        await page.locator('nav.w-menu .btn-primary:visible').waitFor({ timeout: WAIT_MS });
        await sleep(500);
        check(await page.locator('nav.w-menu').isVisible(), `${mark ?? 'no mark'}: the menu opens`);
      }
      await resume(page);
      check(await isMorning(page), 'and Tiếp tục opens the same morning');
    }, { late: true });

    runCase('nonet', async ({ server, context, firstVisit, resume, check, cardOf, takeOf, ready, toNight, isMorning, press, back }) => {
      const limit = await limiter(context, new URL(server.url).origin);
      const page = await firstVisit();
      server.state.maxAge = 0;
      await limit(SPARE);
      await resume(page);
      server.state.dir = dirs.v2;
      await askForUpdate(page);
      await ready(page);
      let loads = 0;
      page.on('load', () => loads++);
      await toNight(page);
      check((await cardOf(page).textContent()).includes('Máy sắp đầy'), 'the card says that the next start needs a network');
      await server.stop();
      await takeOf(page).click();
      await cardOf(page).getByText('Hàng chưa tới, mai có lại.').waitFor({ timeout: WAIT_MS });
      // Longer than apply() waits for the new worker (TAKE_OVER_MS).
      await sleep(4000);
      check(loads === 0 && (await buildOf(page)) === 'v1', `no reload (${loads})`);
      await cardOf(page).locator('[data-action="update-later"]').click();
      check(await isMorning(page), 'the next day starts in the old build');
    }, { late: true });

    runCase('slownet', async ({ context, server, firstVisit, resume, check, cardOf, takeOf, ready, toNight }) => {
      const limit = await limiter(context, new URL(server.url).origin);
      const page = await firstVisit();
      await limit(SPARE);
      await resume(page);
      server.state.dir = dirs.v2;
      await askForUpdate(page);
      await ready(page);
      await toNight(page);
      let loads = 0;
      page.on('load', () => loads++);
      // Asked by the page itself (HEAD), so the route sees it; never answered.
      await page.route('**/*', (route) => (route.request().method() === 'HEAD' ? undefined : route.continue()));
      const from = Date.now();
      await takeOf(page).click();
      await cardOf(page).getByText('Hàng chưa tới, mai có lại.').waitFor({ timeout: WAIT_MS });
      const ms = Date.now() - from;
      check(ms >= 2900 && ms < 5000 && loads === 0, `a site that does not answer is given up after ${ms} ms, with no reload (${loads})`);
    }, { late: true });

    runCase('cached', async ({ server, firstVisit, resume, check, cardOf, takeOf, ready, toNight, isMorning, press, back }) => {
      const page = await firstVisit();
      server.state.maxAge = 0;
      await resume(page);
      server.state.dir = dirs.v2;
      await askForUpdate(page);
      await ready(page);
      await toNight(page);
      check(!(await cardOf(page).textContent()).includes('Máy sắp đầy'), 'nothing about the storage');
      await server.stop();
      await press(page, takeOf(page));
      await world(page);
      check((await buildOf(page)) === 'v2', 'the new build opens with the server down');
      await back(page);
      check(await isMorning(page), 'on the next day');
    }, { late: true });

    runCase('notes', async ({ server, firstVisit, resume, check, cardOf, takeOf, ready, toNight, isMorning }) => {
      const page = await firstVisit();
      await resume(page);
      server.state.dir = dirs.v2;
      await askForUpdate(page);
      await ready(page);
      await toNight(page);
      const text = (await cardOf(page).locator('li').allTextContents()).join('\n');
      const want = JSON.parse(readFileSync(join(ROOT, 'src/data/player-notes.json'), 'utf8')).flatMap((n) => n.vi).slice(0, 3).join('\n');
      check(text === want, `the card shows the notes of the new build: ${JSON.stringify(text)}`);
      check(!server.state.requests.some((r) => r.path.includes('player-notes')), 'with no download of their own');
    }, { late: true });

    runCase('later', async ({ server, firstVisit, resume, check, cardOf, takeOf, ready, toNight, isMorning }) => {
      const page = await firstVisit();
      await resume(page);
      server.state.dir = dirs.v2;
      await askForUpdate(page);
      await ready(page);
      await toNight(page);
      await cardOf(page).locator('[data-action="update-later"]').click();
      check(await isMorning(page), 'the next day starts at once');
      await page.locator('.hud [data-action="open"]').click();
      const at = await clock(page);
      await page.waitForFunction((t) => document.querySelector('.hud [data-stat="clock"]').textContent !== t, at, { timeout: WAIT_MS });
      check((await buildOf(page)) === 'v1', `the day opens in the old build (${await clock(page)})`);
      await toNight(page);
      check(true, 'the box is back the evening after');
    }, { late: true });

    runCase('nosave', async ({ server, firstVisit, resume, check, cardOf, takeOf, ready, toNight, isMorning }) => {
      const page = await firstVisit();
      let loads = 0;
      page.on('load', () => loads++);
      await resume(page);
      server.state.dir = dirs.v2;
      await askForUpdate(page);
      await ready(page);
      await toNight(page);
      await page.evaluate(() => {
        Storage.prototype.setItem = () => {
          throw new DOMException('full', 'QuotaExceededError');
        };
      });
      await takeOf(page).click();
      const failed = cardOf(page).getByText('Chưa cất được sổ hôm nay');
      await failed.waitFor({ timeout: WAIT_MS });
      await takeOf(page).click({ timeout: WAIT_MS });
      await failed.waitFor({ timeout: WAIT_MS });
      // Longer than apply() waits for the new worker (TAKE_OVER_MS).
      await sleep(4000);
      check(loads === 0 && (await buildOf(page)) === 'v1', `the save fails twice: no reload (${loads}), the old build goes on`);
    }, { late: true });

    runCase('panel', async ({ server, firstVisit, resume, check, cardUp, cardOf, takeOf, ready, toReport, isMorning, press, back }) => {
      const page = await firstVisit();
      await resume(page);
      server.state.dir = dirs.v2;
      await askForUpdate(page);
      await ready(page);
      await toReport(page);
      const link = page.locator('.rpt-layer:not([hidden]) [data-goto]').first();
      const panel = await link.getAttribute('data-goto');
      await link.click();
      await cardUp(page);
      await press(page, takeOf(page));
      await world(page);
      await back(page);
      check(await isMorning(page), 'the next day starts');
      const title = await page.locator(`.dock [data-panel="${panel}"]`).textContent();
      const shown = await page.locator('#ui > .panel:visible').count();
      check(shown === 1, `with the panel of the link open: ${panel} (${title.trim()})`);
    }, { late: true });

    runCase('pause', async ({ server, firstVisit, resume, check, ready, press, back }) => {
      const page = await firstVisit();
      await resume(page);
      await page.locator('.hud [data-action="pause"]').click();
      const line = page.locator('.w-pause [data-menu-line="update"]');
      check(await line.isHidden(), 'no line without a newer build');
      server.state.dir = dirs.v2;
      await askForUpdate(page);
      await ready(page);
      await line.waitFor({ timeout: WAIT_MS });
      const at = await clock(page);
      await press(page, line.locator('[data-action="update"]'));
      await world(page);
      check((await buildOf(page)) === 'v2', 'the new build');
      await back(page);
      const min = (t) => t.split(':').reduce((h, m) => h * 60 + Number(m), 0);
      const now = await clock(page);
      check(min(now) - min(at) >= 0 && min(now) - min(at) <= 10, `back to the same minute: ${at}, ${now} once the shop is up`);
    });

    runCase('tabs', async ({ server, firstVisit, open, resume, check, cardOf, takeOf, toNight, isMorning, press }) => {
      const a = await firstVisit();
      const b = await open();
      await resume(b);
      await b.evaluate(() => (window.__sameLoad = true));
      const old = new URL(`assets/${chunk(dirs.v1, 'confetti')}`, server.url).href;
      server.state.dir = dirs.v2;
      check((await fetch(old)).status === 404, 'the server no longer has the old confetti chunk');
      await a.bringToFront();
      await askForUpdate(a);
      const line = a.locator('.w-menu [data-menu-line="update"]');
      await line.waitFor({ timeout: WAIT_MS });
      await Promise.all([a.waitForEvent('load', { timeout: WAIT_MS }), line.locator('[data-action="update"]').click()]);
      await world(a);
      check((await buildOf(a)) === 'v2', 'tab A runs the new build');
      await sleep(3000);
      check((await b.evaluate(() => window.__sameLoad === true)) && (await buildOf(b)) === 'v1', 'tab B was not reloaded');
      check((await held(a)).caches.length === 2, 'the old cache stays while tab B is open');
      const got = await b.evaluate((u) => import(u).then(() => globalThis.__cstLazy, (e) => String(e)), old);
      check(got === 'v1', `tab B imports its old lazy chunk (${got})`);
      await b.bringToFront();
      // Hidden while A was in front, so the day is paused, as for any hidden tab.
      const go = b.locator('.w-pause .btn-primary');
      if (await go.isVisible()) await go.click();
      const at = await clock(b);
      await b.waitForFunction((t) => document.querySelector('.hud [data-stat="clock"]').textContent !== t, at, { timeout: WAIT_MS });
      await toNight(b);
      check(true, 'tab B plays on and has the box at the end of the day');
      await a.close();
      await press(b, takeOf(b));
      await world(b);
      check((await buildOf(b)) === 'v2' && (await oneCache(b)), 'tab B reloads into the new build when asked; one cache left');
    }, { late: true });

    runCase('menu', async ({ server, firstVisit, open, check }) => {
      const page = await firstVisit();
      await page.close();
      server.state.dir = dirs.v2;
      const next = await open();
      check((await buildOf(next)) === 'v1', 'the next visit shows the cached build at once');
      const line = next.locator('.w-menu [data-menu-line="update"]');
      await line.waitFor({ timeout: WAIT_MS });
      check(true, 'the menu says a new build is ready, with no click');
      await next.close();
      const last = await open();
      check((await buildOf(last)) === 'v2', 'closing every tab is enough: the visit after runs the new build');
      check(await oneCache(last), 'one cache left');
    });

    runCase('link', async ({ firstVisit, open, server, check }) => {
      const page = await firstVisit();
      await page.close();
      const before = server.state.requests.length;
      const linked = await open(`#save=${payload}`);
      const group = linked.locator('[data-group="link"]');
      await group.waitFor({ timeout: WAIT_MS });
      const pages = server.state.requests.slice(before).filter((r) => r.path === 'index.html' && r.method === 'GET').length;
      check(pages === 0, 'the page came from the worker');
      await group.locator('[data-import-slot="1"]').waitFor({ timeout: WAIT_MS });
      check(!(await linked.evaluate(() => location.hash)), 'Tải game offers the save of the link and the address drops it');
    });

    runCase('newer', async ({ server, context, check }) => {
      server.state.dir = dirs.old;
      const first = await context.newPage();
      await first.goto(server.url);
      await world(first);
      await installed(first);
      await first.close();
      server.state.dir = dirs.v2;
      const page = await context.newPage();
      await page.goto(`${server.url}#save=${payload}`);
      await world(page);
      check((await buildOf(page)) === 'old', 'the link opens on the old build');
      await page.locator('[data-group="link"] .is-error').waitFor({ timeout: WAIT_MS });
      check((await page.evaluate(() => location.hash)) === `#save=${payload}`, 'which refuses it and keeps it on the address');
      await until(page, 'the new build to take over', async () => (await navigator.serviceWorker.getRegistration()).waiting === null && (await caches.keys()).length === 2);
      await sleep(500);
      check((await buildOf(page)) === 'old', 'no reload by itself');
      await page.reload();
      await world(page);
      check((await buildOf(page)) === 'v2', 'a plain reload opens the new build');
      await page.locator('[data-group="link"] [data-import-slot="1"]').waitFor({ timeout: WAIT_MS });
      check(true, 'which offers the save of the link');
    });

    runCase('noscene', async ({ server, context, firstVisit, check, errors }) => {
      const page = await firstVisit();
      await page.close();
      server.state.dir = dirs.noscene;
      const next = await context.newPage();
      await next.goto(server.url);
      await world(next);
      await until(next, 'the broken build to wait', async () => Boolean((await navigator.serviceWorker.getRegistration())?.waiting));
      await next.close();
      server.state.dir = dirs.v2;
      const bad = await context.newPage();
      await bad.goto(server.url);
      await bad.locator('.w-menu [data-menu-line="update"]').waitFor({ timeout: WAIT_MS });
      check((await buildOf(bad)) === 'noscene', 'the build without a scene still says that a newer one is ready');
      const retry = bad.locator('.w-menu .scene-load button:visible').first();
      await Promise.all([bad.waitForEvent('load', { timeout: WAIT_MS }), retry.click()]);
      await world(bad);
      check((await buildOf(bad)) === 'v2', 'Thử lại on the loading list loads the build on the server');
      errors.length = 0;
    });

    runCase('mixed', async ({ server, firstVisit, check, open }) => {
      const page = await firstVisit();
      server.state.dir = dirs.mixed;
      await askForUpdate(page);
      await sleep(3000);
      const h = await held(page);
      check(h.caches.length === 1 && (await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).waiting === null)), `half a deploy is not installed (${h.caches.length} cache)`);
      await page.close();
      const again = await open();
      check((await buildOf(again)) === 'v1', 'the old build still opens');
      server.state.dir = dirs.v2;
      await askForUpdate(again);
      await again.locator('.w-menu [data-menu-line="update"]').waitFor({ timeout: WAIT_MS });
      check(true, 'the whole deploy is installed at the next check');
    });

    runCase('broken', async ({ server, context, firstVisit, check, errors }) => {
      const page = await firstVisit();
      await page.close();
      server.state.dir = dirs.broken;
      const stuck = await context.newPage();
      await stuck.goto(server.url);
      await world(stuck);
      await until(stuck, 'the broken build to wait', async () => Boolean((await navigator.serviceWorker.getRegistration())?.waiting));
      await stuck.close();
      const bad = await context.newPage();
      await bad.goto(server.url);
      await bad.locator('.boot-retry').waitFor({ timeout: WAIT_MS });
      check(true, 'the broken build came from the cache and shows Thử lại');
      await context.setOffline(true);
      await Promise.all([bad.waitForEvent('load', { timeout: WAIT_MS }), bad.locator('.boot-retry').click()]);
      await bad.locator('.boot-retry').waitFor({ timeout: WAIT_MS });
      check((await held(bad)).registrations === 1, 'offline, Thử lại keeps the worker');
      await context.setOffline(false);
      server.state.dir = dirs.v2;
      await Promise.all([bad.waitForEvent('load', { timeout: WAIT_MS }), bad.locator('.boot-retry').click()]);
      await world(bad);
      check((await buildOf(bad)) === 'v2', 'Thử lại loads the build on the server');
      errors.length = 0;
    });

    runCase('both', async ({ server, firstVisit, open, check }) => {
      const a = await firstVisit();
      const b = await open();
      server.state.dir = dirs.v2;
      await askForUpdate(a);
      for (const tab of [a, b]) {
        await tab.bringToFront();
        const button = tab.locator('.w-menu [data-menu-line="update"] [data-action="update"]');
        await button.waitFor({ timeout: WAIT_MS });
        await Promise.all([tab.waitForEvent('load', { timeout: WAIT_MS }), button.click()]);
        await world(tab);
        check((await buildOf(tab)) === 'v2', 'the tab runs the new build');
      }
      check(await oneCache(b), 'one cache left with both tabs open');
    });

    runCase('damaged', async ({ server, context, firstVisit, open, check, errors }) => {
      const page = await firstVisit();
      await page.evaluate(async (main) => {
        const cache = await caches.open((await caches.keys())[0]);
        const url = (await cache.keys()).map((r) => r.url).find((u) => u.endsWith(main));
        await cache.put(url, new Response("throw new Error('check-sw: damaged file');", { headers: { 'content-type': 'text/javascript' } }));
      }, await page.evaluate(() => new URL(document.querySelector('script[type="module"][src]').src).pathname));
      await page.close();
      const bad = await context.newPage();
      await bad.goto(server.url);
      await bad.locator('.boot-retry').waitFor({ timeout: WAIT_MS });
      await Promise.all([bad.waitForEvent('load', { timeout: WAIT_MS }), bad.locator('.boot-retry').click()]);
      await world(bad);
      await installed(bad);
      await bad.close();
      const at = server.state.requests.length;
      const next = await open();
      check(!server.state.requests.slice(at).some((r) => r.path === 'index.html' && r.method === 'GET'), 'the visit after Thử lại opens from the cache');
      errors.length = 0;
    });

    runCase('full', async ({ server, context, firstVisit, open, resume, check, dayOf, cardOf, takeOf, ready, toNight, isMorning, press, back }) => {
      const limit = await limiter(context, new URL(server.url).origin);
      const page = await firstVisit();
      // Offline must mean the worker's caches, not the browser's HTTP cache.
      server.state.maxAge = 0;
      const old = (await held(page)).caches[0];
      await limit(SPARE);
      const before = await usage(page);
      await resume(page);
      let loads = 0;
      page.on('load', () => loads++);
      server.state.dir = dirs.v2;
      await askForUpdate(page);
      await ready(page);
      await toNight(page);
      const kept = (await held(page)).caches;
      check(kept.length === 1 && kept[0].name === old.name && kept[0].files === old.files, `the box is there, the old cache is whole (${JSON.stringify(kept)})`);
      const leak = (await usage(page)) - before;
      check(leak < SPARE, `the failed write leaves ${Math.round(leak / 1000)} kB counted`);
      await press(page, takeOf(page));
      await world(page);
      check((await buildOf(page)) === 'v2', 'Nhận hàng opens the new build');
      await page.evaluate((n) => (globalThis.__old = n), old.name);
      await until(page, 'the new cache in place of the old one', async () => {
        const names = await caches.keys();
        return names.length === 1 && names[0] !== globalThis.__old && Boolean(await caches.match('./', { ignoreVary: true }));
      });
      check((await held(page)).caches[0].files === old.files, 'still no room for two: the new cache took the place of the old one, whole');
      await sleep(3000);
      check(loads === 1, `one reload (${loads})`);
      check(await page.locator('.w-menu [data-menu-line="update"]').isHidden(), 'no notice on the new build');
      await back(page);
      check(await isMorning(page), `the game was saved: ${await dayOf(page)} after the reload`);
      await page.close();
      await server.stop();
      const off = await open();
      check((await buildOf(off)) === 'v2', 'with the server down the new build opens, not the old one on its save');
      await resume(off);
      check(true, 'and Tiếp tục opens the save');
    }, { late: true });

    runCase('gone', async ({ server, context, firstVisit, open, check }) => {
      const limit = await limiter(context, new URL(server.url).origin);
      const page = await firstVisit();
      server.state.maxAge = 0;
      await limit(SPARE);
      server.state.dir = dirs.v2;
      await askForUpdate(page);
      await page.locator('.w-menu [data-menu-line="update"]').waitFor({ timeout: WAIT_MS });
      await page.close();
      server.state.dir = join(tmp, 'nothing');
      check((await fetch(server.url)).status === 404, 'the site answers 404');
      const got = await buildOf(await open());
      check(got === 'v1', `the old build opens (${got})`);
    });

    runCase('third', async ({ server, context, firstVisit, open, check }) => {
      const limit = await limiter(context, new URL(server.url).origin);
      const page = await firstVisit();
      server.state.maxAge = 0;
      await limit(SPARE);
      server.state.dir = dirs.v2;
      await askForUpdate(page);
      await page.locator('.w-menu [data-menu-line="update"]').waitFor({ timeout: WAIT_MS });
      await page.close();
      server.state.dir = dirs.v3;
      const next = await open();
      check((await buildOf(next)) === 'v3', 'the second build has no cache: the page opens on the third');
      await until(next, 'the third build to wait', async () => Boolean((await navigator.serviceWorker.getRegistration())?.waiting));
      await sleep(2500);
      check(await next.locator('.w-menu [data-menu-line="update"]').isHidden(), 'no notice of the build it already runs');
      await next.close();
      const last = await open();
      check((await buildOf(last)) === 'v3' && (await oneCache(last)), 'the visit after keeps it: one cache');
    });

    runCase('nogame', async ({ server, context, firstVisit, open, check, errors }) => {
      const limit = await limiter(context, new URL(server.url).origin);
      const page = await firstVisit();
      server.state.maxAge = 0;
      await limit(SPARE);
      server.state.dir = dirs.v2;
      await askForUpdate(page);
      await page.locator('.w-menu [data-menu-line="update"]').waitFor({ timeout: WAIT_MS });
      await page.close();
      server.state.dir = dirs.nogame;
      const bad = await context.newPage();
      await bad.goto(server.url);
      await world(bad);
      await bad.locator('.w-menu [data-component="code"]').waitFor({ timeout: WAIT_MS });
      check((await buildOf(bad)) === 'nogame', 'the page opens on a build that shows the shop but not the game');
      await sleep(2500);
      await bad.close();
      errors.length = 0;
      await server.stop();
      const got = await buildOf(await open());
      check(got === 'v1', `offline the old build still opens (${got})`);
    });

    runCase('ahead', async ({ server, open, cramped, keepsSave }) => {
      await (await cramped()).close();
      server.state.dir = dirs.v3;
      await keepsSave(await open(), 'v3', ['v3']);
    });

    runCase('cutoff', async ({ server, cramped, takeUpdate, keepsSave }) => {
      const page = await cramped();
      // Only the worker asks for this chunk now.
      server.state.drop = /^assets\/confetti-/;
      await takeUpdate(page);
      await keepsSave(page, 'v2', ['nothing']);
    });

    runCase('oldtab', async ({ server, open, cramped, takeUpdate, keepsSave, check }) => {
      const page = await cramped();
      const tab = await open();
      check((await buildOf(tab)) === 'v1', 'a second tab runs the old build');
      await page.bringToFront();
      await takeUpdate(page);
      await sleep(2000);
      const got = await tab.evaluate((u) => import(u).then(() => globalThis.__cstLazy, (e) => String(e)), new URL(`assets/${chunk(dirs.v1, 'confetti')}`, server.url).href);
      check(got === 'v1', `it still finds its old lazy chunk (${got})`);
      await keepsSave(page, 'v2', ['nothing']);
    });

    runCase('retry', async ({ cramped, keepsSave }) => {
      const page = await cramped();
      // What recover() and the boot screen do; the waiting worker goes with the registration.
      await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).unregister());
      await page.reload();
      await world(page);
      await installed(page);
      // Two failed writes so far, whose space Chrome counts until the worker stops: the cache may have to wait for a later visit.
      await keepsSave(page, 'v2', ['v2', 'nothing']);
    });

    runCase('fullaway', async ({ server, context, firstVisit, open, resume, check }) => {
      const limit = await limiter(context, new URL(server.url).origin);
      const page = await firstVisit();
      server.state.maxAge = 0;
      await limit(SPARE);
      server.state.dir = dirs.v2;
      await askForUpdate(page);
      await page.locator('.w-menu [data-menu-line="update"]').waitFor({ timeout: WAIT_MS });
      await page.close();
      await server.stop();
      const off = await open();
      const got = await buildOf(off);
      check(got === 'v1', `closed without Nhận hàng, then offline: the old build opens (${got})`);
      await resume(off);
      check(true, 'and Tiếp tục opens the save');
    });

    runCase('dropped', async ({ server, context, firstVisit, open, check }) => {
      const limit = await limiter(context, new URL(server.url).origin);
      const page = await firstVisit();
      const line = page.locator('.w-menu [data-menu-line="update"]');
      server.state.dir = dirs.v2;
      server.state.drop = /^(?!sw\.js$)/;
      for (const spare of [undefined, SPARE]) {
        await limit(spare);
        const from = server.state.requests.length;
        await askForUpdate(page);
        await settled(page);
        await sleep(2000);
        const tried = server.state.requests.slice(from).filter((r) => r.path !== 'sw.js').length;
        check(tried > 0 && (await line.isHidden()) && (await held(page)).caches.length === 1, `${spare ? 'no room' : 'room'}: the download broke (${tried} files asked for), no notice, one cache`);
      }
      await page.close();
      const next = await open();
      check((await buildOf(next)) === 'v1', 'the old build still opens');
      await settled(next);
      server.state.drop = null;
      await askForUpdate(next);
      await next.locator('.w-menu [data-menu-line="update"]').waitFor({ timeout: WAIT_MS });
      check(true, 'the notice shows at the next check');
    });

    runCase('sandbox', async ({ server, context, check, errors }) => {
      const page = await context.newPage();
      page.on('pageerror', (e) => errors.push(String(e)));
      await page.setContent(`<iframe sandbox="allow-scripts" style="width:900px;height:700px" src="${server.url}"></iframe>`);
      const frame = await (await page.locator('iframe').elementHandle()).contentFrame();
      await frame.waitForFunction(() => performance.getEntriesByName('cst:world').length > 0, null, { timeout: WAIT_MS });
      check(true, 'the menu and the 3D scene open');
    });

    runCase('kill', async ({ server, firstVisit, open, resume, check, cardOf, takeOf, toNight, isMorning, press, back }) => {
      // The HTTP cache of the visit before has expired, as 10 minutes later.
      server.state.maxAge = 0;
      const page = await firstVisit();
      const before = await held(page);
      check(before.registrations === 1 && before.caches.length === 1, `before: ${JSON.stringify(before)}`);
      await page.close();
      server.state.dir = dirs.off;
      const visit = await open();
      await until(visit, 'the kill switch', async () => (await navigator.serviceWorker.getRegistrations()).length === 0 && (await caches.keys()).length === 0);
      check(true, 'one visit after the kill switch: 0 registrations, 0 caches');
      await resume(visit);
      await toNight(visit);
      check((await cardOf(visit).locator('li').allTextContents()).join() === 'Quán chạy êm hơn.', 'a worker that does not answer: one line in place of the notes');
      await press(visit, takeOf(visit));
      await world(visit);
      await back(visit);
      check((await buildOf(visit)) === 'off', 'Nhận hàng opens the build without a worker, the game goes on');
      await visit.close();
      const at = server.state.requests.length;
      const next = await open();
      await sleep(3000);
      const h = await held(next);
      const asked = server.state.requests.slice(at).map((r) => r.path);
      check((await buildOf(next)) === 'off' && asked.includes('index.html'), 'the next visit comes from the network');
      check(h.registrations === 0 && h.caches.length === 0 && !asked.includes('sw.js'), `and registers nothing: ${JSON.stringify(h)}`);
    }, { late: true });
    await Promise.all(
      Array.from({ length: AT_ONCE }, async () => {
        for (let next = queue.shift(); next; next = queue.shift()) await next();
      }),
    );
  } finally {
    await browser?.close();
    lock.release();
    rmSync(tmp, { recursive: true, force: true });
  }
  const failed = rows.filter((r) => !r.pass);
  console.log(`\n${rows.length - failed.length}/${rows.length} cases PASS`);
  if (rows.length === 0) console.log(`no case ran: SW_ONLY=${process.env.SW_ONLY}`);
  process.exitCode = failed.length > 0 || rows.length === 0 ? 1 : 0;
}

await main();
