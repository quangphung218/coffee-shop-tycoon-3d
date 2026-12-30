#!/usr/bin/env node
// Measures how fast the game opens on a first visit, on a visit after the
// HTTP cache has expired (GitHub Pages: 10 minutes), and with the server down
// (#193).
//
//   node scripts/measure-repeat.mjs [--base <git-ref>] [--runs <n>] [--profile phone|desktop]
//
// Builds the working tree (and <git-ref> with --base) and serves each behind
// scripts/lib/pages-server.mjs, which models the network: one round trip per
// response, a shared bandwidth, ETag and 304. `max-age=0` stands for an
// expired cache. Each run is one browser profile per build, the builds taking
// turns: first visit, wait for the worker (if the build has one), repeat
// visit, then the server is stopped and the page opened again. Prints the
// median and range of the `cst:menu` and `cst:world` marks, ms since
// navigation, and of the moment the 18th bulb lights: from then on a tap on a
// play button opens the shop. Holds the machine's perf lock.
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { launchBrowser } from './lib/browser.mjs';
import { buildRef } from './lib/capture.mjs';
import { startPages } from './lib/pages-server.mjs';
import { acquirePerfLock } from './lib/perf-lock.mjs';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const PROFILES = {
  phone: { rtt: 150, mbps: 1.6, cpu: 4, context: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } },
  desktop: { rtt: 40, mbps: 20, cpu: 1, context: { viewport: { width: 1280, height: 800 } } },
};
const VISITS = ['First visit', 'Repeat after 10 min', 'Offline'];
const WAIT_MS = 60_000;

const argv = process.argv.slice(2);
const option = (name, fallback) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : fallback);
const runs = Math.max(1, Number(option('--runs', '5')) || 5);
const base = option('--base', null);
const profile = PROFILES[option('--profile', 'phone')];
if (!profile) throw new Error(`--profile must be one of ${Object.keys(PROFILES).join(', ')}`);

const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const cell = (xs) => (xs.length === 0 ? 'does not open' : `${Math.round(median(xs))} (${Math.round(Math.min(...xs))}–${Math.round(Math.max(...xs))})`);

/** Marks `cst:ready` when the page lights every bulb; for builds of any age since #263. */
function markReady() {
  let show;
  Object.defineProperty(window, '__cstBulbs', {
    configurable: true,
    get: () => show,
    set: (fn) => {
      show = (percent) => {
        if (percent >= 100 && performance.getEntriesByName('cst:ready').length === 0) performance.mark('cst:ready');
        fn(percent);
      };
    },
  });
}

/** Opens `url` in a new page of `context`; { menu, world, ready } in ms, or null when the page does not load. */
async function visit(context, url, after = async () => {}) {
  const page = await context.newPage();
  try {
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: profile.cpu });
    try {
      await page.goto(url, { waitUntil: 'commit' });
    } catch {
      return null;
    }
    await page.waitForFunction(() => ['cst:world', 'cst:ready'].every((m) => performance.getEntriesByName(m).length > 0), null, { timeout: WAIT_MS });
    const t = await page.evaluate(() => Object.fromEntries(['menu', 'world', 'ready'].map((m) => [m, performance.getEntriesByName(`cst:${m}`)[0].startTime])));
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    await after(page);
    return t;
  } finally {
    await page.close();
  }
}

/** Waits until the worker of the page is active; at once when the build registers none within a few seconds. */
async function settleWorker(page) {
  const end = Date.now() + WAIT_MS;
  const none = Date.now() + 4000;
  while (Date.now() < end) {
    const state = await page.evaluate(async () => {
      const r = await navigator.serviceWorker.getRegistration();
      return r ? (r.active?.state ?? 'installing') : 'none';
    });
    if (state === 'activated' || (state === 'none' && Date.now() > none)) return;
    await sleep(100);
  }
  throw new Error('the Service Worker did not install');
}

const lock = await acquirePerfLock(ROOT, { label: 'measure-repeat' });
const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'cst-repeat-')));
let browser;
let baseRoot = null;
try {
  const builds = [];
  if (base) {
    baseRoot = buildRef(base);
    builds.push({ label: `before (${base})`, dir: join(baseRoot, 'dist') });
  }
  await build({ root: ROOT, logLevel: 'error', build: { outDir: join(tmp, 'now'), emptyOutDir: true } });
  builds.push({ label: base ? 'after' : 'working tree', dir: join(tmp, 'now') });
  const times = builds.map(() => VISITS.map(() => ({ menu: [], world: [], ready: [] })));

  browser = await launchBrowser({ requireGpu: process.env.MEDIA_GPU !== 'any' });
  for (let run = 0; run < runs; run++) {
    // The build measured first changes from run to run.
    for (const b of run % 2 ? [...builds.keys()].reverse() : builds.keys()) {
      const server = await startPages({ dir: builds[b].dir, maxAge: 0, rtt: profile.rtt, mbps: profile.mbps });
      const context = await browser.newContext({ serviceWorkers: 'allow', ...profile.context });
      await context.addInitScript(markReady);
      await context.addInitScript(() => {
        if (!localStorage.getItem('cst3d:settings')) localStorage.setItem('cst3d:settings', JSON.stringify({ musicVolume: 0, sfxVolume: 0, language: 'vi' }));
      });
      try {
        const got = [await visit(context, server.url, settleWorker), await visit(context, server.url)];
        await server.stop();
        got.push(await visit(context, server.url));
        got.forEach((t, v) => {
          if (!t) return;
          times[b][v].menu.push(t.menu);
          times[b][v].world.push(t.world);
          times[b][v].ready.push(t.ready);
        });
      } finally {
        await context.close();
        await server.stop().catch(() => undefined);
      }
    }
    console.log(`run ${run + 1}/${runs} done`);
  }
  console.log(`\nProfile ${option('--profile', 'phone')}: ${profile.rtt} ms RTT, ${profile.mbps} Mbps, CPU ${profile.cpu}x. ${runs} runs, median (min–max), ms.\n`);
  console.log('| Visit | Build | Main Menu | 3D scene | Ready to play |\n| --- | --- | --- | --- | --- |');
  VISITS.forEach((v, i) => builds.forEach((b, k) => console.log(`| ${v} | ${b.label} | ${cell(times[k][i].menu)} | ${cell(times[k][i].world)} | ${cell(times[k][i].ready)} |`)));
} finally {
  await browser?.close();
  lock.release();
  rmSync(tmp, { recursive: true, force: true });
  if (baseRoot) rmSync(baseRoot, { recursive: true, force: true });
}
