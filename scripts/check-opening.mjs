#!/usr/bin/env node
// Checks the first seconds of the game in a real Chrome (#263): layout shift
// and font, the street picture, the bulbs, and the cases of the issue's table.
//
//   npm run opening                  (builds first; about a minute)
//   npm run opening -- --only tap,offline
//   npm run opening -- --shots <dir> also writes the menu at five sizes, vi and en
//
// Each case has its own server (scripts/lib/pages-server.mjs) and browser
// context. Prints `ok` or `!!` for each check; exit code 1 on any `!!`.
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'vite';
import { launchBrowser } from './lib/browser.mjs';
import { observeThree, ROOT, sleep } from './lib/capture.mjs';
import { startPages } from './lib/pages-server.mjs';
import { acquirePerfLock } from './lib/perf-lock.mjs';
import { loadSim, playToScene, saveText } from './lib/saves.mjs';

const DIST = process.env.OPENING_DIST ?? join(ROOT, 'dist');
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const SLOW = { rtt: 560, mbps: 1.44 };
const WAIT = { timeout: 60_000 };
const CONTINUE = '.w-menu .btn-primary:visible';

const argv = process.argv.slice(2);
const option = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : null);
const only = option('--only')?.split(',') ?? null;
const shots = option('--shots');

let failed = 0;
/** Prints one check of case `name`. */
const checker = (name) => (ok, what) => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok' : '!!'} ${name}: ${what}`);
};

/** In the page before its scripts: every sound and layout shift, and the width of the title at each frame of the menu. */
function watchPage() {
  window.__sounds = 0;
  // A buffer source, which every sound of the game is, has a start() of its own.
  for (const { prototype } of [AudioScheduledSourceNode, AudioBufferSourceNode]) {
    const start = prototype.start;
    prototype.start = function (...args) {
      window.__sounds++;
      return start.apply(this, args);
    };
  }
  window.__shifts = [];
  window.__widths = new Set();
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) window.__shifts.push({ value: e.value, input: e.hadRecentInput, nodes: e.sources.map((s) => s.node?.className ?? '') });
  }).observe({ type: 'layout-shift', buffered: true });
  const look = () => {
    const title = document.querySelector('.menu-title');
    if (title && document.querySelector('.w-menu')?.offsetParent) {
      const r = document.createRange();
      r.selectNodeContents(title);
      window.__widths.add(r.getBoundingClientRect().width.toFixed(2));
    }
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}

const world = (page) => page.waitForFunction(() => performance.getEntriesByName('cst:world').length > 0, null, WAIT);
const lit = (page) => page.evaluate(() => document.querySelectorAll('#bulbs .is-lit').length);
const playing = (page) => page.locator('.hud').first().waitFor({ state: 'visible', ...WAIT });
/** Taps the main button, taps again `after` ms later; ms from that tap to the shop. */
const goOn = (page, after) =>
  page.evaluate(
    (after) =>
      new Promise((done) => {
        [...document.querySelectorAll('.w-menu .btn-primary')].find((b) => b.offsetWidth > 0).click();
        setTimeout(() => {
          const t = performance.now();
          document.getElementById('scene').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
          const look = () => (document.documentElement.classList.contains('is-opening') ? requestAnimationFrame(look) : done(performance.now() - t));
          requestAnimationFrame(look);
        }, after);
      }),
    after,
  );
const pictureIn = (page) => page.evaluate(() => (document.getElementById('street-pic')?.naturalWidth ?? 0) > 0);

async function still(page, check, what) {
  const { shifts, widths } = await page.evaluate(() => ({ shifts: window.__shifts, widths: [...window.__widths] }));
  const cls = shifts.reduce((sum, s) => sum + s.value, 0);
  check(cls === 0, `${what}: layout shift ${cls.toFixed(4)}${cls ? ` ${JSON.stringify(shifts)}` : ''}`);
  check(widths.length === 1, `${what}: the font stays (${widths.length} title width: ${widths.join(', ')})`);
}

const mods = await loadSim(ROOT);
const save = saveText(mods.save, playToScene(mods, { weather: 'sunny', minute: 1120 }));
// Chrome draws on the GPU: not next to a measurement (perf-lock.mjs).
const lock = await acquirePerfLock(ROOT, { label: 'check-opening' });
const browser = await launchBrowser();

/** A server and a context for one case; `run` gets { server, open, check }. */
async function runCase(name, { withSave = true, sw = 'block', context: options = {}, net = {}, dir = DIST }, run) {
  if (only && !only.includes(name)) return;
  const check = checker(name);
  const server = await startPages({ dir, ...net });
  const context = await browser.newContext({ ...PHONE, serviceWorkers: sw, ...options });
  await context.addInitScript(watchPage);
  if (withSave) await context.addInitScript((s) => localStorage.getItem(s.key) ?? localStorage.setItem(s.key, s.text), save);
  const open = async () => {
    const page = await context.newPage();
    await page.goto(server.url, { waitUntil: 'commit' });
    return page;
  };
  try {
    await run({ server, context, open, check });
  } catch (err) {
    check(false, String(err).split('\n')[0]);
  } finally {
    await context.close();
    await server.stop().catch(() => {});
  }
}

/** Waits for the worker to be in charge of the next visit. */
async function installed(page) {
  // Polled here: page.waitForFunction takes the promise itself as truthy.
  for (const end = Date.now() + WAIT.timeout; Date.now() < end; await sleep(100))
    if (await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.active?.state === 'activated' && navigator.serviceWorker.controller !== null)) return;
  throw new Error('the worker is not active');
}

/** Settings of a case that starts at graphics `quality`. */
const withQuality = (context, quality) => context.addInitScript((q) => localStorage.setItem('cst3d:settings', JSON.stringify({ musicVolume: 0, sfxVolume: 0, language: 'vi', quality: q })), quality);
/** Whether the Blender models are in the scene (#266). */
const modelsIn = (page) => page.evaluate(() => performance.getEntriesByName('cst:models').length > 0);
async function modelsCome(page) {
  for (const end = Date.now() + 15_000; Date.now() < end; await sleep(50)) if (await modelsIn(page)) return true;
  return false;
}

const cases = [
  () =>
    runCase('models', { net: { rtt: 150, mbps: 1.6 } }, async ({ context, open, check }) => {
      await context.addInitScript(() => {
        window.__tasks = [];
        new PerformanceObserver((list) => {
          for (const e of list.getEntries()) window.__tasks.push([e.startTime, e.duration]);
        }).observe({ type: 'longtask', buffered: true });
      });
      const page = await open();
      const cdp = await context.newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      await world(page);
      check(await modelsCome(page), 'the Blender chairs come in');
      await sleep(400);
      const t = await page.evaluate(() => {
        const file = performance.getEntriesByType('resource').filter((e) => e.name.endsWith('.glb'));
        const from = file[0]?.responseEnd ?? 0;
        const swap = performance.getEntriesByName('cst:models')[0]?.startTime ?? from;
        return {
          files: file.length,
          after: (file[0]?.startTime ?? 0) - performance.getEntriesByName('cst:world')[0].startTime,
          tasks: window.__tasks.length,
          longest: Math.max(0, ...window.__tasks.filter(([start, ms]) => start + ms > from && start < swap + 300).map(([, ms]) => ms)),
        };
      });
      check(t.files === 1 && t.after > 0, `one .glb, asked for ${Math.round(t.after)} ms after cst:world`);
      check(t.tasks > 0 && t.longest <= 50, `no long task as they come in at CPU 4x (longest ${Math.round(t.longest)} ms; ${t.tasks} in the whole load)`);
    }),
  () =>
    runCase('models-low', {}, async ({ server, context, open, check }) => {
      await withQuality(context, 'low');
      const page = await open();
      await world(page);
      await sleep(4000);
      check(!server.state.requests.some((r) => r.path.endsWith('.glb')) && !(await modelsIn(page)), 'Thấp asks for no .glb');
    }),
  ...['blocked', 'damaged'].map(
    (how) => () =>
      runCase(`models-${how}`, {}, async ({ server, context, open, check }) => {
        if (how === 'blocked') server.state.drop = /\.glb$/;
        else await context.route('**/*.glb', (route) => route.fulfill({ contentType: 'model/gltf-binary', body: Buffer.from('glTF, but not a whole one') }));
        const asked = context.waitForEvent('request', { predicate: (r) => r.url().endsWith('.glb'), ...WAIT });
        const page = await open();
        await asked;
        // From here on: before it, the scripts of this check have no storage on the empty page.
        const errors = [];
        context.on('weberror', (e) => errors.push(String(e.error())));
        // The browser itself writes a line for a file that did not come; the game must not.
        context.on('console', (m) => m.type() === 'error' && !m.location().url.endsWith('.glb') && errors.push(m.text()));
        await page.locator(CONTINUE).tap();
        await playing(page);
        const clock = () => page.evaluate(() => document.querySelector('.hud [data-stat="clock"]').textContent);
        const before = await clock();
        await sleep(3000);
        check((await clock()) !== before, 'the game runs');
        check(!(await modelsIn(page)), 'the chairs from code stay');
        check(errors.length === 0 && (await page.locator('.scene-load:not([hidden]), #boot.is-failed').count()) === 0, `no error and no message ${errors.join('; ')}`);
      }),
  ),
  () =>
    runCase('models-offline', { sw: 'allow' }, async ({ server, open, check }) => {
      const first = await open();
      await world(first);
      await installed(first);
      await first.close();
      await server.stop();
      const page = await open();
      await world(page);
      check(await modelsCome(page), 'the Blender chairs come from the cache of the build');
    }),
  () =>
    runCase('save', { net: { rtt: 40, mbps: 20 } }, async ({ open, check }) => {
      for (const visit of ['first visit', 'second visit']) {
        const page = await open();
        await world(page);
        await page.waitForFunction(() => document.querySelectorAll('#bulbs .is-lit').length === 18, null, { timeout: 1500 }).catch(() => undefined);
        check((await lit(page)) === 18, `${visit}: 18 bulbs lit once the shop opens`);
        await sleep(1500);
        await still(page, check, visit);
        await page.close();
      }
    }),
  ...[[1280, 800], [1920, 1080], [2560, 1080], [5120, 1440]].map(
    ([width, height]) => () =>
      runCase(`wide-${width}x${height}`, { context: { viewport: { width, height }, deviceScaleFactor: 1, isMobile: false, hasTouch: false } }, async ({ server, context, open, check }) => {
        // three.js waits, so the still picture is on show (QA-001).
        let go;
        const held = new Promise((done) => (go = done));
        await context.route(/assets\/three-/, async (route) => (await held, route.continue()));
        let play;
        const later = new Promise((done) => (play = done));
        await context.route(/assets\/game-.*\.js/, async (route) => (await later, route.continue()));
        await context.addInitScript(observeThree);
        const page = await open();
        await page.locator('#street-pic.is-in').waitFor(WAIT);
        await sleep(400);
        const pics = server.state.requests.filter((r) => /street-.*\.webp$/.test(r.path)).map((r) => r.path.split('/').pop());
        check(pics.length === 1 && /-wide\.webp$/.test(pics[0]), `one street picture, the wide one (${pics.join(', ')})`);
        const at = await page.evaluate(() => {
          const r = document.getElementById('street-pic').getBoundingClientRect();
          return [r.left, r.top, innerWidth - r.right, innerHeight - r.bottom].map(Math.round);
        });
        check(at.every((v) => v <= 0), `the picture fills the screen (${at.join(', ')} px to its edges)`);
        // One case is enough for the sizes between and beyond: the same picture, placed by the same rules.
        if (width === 5120) {
          const bare = [];
          for (const [w, h] of [[1000, 520], [1024, 768], [1366, 768], [1920, 600], [1920, 1200], [2560, 1440], [3440, 1440], [3840, 1080], [3840, 2160], [5120, 2160]]) {
            await page.setViewportSize({ width: w, height: h });
            const free = await page.evaluate(() => {
              const r = document.getElementById('street-pic').getBoundingClientRect();
              return Math.max(r.left, r.top, innerWidth - r.right, innerHeight - r.bottom);
            });
            if (free > 0.5) bare.push(`${w}x${h}: ${Math.round(free)} px`);
          }
          check(bare.length === 0, `the picture fills ten more sizes${bare.length ? ` (bare: ${bare.join(', ')})` : ''}`);
          await page.setViewportSize({ width, height });
        }
        const bulbs = await page.evaluate(() => {
          const door = document.getElementById('street-door').getBoundingClientRect();
          const all = [...document.querySelectorAll('#bulbs circle')].map((b) => b.getBoundingClientRect());
          // On the wall: 18 of them, all within 5 m of the door and 0.6 m of the height of its lintel.
          return all.filter((r) => Math.abs(r.x - door.x) < 5 * door.width && Math.abs(r.y - door.y) < 0.6 * door.width).length;
        });
        check(bulbs === 18, `one string of bulbs, on the wall (${bulbs} of 18)`);
        const before = await lit(page);
        go();
        await page.locator('#scene.is-ready').waitFor(WAIT);
        await sleep(200);
        // The canvas covers the bulbs of the page for a moment: those of the scene light up no sooner.
        const [mine, scene] = await page.evaluate(() => {
          let shown = 0;
          window.__mediaScene.traverse((o) => {
            if (o.name === 'opening-bulbs') shown = (18 * Math.min(o.geometry.drawRange.count, o.geometry.getAttribute('position').count)) / o.geometry.getAttribute('position').count;
          });
          return [document.querySelectorAll('#bulbs .is-lit').length, shown];
        });
        check(before < 18 && mine >= before && mine < 18 && scene === mine, `${before} bulbs lit while the scene is on its way, then ${mine} on the page and ${scene} in the scene`);
        play();
        await world(page);
        await sleep(1500);
        // The case that went through ten sizes moved the page itself.
        if (width !== 5120) await still(page, check, 'wide');
      }),
  ),
  () =>
    runCase('nosave', { withSave: false, net: { rtt: 40, mbps: 20 } }, async ({ open, check }) => {
      const page = await open();
      await world(page);
      await sleep(1500);
      await still(page, check, 'first visit');
    }),
  () =>
    runCase('update', { sw: 'allow' }, async ({ server, open, check }) => {
      const next = mkdtempSync(join(tmpdir(), 'cst3d-opening-'));
      try {
        await build({ root: ROOT, logLevel: 'error', define: { __APP_VERSION__: '"next"' }, build: { outDir: next, emptyOutDir: true } });
        const first = await open();
        await world(first);
        await installed(first);
        await first.close();
        server.state.dir = next;
        const page = await open();
        await page.locator('.w-menu [data-menu-line="update"]:not([hidden])').waitFor(WAIT);
        await sleep(500);
        await still(page, check, 'a new version comes in');
      } finally {
        rmSync(next, { recursive: true, force: true });
      }
    }),
  () =>
    runCase('offline', { sw: 'allow' }, async ({ server, open, check }) => {
      const first = await open();
      await world(first);
      await installed(first);
      await first.close();
      await server.stop();
      const page = await open();
      await page.locator(CONTINUE).waitFor(WAIT);
      await still(page, check, 'offline');
      const nunito = await page.evaluate(() => {
        const el = document.querySelector('.menu-title');
        const width = () => {
          const r = document.createRange();
          r.selectNodeContents(el);
          return r.getBoundingClientRect().width;
        };
        const now = width();
        el.style.fontFamily = "'Nunito Canvas'";
        return document.fonts.load("800 1em 'Nunito Canvas'").then(() => {
          const real = width();
          el.style.fontFamily = "'Nunito Fallback'";
          const other = width();
          el.style.fontFamily = '';
          return { now, real, other };
        });
      });
      check(nunito.now === nunito.real && nunito.real !== nunito.other, `the menu is in Nunito from the second visit on (${JSON.stringify(nunito)})`);
      await page.waitForFunction(() => document.getElementById('street-pic')?.classList.contains('is-in'), null, WAIT).catch(() => {});
      check(await pictureIn(page), 'the street picture comes from the cache');
      await world(page);
      check((await page.locator('.w-menu .scene-load:not([hidden])').count()) === 0, 'no message');
      await page.locator(CONTINUE).tap();
      await playing(page);
      check(true, 'the save opens');
    }),
  () =>
    runCase('tap', { net: SLOW }, async ({ open, check }) => {
      const page = await open();
      const btn = page.locator(CONTINUE);
      await btn.waitFor(WAIT);
      const before = await btn.boundingBox();
      const at = await lit(page);
      await btn.tap();
      await btn.tap({ force: true });
      // Past the press animation (1 px down).
      await sleep(400);
      const after = await btn.boundingBox();
      check(JSON.stringify(before) === JSON.stringify(after), `the button stays in its place (${JSON.stringify(before)} → ${JSON.stringify(after)})`);
      check((await btn.innerText()).includes('Đang mở cửa…') && (await btn.getAttribute('aria-busy')) === 'true', 'the button says "Đang mở cửa…"');
      await sleep(1500);
      check((await page.locator('.hud').first().isHidden()) && at < 18, `the door waits (${at} bulbs lit at the tap)`);
      if (shots) await page.screenshot({ path: join(shots, 'tap-waiting.png') });
      await playing(page);
      const t = await page.evaluate(() => performance.getEntriesByName('cst:world')[0]?.startTime ?? 0);
      check(t > 0, `the shop opens by itself after cst:world (${Math.round(t)} ms)`);
      check((await page.locator('.hud').count()) === 1, 'one game');
      const sounds = await page.waitForFunction(() => window.__sounds, null, { timeout: 6000 }).then((h) => h.jsonValue(), () => 0);
      check(sounds > 0, 'the shop has sound with no second tap');
      await page.locator('html.nunito-late').waitFor({ state: 'attached', ...WAIT });
      const font = await page.evaluate(() => {
        const el = document.body.appendChild(document.createElement('span'));
        el.style.cssText = 'position:absolute;white-space:nowrap;font-size:40px;font-weight:700';
        el.textContent = 'Đang chuẩn bị quán cà phê';
        const width = (family) => ((el.style.fontFamily = family), el.getBoundingClientRect().width);
        const widths = { shop: width('var(--font-family-base)'), real: width("'Nunito Canvas'"), other: width("'Nunito Fallback'") };
        el.remove();
        return widths;
      });
      check(font.shop === font.real && font.real !== font.other, `the shop is in Nunito on a first visit (${JSON.stringify(font)})`);
    }),
  () =>
    runCase('bulbs', {}, async ({ server, check }) => {
      const sizes = [[360, 640], [360, 720], [390, 720], [412, 732], [390, 844], [412, 915], [430, 932]];
      const covered = [];
      await Promise.all(
        ['vi', 'en'].map(async (language) => {
          for (const textSize of ['small', 'medium', 'large']) {
            const context = await browser.newContext({ ...PHONE, serviceWorkers: 'block' });
            await context.addInitScript(({ s, settings }) => {
              localStorage.setItem(s.key, s.text);
              localStorage.setItem('cst3d:settings', JSON.stringify(settings));
            }, { s: save, settings: { language, textSize } });
            const page = await context.newPage();
            await page.route(/assets\/three-/, () => {});
            await page.goto(server.url);
            await page.locator(CONTINUE).waitFor(WAIT);
            for (const [width, height] of sizes) {
              await page.setViewportSize({ width, height });
              await sleep(100);
              const n = await page.evaluate(() => {
                const card = document.querySelector('.w-menu').getBoundingClientRect();
                return [...document.querySelectorAll('#bulbs circle')].filter((b) => b.getBoundingClientRect().bottom > card.top).length;
              });
              if (n > 0) covered.push(`${width}x${height} ${language} ${textSize}: ${n}`);
            }
            // The forms of Ván mới and Tải game, once the game part is in.
            for (const action of ['new-game', 'load']) {
              await page.locator(`.w-menu [data-action="${action}"]:visible`).tap();
              await page.locator('html.bulb-room').waitFor({ state: 'attached', ...WAIT });
              for (const [width, height] of sizes) {
                await page.setViewportSize({ width, height });
                await sleep(100);
                const n = await page.evaluate(() => {
                  const top = document.querySelector('.ui-screen:not([hidden]) > *').getBoundingClientRect().top;
                  return [...document.querySelectorAll('#bulbs circle')].filter((b) => b.getBoundingClientRect().bottom > top).length;
                });
                if (n > 0) covered.push(`${action} ${width}x${height} ${language} ${textSize}: ${n}`);
              }
              await page.keyboard.press('Escape');
              await page.locator(CONTINUE).waitFor(WAIT);
            }
            await context.close();
          }
        }),
      );
      check(covered.length === 0, `the menu covers no bulb at ${sizes.length} phone sizes, three text sizes, vi and en${covered.length ? ` (${covered.join('; ')})` : ''}`);
    }),
  () =>
    runCase('bulbs-late', {}, async ({ server, check }) => {
      // The scene shows but the page never gets ready: the bulbs stay after the picture, over the canvas and under every screen.
      const sizes = [[390, 844], [568, 320]];
      /** Bulbs that lie on top; `ui` false looks through #ui, whose clear layers cover the page. */
      const over = (ui = true) => {
        // The street takes no taps, so elementFromPoint would not see the bulbs.
        const style = document.createElement('style');
        style.textContent = `#bulbs circle { pointer-events: auto !important } ${ui ? '' : '#ui, #ui * { pointer-events: none !important }'}`;
        document.head.append(style);
        const cards = [...document.querySelectorAll('.ui-screen:not([hidden]) > *, .ui-screen:not([hidden]) .menu-update')].map((e) => e.getBoundingClientRect());
        const seen = [...document.querySelectorAll('#bulbs circle')].filter((b) => {
          const r = b.getBoundingClientRect();
          return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === b;
        });
        const onCard = seen.filter((b) => {
          const r = b.getBoundingClientRect();
          return cards.some((c) => r.right > c.left && r.left < c.right && r.bottom > c.top && r.top < c.bottom);
        });
        style.remove();
        return { seen: seen.length, onCard: onCard.length };
      };
      for (const [what, file, screens] of [
        ['the game chunk', /assets\/game-.*\.js/, ['settings']],
        ['the font', /assets\/nunito-/, ['settings', 'new-game', 'load']],
      ]) {
        const context = await browser.newContext({ ...PHONE, serviceWorkers: 'block' });
        await context.addInitScript((s) => localStorage.setItem(s.key, s.text), save);
        const page = await context.newPage();
        await page.route(file, (r) => r.abort());
        await page.goto(server.url);
        await world(page);
        await page.waitForFunction(() => document.querySelector('#street.is-gone') !== null, null, WAIT);
        const { seen } = await page.evaluate(over, false);
        const menu = await page.evaluate(over, true);
        check(seen === 18 && menu.onCard === 0, `${what} fails: ${seen} bulbs over the 3D scene, ${menu.onCard} over the menu`);
        for (const [width, height] of sizes) {
          await page.setViewportSize({ width, height });
          for (const action of screens) {
            await page.locator(`.w-menu [data-action="${action}"]:visible`).first().tap();
            await page.locator('.ui-screen:not([hidden]):not(.is-menu)').waitFor(WAIT);
            await sleep(300);
            const { onCard } = await page.evaluate(over, true);
            check(onCard === 0, `${what} fails, ${action} at ${width}x${height}: ${onCard} bulbs over the card`);
            if (shots) await page.screenshot({ path: join(shots, `bulbs-late-${file.source.includes('game') ? 'game' : 'font'}-${action}-${width}x${height}.png`) });
            await page.keyboard.press('Escape');
            await page.locator(CONTINUE).waitFor(WAIT);
          }
        }
        // As with a newer build waiting (#265): the line lies over the card here.
        const line = await page.evaluate(() => {
          const el = document.querySelector('.w-menu [data-menu-line="update"]');
          el.hidden = false;
          return el.getBoundingClientRect().height;
        });
        const { onCard } = await page.evaluate(over, true);
        check(line > 0 && onCard === 0, `${what} fails, "Có hàng mới về" at 568x320: ${onCard} bulbs over the line and the card`);
        await context.close();
      }
    }),
  () =>
    runCase('bulbs-notes', {}, async ({ server, check }) => {
      // The scene failed ("Thử lại"), in the safe area of a phone with a notch.
      const covered = [];
      for (const language of ['vi', 'en']) {
        const context = await browser.newContext({ ...PHONE, serviceWorkers: 'block' });
        await context.addInitScript(({ s, settings }) => {
          localStorage.setItem(s.key, s.text);
          localStorage.setItem('cst3d:settings', JSON.stringify(settings));
        }, { s: save, settings: { language } });
        const page = await context.newPage();
        await page.route(/assets\/three-/, (r) => r.abort());
        await page.goto(server.url);
        await page.locator('.w-menu .scene-load.is-failed').waitFor(WAIT);
        const cdp = await context.newCDPSession(page);
        for (const insets of [{ top: 0, bottom: 0, left: 0, right: 0 }, { top: 59, bottom: 34, left: 0, right: 0 }]) {
          await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets });
          for (const [width, height] of [[360, 720], [390, 720], [393, 901]]) {
            await page.setViewportSize({ width, height });
            await sleep(100);
            const n = await page.evaluate((top) => {
              const card = Math.min(...[...document.querySelectorAll('.w-menu, .w-menu .scene-load')].map((e) => e.getBoundingClientRect().top));
              return [...document.querySelectorAll('#bulbs circle')].map((b) => b.getBoundingClientRect()).filter((r) => r.bottom > card || r.top < top).length;
            }, insets.top);
            if (n > 0) covered.push(`${width}x${height} ${language} ${insets.top}/${insets.bottom}: ${n}`);
          }
        }
        await context.close();
      }
      check(covered.length === 0, `"Thử lại" and the safe area leave every bulb in sight${covered.length ? ` (${covered.join('; ')})` : ''}`);
    }),
  ...[
    ['new', false, 3000],
    ['return', true, 1700],
  ].map(
    ([name, withSave, most]) =>
      () =>
        runCase(`way-in-${name}`, { withSave }, async ({ open, check }) => {
          const page = await open();
          await world(page);
          await sleep(1200);
          const full = await page.evaluate(
              () =>
                new Promise((done) => {
                  const html = document.documentElement;
                  const clock = () => document.querySelector('.hud [data-stat="clock"]')?.textContent;
                  [...document.querySelectorAll('.w-menu .btn-primary')].find((b) => b.offsetWidth > 0).click();
                  const t0 = performance.now();
                  const at = clock();
                  const look = () => {
                    const t = performance.now() - t0;
                    if (html.classList.contains('is-opening')) return requestAnimationFrame(look);
                    // The clock text of the frame the camera stopped in: the sim has not run yet.
                    const still = clock() === at;
                    const input = t;
                    const slid = () => (html.classList.contains('hud-in') ? requestAnimationFrame(slid) : done({ input, slid: performance.now() - t0, still, huds: document.querySelectorAll('.hud').length }));
                    slid();
                  };
                  look();
                }),
          );
          check(full.input > 500 && full.slid <= most, `input after ${Math.round(full.input)} ms, HUD in place after ${Math.round(full.slid)} ms (at most ${most})`);
          check(full.still && full.huds === 1, 'the clock waits for the camera, one game');
          const second = await open();
          await world(second);
          await sleep(1200);
          const skipped = await goOn(second, 300);
          check(skipped <= 100, `a second tap ends the move after ${Math.round(skipped)} ms`);
          // A phone turned on the way, then a lost WebGL context.
          const third = await open();
          await world(third);
          await sleep(1200);
          await third.locator(CONTINUE).tap();
          await sleep(500);
          await third.setViewportSize({ width: 844, height: 390 });
          await third.waitForFunction(() => !document.documentElement.classList.contains('is-opening'), null, WAIT);
          check(await third.evaluate(() => Math.abs(document.getElementById('scene').clientWidth - innerWidth) < 2), 'turned on the way: the shop fills the new screen');
          const lost = await open();
          await world(lost);
          await sleep(1200);
          await lost.locator(CONTINUE).tap();
          await sleep(400);
          await lost.evaluate(() => document.getElementById('scene').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
          await sleep(300);
          check(await lost.evaluate(() => !document.documentElement.classList.contains('is-opening') && document.querySelector('.ui-screen:not([hidden])') !== null), 'WebGL lost on the way: the move ends under the notice');
        }),
  ),
  () =>
    runCase('way-in-still', { context: { reducedMotion: 'reduce' } }, async ({ open, check }) => {
      const page = await open();
      await world(page);
      await sleep(500);
      const m = await page.evaluate(() => {
        document.querySelector('.w-menu [data-action="continue"]').click();
        const fade = document.getElementById('scene').getAnimations().map((a) => a.effect.getTiming().duration);
        const card = getComputedStyle(document.querySelector('.is-leaving')).animationDuration;
        return { moving: document.documentElement.classList.contains('is-opening'), fade, card };
      });
      check(!m.moving && m.fade.includes(200) && m.card === '0.2s', `less motion: no move, a 200 ms fade (${JSON.stringify(m)})`);
    }),
  () =>
    runCase('slow', { net: { rtt: 560, mbps: 0.45 } }, async ({ open, check }) => {
      const page = await open();
      const line = page.locator('.w-menu .scene-load:not([hidden]) .scene-load-msg');
      await page.locator(CONTINUE).waitFor(WAIT);
      check((await line.count()) === 0, 'no line before 8 s');
      await line.waitFor(WAIT);
      const t = await page.evaluate(() => performance.now());
      check((await line.innerText()) === 'Mạng đang chậm, quán vẫn đang mở.' && t > 7900, `the line shows at ${(t / 1000).toFixed(1)} s`);
      if (shots) await page.screenshot({ path: join(shots, 'slow-line.png') });
      await world(page);
      await sleep(800);
      await still(page, check, 'the line comes and goes');
    }),
  () =>
    runCase('picture', {}, async ({ server, open, check }) => {
      server.state.drop = /^street-/;
      const page = await open();
      await page.locator(CONTINUE).waitFor(WAIT);
      check(!(await pictureIn(page)), 'the picture fails');
      check((await page.evaluate(() => getComputedStyle(document.getElementById('street')).backgroundImage)).startsWith('linear-gradient'), 'the gradient stays');
      await world(page);
      check((await page.locator('.scene-load:not([hidden]), #boot.is-failed').count()) === 0, 'no error message');
      await page.locator(CONTINUE).tap();
      await playing(page);
      check(true, 'the buttons work');
    }),
  () =>
    runCase('scene', {}, async ({ context, open, check }) => {
      // The file fails only after the tap.
      let fail = () => {};
      const tapped = new Promise((resolve) => (fail = resolve));
      await context.route(/assets\/three-/, (route) => void tapped.then(() => route.abort()));
      const page = await open();
      const btn = page.locator(CONTINUE);
      await btn.waitFor(WAIT);
      await btn.tap();
      check((await btn.getAttribute('aria-busy')) === 'true', 'the tap waits');
      fail();
      const retry = page.locator('.w-menu .scene-load:not([hidden]) button:visible');
      await retry.first().waitFor(WAIT);
      const stopped = await lit(page);
      check(stopped < 18, `the bulbs stop at ${stopped}`);
      check((await btn.getAttribute('aria-disabled')) === 'true' && (await btn.getAttribute('aria-busy')) === null, 'the tap that waited is cancelled');
      if (shots) await page.screenshot({ path: join(shots, 'scene-failed.png') });
      await context.unroute(/assets\/three-/);
      await retry.first().tap();
      await world(page);
      await sleep(300);
      check(await page.locator('.hud').first().isHidden(), 'no game starts by itself after Thử lại');
      await btn.tap();
      await playing(page);
      check(true, 'the button works again');
    }),
  ...[
    ['upright', { width: 390, height: 844 }, { top: 47, right: 0, bottom: 34, left: 0 }],
    ['sideways', { width: 844, height: 390 }, { top: 0, right: 47, bottom: 21, left: 47 }],
  ].map(
    ([name, viewport, insets]) =>
      () =>
        runCase(`safe-${name}`, { context: { viewport } }, async ({ context, check }) => {
          const page = await context.newPage();
          const cdp = await context.newCDPSession(page);
          await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets });
          const { url, stop } = await startPages({ dir: DIST });
          try {
            await page.goto(url);
            const inside = async (what, selector) => {
              const out = await page.evaluate(
                ({ selector, insets }) =>
                  [...document.querySelectorAll(selector)]
                    .map((e) => e.getBoundingClientRect())
                    .filter((r) => r.width > 0)
                    .map((r) => ({ top: r.top - insets.top, left: r.left - insets.left, right: innerWidth - insets.right - r.right, bottom: innerHeight - insets.bottom - r.bottom })),
                { selector, insets },
              );
              check(out.length > 0 && out.every((r) => Math.min(r.top, r.left, r.right, r.bottom) >= -0.5), `${what} inside the safe area (${out.length}; ${JSON.stringify(out.map((r) => Math.round(Math.min(r.top, r.left, r.right, r.bottom))))})`);
            };
            await world(page);
            if (name === 'upright') await inside('menu', '.w-menu');
            await page.locator(CONTINUE).tap();
            await playing(page);
            await sleep(400);
            await inside('HUD and dock', '.hud-cluster, nav.dock');
            check(await page.evaluate(() => ((d) => d.scrollWidth <= d.clientWidth)(document.querySelector('nav.dock'))), 'every dock button inside the dock');
            if (shots) await page.screenshot({ path: join(shots, `safe-${name}.png`) });
            await page.locator('nav.dock .dock-btn').first().tap();
            await sleep(500);
            await inside('panel', '#ui > .panel:not([hidden])');
            const free = await page.evaluate(() => [...document.querySelectorAll('nav.dock [data-panel]')].filter((b) => b.offsetWidth && !b.contains(document.elementFromPoint(b.getBoundingClientRect().left + b.offsetWidth / 2, b.getBoundingClientRect().top + b.offsetHeight / 2)) && innerWidth > innerHeight).length);
            check(free === 0, `no dock button is under the open panel (${free})`);
            await page.evaluate(() => {
              const t = document.createElement('div');
              t.className = 'toast';
              t.textContent = 'x';
              document.querySelector('.toasts').append(t);
            });
            await inside('toasts', '.toasts .toast');
            const canvas = await page.evaluate(() => {
              const r = document.getElementById('scene').getBoundingClientRect();
              return r.width === innerWidth && r.height === innerHeight;
            });
            check(canvas, 'the scene still fills the screen');
          } finally {
            await stop();
          }
        }),
  ),
];

/** The menu while the scene is on its way (three.js held back) and once it is in. */
async function writeShots() {
  mkdirSync(shots, { recursive: true });
  const server = await startPages({ dir: DIST });
  const sizes = [[360, 800], [390, 844], [768, 1024], [844, 390], [1440, 900]];
  for (const language of ['vi', 'en'])
    for (const textSize of ['small', 'large'])
      await Promise.all(
        sizes.map(async ([width, height]) => {
          const context = await browser.newContext({ viewport: { width, height }, isMobile: width < 1000, hasTouch: width < 1000, locale: language === 'vi' ? 'vi-VN' : 'en-US' });
          await context.addInitScript(({ s, settings }) => {
            localStorage.setItem(s.key, s.text);
            localStorage.setItem('cst3d:settings', JSON.stringify(settings));
          }, { s: save, settings: { language, textSize } });
          const page = await context.newPage();
          await page.route(/assets\/three-/, () => {});
          await page.goto(server.url);
          await page.locator(CONTINUE).waitFor(WAIT);
          await page.locator('#street-pic.is-in').waitFor(WAIT);
          await page.locator('html.icons-ready').waitFor({ state: 'attached', ...WAIT });
          await sleep(500);
          await page.screenshot({ path: join(shots, `menu-${width}x${height}-${language}${textSize === 'large' ? '-large' : ''}.png`) });
          await context.close();
        }),
      );
  await server.stop();
  console.log(`ok shots: ${shots}`);
}

if (shots) mkdirSync(shots, { recursive: true });
try {
  // Three at a time: the cases mostly wait for their slow networks.
  const queue = [...cases];
  await Promise.all(
    Array.from({ length: 3 }, async () => {
      for (let next = queue.shift(); next; next = queue.shift()) await next();
    }),
  );
  if (shots && !only) await writeShots();
} finally {
  await browser.close();
  lock.release();
}
console.log(failed ? `!! ${failed} check(s) failed` : 'all checks passed');
process.exitCode = failed ? 1 : 0;
