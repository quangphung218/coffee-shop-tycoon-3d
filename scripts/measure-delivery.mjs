#!/usr/bin/env node
// Measures "Nhận hàng" (#265): from the tap on the card at the end of a day to
// the next morning in the newer build, which already has its cache.
//
//   node scripts/measure-delivery.mjs [--runs <n>] [--profile phone|desktop] [--film <dir>]
//
// Builds the working tree twice, as an old and a new version, and serves them
// behind scripts/lib/pages-server.mjs with the network and CPU of
// measure-repeat.mjs. Each run is a new browser profile: the old build opens a
// shop shortly before the end of its day, the new one is installed, the day
// ends and "Nhận hàng" is tapped. Prints the median and range in ms since the
// tap of each step (STEPS), from the button's answer to the HUD in place.
// One more run, not timed, records the screen: a frame that is almost one
// colour counts as blank and fails. --film keeps those frames as PNG files.
// Holds the machine's perf lock. Exits 1 over LIMIT_MS, on a blank frame, or when it gets darker
// again before the morning.
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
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
const PROFILES = {
  phone: { rtt: 150, mbps: 1.6, cpu: 4, context: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } },
  desktop: { rtt: 40, mbps: 20, cpu: 1, context: { viewport: { width: 1280, height: 800 } } },
};
/**
 * The issue: from the tap to the next morning, with `cst:world` of a repeat visit as its reference.
 * One second of it goes by before the new worker gets its 'activate' event, 1 s after skipWaiting() (measured
 * in Chrome 159; the handlers themselves take 1 ms), and the reload waits for that.
 */
const LIMIT_MS = 2000;
/** Share of one colour in a frame from which it counts as blank. */
const BLANK = 0.9;
/** Fall of the mean light (0 to 255) from which a frame of the morning counts as darker than one before it. */
const DARKER = 3;
const WAIT_MS = 60_000;

const argv = process.argv.slice(2);
const option = (name, fallback) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : fallback);
const runs = Math.max(1, Number(option('--runs', '5')) || 5);
const film = option('--film', null);
const profile = PROFILES[option('--profile', 'phone')];
if (!profile) throw new Error(`--profile must be one of ${Object.keys(PROFILES).join(', ')}`);
const STEPS = { button: 'Nút phản ứng', leave: 'Trang cũ rời đi', page: 'Trang mới có HTML', picture: 'Ảnh phố ở trang mới', menu: 'Script menu chạy xong', world: 'Cảnh 3D sẵn sàng', morning: 'Quán ngày mới hiện, camera bắt đầu vào', hud: 'Camera vào tới nơi, HUD vào chỗ' };

/** Runs in every page: notes when each step is first on the screen, on the clock of the machine. */
function watch() {
  const at = {};
  globalThis.__at = at;
  const now = () => performance.timeOrigin + performance.now();
  addEventListener('click', (e) => {
    if (e.target.closest?.('.w-delivery [data-action="update"]')) sessionStorage.setItem('measure:tap', String(now()));
  }, true);
  const look = () => {
    const tap = sessionStorage.getItem('measure:tap');
    const html = document.documentElement;
    if (tap && !at.button && document.querySelector('.w-delivery [aria-busy="true"]')) {
      at.button = now();
      sessionStorage.setItem('measure:button', String(at.button));
    }
    if (tap && !document.querySelector('.w-delivery [aria-busy="true"]')) {
      if (!at.picture && document.querySelector('.street-pic.is-in')) at.picture = now();
      // The way in starts with the game of the next day, on the live scene.
      if (!at.morning && html.matches('.is-opening') && document.querySelector('#scene.is-ready')) at.morning = now();
      if (!at.hud && at.morning && !html.matches('.is-opening, .hud-in') && /2/.test(document.querySelector('.hud [data-stat="day"]')?.textContent ?? '')) at.hud = now();
    }
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}

/** One profile from the first visit to the card at the end of the day; `then` gets the page. */
async function toCard(browser, dirs, save, then) {
  const server = await startPages({ dir: dirs.old, maxAge: 0, rtt: profile.rtt, mbps: profile.mbps });
  const context = await browser.newContext({ serviceWorkers: 'allow', ...profile.context });
  await context.addInitScript(
    ({ save }) => {
      if (localStorage.getItem('measure:seeded')) return;
      localStorage.setItem('measure:seeded', '1');
      localStorage.setItem('cst3d:settings', JSON.stringify({ musicVolume: 0, sfxVolume: 0, gameSpeed: 8, language: 'vi' }));
      localStorage.setItem(save.key, save.text);
    },
    { save },
  );
  await context.addInitScript(watch);
  try {
    const page = await context.newPage();
    await page.goto(server.url);
    await page.waitForFunction(() => performance.getEntriesByName('cst:world').length > 0, null, { timeout: WAIT_MS });
    const until = async (fn) => {
      const end = Date.now() + WAIT_MS;
      while (!(await page.evaluate(fn))) {
        if (Date.now() > end) throw new Error('the Service Worker did not install');
        await sleep(100);
      }
    };
    await until(async () => navigator.serviceWorker.controller !== null && (await navigator.serviceWorker.getRegistration())?.active?.state === 'activated');
    server.state.dir = dirs.next;
    await page.evaluate(async () => void (await (await navigator.serviceWorker.getRegistration()).update()));
    await until(async () => Boolean((await navigator.serviceWorker.getRegistration())?.waiting));
    await page.locator('nav.w-menu .btn-primary:visible').click();
    await page.locator('.rpt-layer:not([hidden]) [data-action="next-day"]').click({ timeout: WAIT_MS });
    const card = page.locator('.w-delivery:visible');
    await card.waitFor();
    await card.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
    // Still again: the street has made room for the card.
    await sleep(500);
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: profile.cpu });
    return await then(page, cdp);
  } finally {
    await context.close();
    await server.stop();
  }
}

const tapOf = (page) => page.locator('.w-delivery [data-action="update"]').click();
const arrived = (page) => page.waitForFunction(() => globalThis.__at?.hud, null, { timeout: WAIT_MS });

const lock = await acquirePerfLock(ROOT, { label: 'measure-delivery' });
const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'cst-delivery-')));
let browser;
try {
  const dirs = { old: join(tmp, 'old'), next: join(tmp, 'next') };
  await build({ root: ROOT, logLevel: 'error', define: { __APP_VERSION__: '"0.0.1"' }, build: { outDir: dirs.old, emptyOutDir: true } });
  await build({ root: ROOT, logLevel: 'error', define: { __APP_VERSION__: '"999.0.0"' }, build: { outDir: dirs.next, emptyOutDir: true } });
  const mods = await loadSim(ROOT, {});
  const state = newGame(mods);
  Object.assign(state, { phase: 'peak', minute: 19 * 60 + 55 });
  const save = saveText(mods.save, state, Date.now() - 60_000);

  browser = await launchBrowser({ requireGpu: process.env.MEDIA_GPU !== 'any' });
  const times = Object.fromEntries(Object.keys(STEPS).map((k) => [k, []]));
  for (let run = 0; run < runs; run++) {
    await toCard(browser, dirs, save, async (page) => {
      await tapOf(page);
      await arrived(page);
      const got = await page.evaluate(() => ({ ...globalThis.__at, button: Number(sessionStorage.getItem('measure:button')), tap: Number(sessionStorage.getItem('measure:tap')),
        ...Object.fromEntries([['leave', 0], ['page', performance.getEntriesByType('navigation')[0].responseEnd], ...['menu', 'world'].map((m) => [m, performance.getEntriesByName(`cst:${m}`)[0].startTime])].map(([k, ms]) => [k, performance.timeOrigin + ms])),
      }));
      for (const k of Object.keys(STEPS)) times[k].push(got[k] - got.tap);
    });
  }

  // `morning`: of this very run, which may be faster or slower than the timed ones.
  const { frames, morning } = await toCard(browser, dirs, save, async (page, cdp) => {
    const list = [];
    cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
      list.push({ data, at: metadata.timestamp * 1000 });
      void cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => undefined);
    });
    await cdp.send('Page.startScreencast', { format: 'png', maxWidth: 390, maxHeight: 844, everyNthFrame: 1 });
    const from = Date.now();
    await tapOf(page);
    await arrived(page);
    await cdp.send('Page.stopScreencast');
    const morning = await page.evaluate(() => globalThis.__at.morning);
    return { frames: list.map((f) => ({ ...f, at: Math.round(f.at - from) })), morning: morning - from };
  });
  const reader = await (await browser.newContext()).newPage();
  /** Of each frame: the share of the most common colour, in steps of 16 a channel, and the mean light (0 to 255). */
  const seen = await reader.evaluate(async (list) => {
    const out = [];
    for (const data of list) {
      const img = new Image();
      img.src = `data:image/png;base64,${data}`;
      await img.decode();
      const c = Object.assign(document.createElement('canvas'), { width: 78, height: 168 });
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0, c.width, c.height);
      const d = g.getImageData(0, 0, c.width, c.height).data;
      const n = new Map();
      let light = 0;
      for (let i = 0; i < d.length; i += 4) {
        const key = ((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4);
        n.set(key, (n.get(key) ?? 0) + 1);
        light += (d[i] + d[i + 1] + d[i + 2]) / 3;
      }
      out.push({ flat: Math.max(...n.values()) / (d.length / 4), light: light / (d.length / 4) });
    }
    return out;
  }, frames.map((f) => f.data));
  if (film) {
    mkdirSync(film, { recursive: true });
    frames.forEach((f, i) => writeFileSync(join(film, `film-${String(i).padStart(3, '0')}-${f.at}ms.png`), Buffer.from(f.data, 'base64')));
  }
  const flat = seen.map((f) => f.flat);
  const blank = frames.filter((_, i) => flat[i] >= BLANK);
  // The day only ever comes up: from the new page's first frame, the first after the longest stop, to the way in.
  const first = 1 + frames.slice(1).reduce((best, f, i) => (f.at - frames[i].at > frames[best + 1].at - frames[best].at ? i : best), 0);
  let most = 0;
  const darker = frames.filter((f, i) => {
    if (i < first || f.at > morning + 200) return false;
    most = Math.max(most, seen[i].light);
    return seen[i].light < most - DARKER;
  });

  const cell = (xs) => {
    const s = [...xs].sort((a, b) => a - b);
    return `${Math.round(s[Math.floor(s.length / 2)])} (${Math.round(s[0])}–${Math.round(s.at(-1))})`;
  };
  console.log(`\nProfile ${option('--profile', 'phone')}: ${profile.rtt} ms RTT, ${profile.mbps} Mbps, CPU ${profile.cpu}x. ${runs} runs, median (min–max), ms since the tap.\n`);
  console.log('| Bước | ms |\n| --- | --- |');
  for (const [k, label] of Object.entries(STEPS)) console.log(`| ${label} | ${cell(times[k])} |`);
  console.log(`\n${frames.length} frames recorded, ${blank.length} blank${blank.length ? ` (at ${blank.map((f) => f.at).join(', ')} ms)` : ''}; the flattest has ${Math.round(Math.max(...flat) * 100)} % of one colour. ${darker.length} darker than one before${darker.length ? ` (at ${darker.map((f) => f.at).join(', ')} ms)` : ''}.`);
  const over = Math.max(...times.morning) > LIMIT_MS;
  if (over) console.log(`FAIL: the next morning takes over ${LIMIT_MS} ms`);
  process.exitCode = over || blank.length > 0 || darker.length > 0 ? 1 : 0;
} finally {
  await browser?.close();
  lock.release();
  rmSync(tmp, { recursive: true, force: true });
}
