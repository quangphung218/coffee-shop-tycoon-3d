// Checks the panels and the Daily Report for sideways overflow, and the Kho
// panel for layout shift, on the production build in headless Chromium.
// Run through `npm run layout` (builds first). Needs Playwright with Chromium.
//
// For each viewport: a new game, the seven dock panels in order, the shop opened
// at 4x, then the Daily Report of day 1 and its Đánh giá tab from a save this
// tree's sim played the same way (playFirstDay of scripts/lib/saves.mjs: two
// hires, the Kho suggestion bought, the staff alone through the day) up to
// the tick before the report, which the browser plays itself after Tiếp tục
// (day end, autosave, report), so no viewport waits for a day in the
// browser. On every screen the scroll
// boxes must not scroll sideways (scrollWidth <= clientWidth; a line cut with
// text-overflow: ellipsis and its full text in a title is allowed) and no element
// may stick out of the left or right edge of the panel or report card, and
// (#243, scripts/lib/text-faults.mjs) no word may be cut in the middle, no text
// may leave the box drawn around it or lie on other text or an icon. In the
// Kho panel a layout-shift observer runs while the stepper, Auto-restock and
// an over-budget pack count change the order: CLS (shifts without recent
// input, as web-vitals counts it) must be 0, the foot and its rows (totals,
// buy button, hint) must keep their place and size, and the stock list must
// not move. Shifts that follow a click
// are listed per step as notes. The HUD is checked before opening, with the
// camera menu open and while open: three clusters inside the viewport, not
// overlapping, content inside each frame, one row from 1280 px up (same top
// and height) and at most two below, Điều khiển starting in the first row,
// every button at least --size-target (44 px) and, while
// open, each speed button with an icon and an aria-label (1280×800 runs
// this HUD check only). The same HUD check runs again at 390, 1100, 1280 and
// 1440 px on a day with an event ("Tăng giá nhập"), at 390 px and from
// 1100 px with late-game values (nine-digit sum, Tem, Cấp 5), from saves
// written by this tree's sim with the day-1 event swapped.
// P25, at 390×844, 768×1024, 1280×720 and 1440×900, from saves of
// scripts/capture-p25.mjs: the compact Menu on the day-3 morning after a
// click on the Nước cam switch (no Cam), and the Daily Report of the first
// level-up. Both must not overflow and every button must be at least
// --size-target (a positioned ::before counts as tap area); at 390 px a
// Menu row with no label must be at most 72 px and a row with a label
// ("Thiếu …", "Mở …", "Mới") 96 px; at every width no Menu name or meta line
// may be cut (scrollWidth > clientWidth or "…"); at 1280×720 the level-up
// report must fit without scrolling.
// P27, at the same four sizes, from saves of scripts/capture-p27.mjs: Việc
// with the gift card, special order and opened achievements, Nhân viên with
// the Đào tạo confirm open, Nâng cấp with the Tem-priced furniture. Each must
// not overflow, must show those parts and every button must be at least
// --size-target.
// T-51 Phong cách quán, at the same four sizes, from a save of this tree's
// sim (a new game with money and Tem for the cheaper styles): on Tường a
// locked style previewed (its challenge line shown), then a style previewed
// with its in-place Mua confirm open, then Mái hiên with a locked style
// previewed. Each must not overflow, must show those parts, and every button
// and slot tab must be at least --size-target.
// #114: with the panel open the window is resized through the HUD sweep's
// widths (1024 px high): the four slot tabs stay one row inside the panel
// body and each label keeps SLOT_LABEL_SLACK px inside its tab.
// E-20 UX-202 Việc on the morning of week 5 (the first with a side
// challenge), at the same four sizes: the challenge block must not overflow,
// its bar must be at least CHALLENGE_BAR_MIN wide and it names its style.
// E-23 T-81 consent strip, at 390×844, on the day-1 report from the same save
// as the day runs (a fresh browser, so consent is unasked): the strip must
// show both buttons, stay inside the report card, not overflow, every button
// at least --size-target, and its box must not overlap any HUD cluster or
// the dock.
// UX-308/309 no-wrap: on Phong cách quán every .seg label (the slot tabs)
// must stay on one line inside its tab; on the Main Menu at 390×844 and
// 1280×720, with a save of a 24-character shop name made with the doors
// open, every button label ("Tiếp tục" beside its detail, Ván mới, Tải game,
// Cài đặt) must stay on one line. UX-410: at the same two sizes, on day 2
// after High price and High wage ran out, the toasts' "Đặt lại giá Cao" and
// "Đặt lại lương Cao" buttons must stay on one line (white-space: nowrap).
// UX-406: at 390×844 and 1440×900, with Cài đặt open over day 2, no dock
// element (bar, buttons, badges, "Mới" dots) sits above the open modal
// (scripts/lib/probes.mjs dockAboveModal); UX-407: after Đồng ý on the day-1
// report a status line names Cài đặt (part "consent").
// Small screens (part "small", issues #77 #78 #81) with touch and a mobile
// viewport: at 844×390, 640×360, 740×360, 667×375 and 568×320 (phone
// landscape) Kho, Việc and Nâng cấp each get a body of at least
// PANEL_BODY_MIN px with the head and Đóng on top, Kho shows Nhập hàng
// without scrolling, and the panel has no z-index; at 320×568,
// 360×740, 375×667 and 480×854 the HUD check runs before and while open; at all of
// these no HUD text sits under Điều khiển and no dock word breaks across
// lines or leaves its button; at 390×844 a two-finger pinch on the 3D view
// leaves visualViewport.scale at 1. #202 (same part): with touch at 390×844
// and 768×1024 no .key-hint and no kbd shows on the Main Menu, Cài đặt and
// Tạm dừng; at 1280×800 with a mouse every one of them does.
// Phone landscape and the HUD at every width (part "landscape", issues #106
// #107 #109): in the open phase the HUD check runs at every width from 320
// to 1440 px (10 px steps and each breakpoint's edge, 375 and 800 px high),
// for a new game and the late-game event-day save; at the LANDSCAPE sizes the
// dock is one row at most DOCK_ROW_MAX tall with buttons ≥ 44 px, no dock word
// broken, and the 3D shop keeps at least SCENE_BAND_MIN px between the HUD
// and the dock; at 568×320, 640×360, 667×375 and 812×375 the Daily Report of
// day 7 and Tổng kết tuần give their body at least half the viewport height,
// do not overflow and keep every button ≥ 44 px.
// #163 "Chuẩn bị ngày 1" (part "prep"): Việc on the day-1 morning of a new
// game with no staff, in the run's language. At 390×844 the .panel-body must
// not scroll (scrollHeight ≤ clientHeight); at 360×640 it scrolls by at most
// one screen (scrollHeight ≤ 2 × clientHeight). The panel head names the day,
// the sheet must not overflow and every button is at least --size-target.
// #196 (same part): on the mornings of day 1 and day 2, no word of that sheet
// is cut in the middle at 768×1024 and from 641 to 1023 px wide, with the
// folded rows shut and open.
// #205 lost WebGL context (part "lost"): WEBGL_lose_context in an open day at
// the LOAD_VIEWPORTS sizes. The clock stops and the one dialog shown is the
// notice; it must not overflow, as it opens and with the question of a failed
// save, its button labels stay on one line and every button is at least
// --size-target. The restored context brings Tạm dừng back, the day still paused.
// #193 #265 "Có hàng mới về" (part "update") at the DELIVERY_VIEWPORTS sizes,
// with a stand-in for a Service Worker whose new build waits: the line on the
// Main Menu, in Tạm dừng and Cài đặt, also with the reason of a failed save,
// and the card at the end of the day with 1, 2 and 3 notes, with the storage
// full, a failed save and a build that does not come. Each stays inside the
// viewport with its text whole, does not overflow, its button label stays on
// one line and every button is at least --size-target, the main one of the
// card 58 px. At least BOX_SEEN of the box at the door shows, on the menu and at
// night, and the card of the menu stays where it is.
// Second Pha chế tip (part "report"): the report that opens with the longest
// hire tip, at HIRE_TIP_VIEWPORTS; the whole text shows inside its card.
// #246 guests with a name (part "guests") at the GUEST_VIEWPORTS sizes: two
// of them side by side in line, in the first shop and in the expanded one, as
// the camera turns and zooms: their name tags overlap neither each other nor
// an order bubble, face, bar or star, stay inside the screen and let taps
// through. The line at the door stays whole between the HUD and the dock. The
// day-1 report with the promise does not overflow, and at 1280×720 it fits
// without scrolling at Cỡ chữ Nhỏ.
// #257 an object of a guest: part "guests" waits for the line, the toast after
// it (never both) and the story behind "Xem chuyện" at GIFT_VIEWPORTS; part
// "prep" measures "Bạn của quán" with all six rows at every sheet width.
// #268 street stories: part "street" opens the Monday of a two-story week
// (streetStories on in that save only) at STREET_VIEWPORTS: each story and
// each way's name on one line, the picture inside its button, Mở cửa always on
// top, also with the rows open; Menu, Nhân viên and Kho; then Tổng kết tuần.
// QA-001 and QA-007 (part "menu"): on a wide screen the card leaves the door
// free, and from 1920 px on its text is larger; menu, HUD and day report are
// measured at LARGE_VIEWPORTS too. At the rush of an event day the HUD hides
// none of its words there and in a maximised browser (1920×945), where the
// report does not scroll at Cỡ chữ Nhỏ; the lines over the menu card start on
// the screen in a low window (MENU_STATUS_VIEWPORTS).
// LAYOUT_ONLY (day, hud, event, p25, p27, prep, styles, challenge, consent, report, guests, menu, reset, small, landscape, rail, lost, update, hire, street, comma-separated) runs those parts
// only, or one job of a part (guests:phone), and LAYOUT_DAY_WIDTHS (e.g. 390)
// narrows the day runs, so a long run can be split; the default runs
// everything. A part name that does not exist stops the run.
// --changed runs the parts that measure what the files changed since
// origin/main draw (scripts/lib/layout-parts.mjs), three at a time.
// LAYOUT_JOBS=<n> (#192) runs up to n parts at the same time in the one
// browser; the default is 1, for a machine shared with other work. The tables
// keep the same rows in the same order. A part that throws or measures
// nothing is a FAIL row with its name.
// The pages draw no 3D (skipDrawing in scripts/lib/browser.mjs): three.js still
// moves the camera and the guests, so every box is where it would be, and a CPU
// that draws WebGL has nothing to draw. LAYOUT_DRAW=1 or LAYOUT_SHOTS draws.
// Holds the machine's perf lock (scripts/lib/perf-lock.mjs) while Chrome is
// open: it shares the GPU with perf:frames and measure-startup, so it waits
// for a running measurement (PERF_LOCK_WAIT_S) and keeps one from starting
// over it.
// LAYOUT_FONTS=linux, the default on a Mac, gives every text the width it has on
// CI (linuxWidths in scripts/lib/text-faults.mjs); LAYOUT_FONTS=native does not.
// LAYOUT_LETTER_SPACING=0.02em adds that letter-spacing to all text instead: what
// fits with no room left.
// LAYOUT_SHOTS=<dir> saves a screenshot of each landscape dock and report screen there.
// LAYOUT_OFFLINE=1 is for a sandbox that cannot bind a port or start Chrome's
// helper processes: no vite preview, the pages get dist/ through Playwright
// routes and each context gets its own Playwright Chromium in one process
// (--single-process; software WebGL, so slower, layout only).
// Prints PASS/FAIL tables; exits 1 on any FAIL, and when there is no browser.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, normalize, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { BROWSER_ARGS, launchBrowser, skipDrawing } from './lib/browser.mjs';
import { jobLimit, partOf, pickJobs, runJobs } from './lib/jobs.mjs';
import { observeThree } from './lib/capture.mjs';
import { changedFiles, localeFor, partsFor } from './lib/layout-parts.mjs';
import { acquirePerfLock } from './lib/perf-lock.mjs';
import { foreignBuildError, isOwnBuild, withPreview } from './lib/preview.mjs';
import { dockAboveModal } from './lib/probes.mjs';
import { linuxWidths, spaceLetters, textFaults } from './lib/text-faults.mjs';
import { catalogueRegex, loadCatalogue, matchesCatalogue } from './lib/i18n.mjs';
import { clockOf, loadSim, newGame, playDay, playFirstDay, playToReport, saveText } from './lib/saves.mjs';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const PORT = Number(process.env.LAYOUT_PORT ?? 4173);
const URL_BASE = `http://127.0.0.1:${PORT}/`;
/** Date.now() inside the page is frozen at this value, so New Game always gets the same seed. */
const FIXED_NOW = 1760400000000;
const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
];
/** Desktops where the whole UI is larger (QA-007, --px in tokens.css). */
const LARGE_VIEWPORTS = [
  { width: 1920, height: 1080 },
  { width: 2560, height: 1440 },
];
/** A maximised browser on a Full HD screen: the screen less the system's bars and the browser's own (1920×945). */
const MAXIMISED = { width: 1920, height: 945 };
/** Dock panels in dock order (src/ui/panels/index.ts PREP_PANELS). */
const PANELS = [
  ['tasks', 'Việc'],
  ['menu', 'Menu'],
  ['inventory', 'Kho'],
  ['staff', 'Nhân viên'],
  ['marketing', 'Marketing'],
  ['upgrades', 'Nâng cấp'],
  ['styles', 'Phong cách quán'],
];
/** Staff hired in the Nhân viên panel so the day serves customers and the report has content. */
const HIRES = 2;
/** The New Game form's shop name (src/ui/screens/newGame.ts) and the difficulty startDayOne picks. */
const NEW_GAME = { shopName: 'Cà Phê Gió Mùa', difficulty: 'easy' };
/** Sub-pixel slack for box edges and the foot height, CSS px. */
const EPS = 0.5;
/** Slack of textFaults, CSS px: a glyph's advance may end up to 1 px past its box and still draw inside. */
const TEXT_EPS = 1;
/** Elements listed per failing check. */
const SHOW = 6;

const OFFLINE = process.env.LAYOUT_OFFLINE === '1';
/** LAYOUT_SHOTS=<dir>: the landscape checks also save a screenshot of each screen they measure there. */
const SHOTS = process.env.LAYOUT_SHOTS;

/** LAYOUT_DRAW=1, or LAYOUT_SHOTS (its pictures show the shop): the pages draw the 3D scene. The checks read boxes only, so by default nothing is drawn (skipDrawing). */
const DRAW = process.env.LAYOUT_DRAW === '1' || Boolean(SHOTS);

/**
 * LAYOUT_TEXT_SIZE=medium|large (#137): every page opens at that "Cỡ chữ"
 * (115 % / 130 %), the contexts that write no other setting included.
 * Unset = small (100 %), the default.
 */
const TEXT_SIZE = process.env.LAYOUT_TEXT_SIZE ?? 'small';
/** --changed: only what draws the files that differ from origin/main (scripts/lib/layout-parts.mjs). */
const CHANGED_FILES = process.argv.includes('--changed') ? changedFiles(ROOT) : null;
/**
 * LAYOUT_LOCALE=en (or --locale en, #134): every page opens in that language
 * (the `language` setting) and the checks find buttons and read lines by the
 * catalogue's text in it. Unset = vi, or the language of the changed texts
 * with --changed.
 */
const ASKED_LOCALE = process.argv.includes('--locale') ? process.argv[process.argv.indexOf('--locale') + 1] : process.env.LAYOUT_LOCALE;
const TEXTS = localeFor(CHANGED_FILES ?? []);
const LOCALE = ASKED_LOCALE ?? TEXTS.locale;
if (!['vi', 'en'].includes(LOCALE)) throw new Error(`LAYOUT_LOCALE / --locale must be vi or en, not ${LOCALE}`);
/** src/i18n/format.ts, loaded in main() before any page opens. */
let i18n = null;
/** Catalogue string `key` in LOCALE. */
const L = (key, params) => i18n.formatMessage(LOCALE, key, params);
/** A RegExp of catalogue string `key` in LOCALE, params as RegExp sources (`{ n: '\\d+' }`). */
const LR = (key, params, flags) => new RegExp(catalogueRegex(i18n.formatMessage, LOCALE, key, params), flags);
/** True when `text` is catalogue string `key` in LOCALE for whole numbers in `ranges` (`{ n: [0, 60] }`); plural strings included. */
const LM = (key, text, ranges, fixed) => matchesCatalogue(i18n.formatMessage, LOCALE, key, text ?? '', ranges, fixed);
/**
 * LAYOUT_LETTER_SPACING=0.02em (#243): every page adds this letter-spacing to
 * all its text. Linux draws the same font a little wider than macOS, so a run
 * with it here shows what has no room left before CI does. Unset = none.
 */
const LETTER_SPACING = process.env.LAYOUT_LETTER_SPACING;
/**
 * On a Mac every text gets the width it has on the CI runner before it is
 * measured (linuxWidths), so a line too long for CI is red here first.
 * LAYOUT_FONTS=native measures the machine's own widths.
 */
const FONTS = process.env.LAYOUT_FONTS ?? (process.platform === 'darwin' && !LETTER_SPACING ? 'linux' : 'native');
if (!['linux', 'native'].includes(FONTS)) throw new Error(`LAYOUT_FONTS must be linux or native, not ${FONTS}`);
if (!['small', 'medium', 'large'].includes(TEXT_SIZE)) throw new Error(`LAYOUT_TEXT_SIZE must be small, medium or large, not ${TEXT_SIZE}`);
const TEXT_SIZE_LABEL = { small: 'Nhỏ 100 %', medium: 'Vừa 115 %', large: 'Lớn 130 %' }[TEXT_SIZE];
/** --font-scale of LAYOUT_TEXT_SIZE (src/save/settings.ts TEXT_SCALES). */
const TEXT_SCALE = { small: 1, medium: 1.15, large: 1.3 }[TEXT_SIZE];
/** Settings for the measured runs: no sound, low quality, LAYOUT_TEXT_SIZE. */
const QUIET_SETTINGS = { musicVolume: 0, sfxVolume: 0, quality: 'low', gameSpeed: 1, cameraKeys: 'qe-wasd', textSize: TEXT_SIZE, language: LOCALE };
/** Settings written by the contexts that otherwise keep the defaults: the text size, and low quality, as a CI runner draws WebGL on the CPU. */
const TEXT_SIZE_SETTINGS = { quality: 'low', textSize: TEXT_SIZE, language: LOCALE };

/** Saves `page` as <SHOTS>/<name>.png when LAYOUT_SHOTS is set. */
async function shot(page, name) {
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`) });
}

/**
 * LAYOUT_OFFLINE: a stand-in for the Browser whose newContext launches its own
 * Chromium in one process (that mode holds one context; closing the context
 * closes it) and answers URL_BASE from dist/ instead of a server.
 */
function offlineBrowser() {
  const dist = join(ROOT, 'dist');
  return {
    async newContext(options) {
      const browser = await chromium.launch({ headless: process.env.LAYOUT_HEADED !== '1', args: [...BROWSER_ARGS, '--single-process'] });
      const context = await browser.newContext({ serviceWorkers: 'block', ...options });
      await context.route(`${URL_BASE}**`, (route) => {
        const path = decodeURIComponent(new URL(route.request().url()).pathname);
        const file = join(dist, normalize(path.endsWith('/') ? `${path}index.html` : path));
        if (!file.startsWith(dist) || !existsSync(file)) return route.fulfill({ status: 404 });
        return route.fulfill({ path: file });
      });
      const close = context.close.bind(context);
      context.close = async () => {
        await close();
        await browser.close();
      };
      return context;
    },
    async close() {},
  };
}

async function startPreview() {
  // Without a build, vite preview answers 404 and never looks started.
  if (!existsSync(join(ROOT, 'dist', 'index.html'))) throw new Error('no dist/index.html: run npm run build first (npm run layout does)');
  if (OFFLINE) return null;
  const vite = join(ROOT, 'node_modules', '.bin', 'vite');
  const server = spawn(vite, ['preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], { cwd: ROOT, stdio: 'ignore' });
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) throw new Error(`vite preview exited (port ${PORT} busy?)`);
    let page = null;
    try {
      const res = await fetch(URL_BASE);
      if (res.ok) page = await res.text();
    } catch {
      // not listening yet
    }
    if (page !== null) {
      // Another worktree's preview on the same port answers too: only this tree's dist/ counts.
      if (isOwnBuild(page, join(ROOT, 'dist'))) return server;
      server.kill();
      throw foreignBuildError(PORT, 'LAYOUT_PORT');
    }
    await sleep(200);
  }
  server.kill();
  throw new Error('vite preview did not start');
}

/** For a measurement with no settle() before it: the text now shown gets CI's widths, and the HUD two frames to fit them. */
async function linuxText(page) {
  if (FONTS !== 'linux') return;
  await page.evaluate(linuxWidths);
  await rereadTags(page);
}

/** guestTags.ts keeps the size of a tag until its class or its text changes: a class that comes or goes makes it read the size again. */
function rereadTags(page) {
  return page.evaluate(() => {
    for (const el of document.querySelectorAll('#ui > :is(.guest-tag, .guest-line)')) el.classList.toggle('is-measured');
    return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
}

/** Waits for the finite CSS animations (panel slide-in, report drop) to end, then two frames. */
async function settle(page) {
  if (FONTS === 'linux') await page.evaluate(linuxWidths);
  return page.evaluate(async () => {
    const running = document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity);
    await Promise.race([Promise.all(running.map((a) => a.finished.catch(() => {}))), new Promise((r) => setTimeout(r, 3000))]);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
}

/**
 * Runs in the page. `frame` is the box content must stay inside (its padding
 * box, left to right); `scrollers` are the boxes that must not scroll
 * sideways. Every descendant of `frame` that clips or scrolls its overflow is
 * checked the same way, and every visible descendant must lie inside it.
 */
function measure({ frame, scrollers, eps }) {
  const describe = (el) => {
    const cls = [...el.classList].slice(0, 2).map((c) => `.${c}`).join('');
    const data = [...el.attributes].find((a) => a.name.startsWith('data-'));
    const text = (el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 32);
    return `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${cls}${data ? `[${data.name}="${data.value}"]` : ''}${text ? ` "${text}"` : ''}`;
  };
  const root = document.querySelector(frame);
  if (!root) return { error: `${frame} not found` };
  const box = root.getBoundingClientRect();
  const left = box.left + root.clientLeft;
  const right = left + root.clientWidth;
  const wide = [];
  const ellipsized = [];
  const seen = new Set();
  // A line cut with text-overflow: ellipsis whose full text is in a title on
  // it or an ancestor (the level-up unlock chips) is not an overflow.
  const ellipsis = (el) => {
    if (getComputedStyle(el).textOverflow !== 'ellipsis') return false;
    const text = (el.textContent ?? '').trim();
    return text !== '' && el.closest('[title]')?.getAttribute('title') === text;
  };
  const checkScroll = (el) => {
    if (seen.has(el)) return;
    seen.add(el);
    if (el.scrollWidth <= el.clientWidth) return;
    if (ellipsis(el)) ellipsized.push(describe(el));
    else wide.push(`${describe(el)} scrollWidth ${el.scrollWidth} > clientWidth ${el.clientWidth}`);
  };
  const doc = document.documentElement;
  if (doc.scrollWidth > doc.clientWidth) wide.push(`html scrollWidth ${doc.scrollWidth} > clientWidth ${doc.clientWidth}`);
  let scrollChecked = 0;
  for (const sel of scrollers) {
    for (const el of document.querySelectorAll(sel)) {
      checkScroll(el);
      scrollChecked++;
    }
  }
  const outside = [];
  if (box.left < -eps || box.right > innerWidth + eps) outside.push(`${frame} ${box.left.toFixed(1)}..${box.right.toFixed(1)} outside the viewport 0..${innerWidth}`);
  let checked = 0;
  for (const el of root.querySelectorAll('*')) {
    if (el.closest('svg') && el.tagName.toLowerCase() !== 'svg') continue;
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    // Hidden, display: contents and the 1px .sr-only labels (they clip their text on purpose).
    if (r.width <= 1 || r.height <= 1 || cs.visibility === 'hidden' || cs.position === 'fixed') continue;
    if (cs.overflowX !== 'visible') {
      checkScroll(el);
      scrollChecked++;
    }
    checked++;
    if (r.left < left - eps || r.right > right + eps) {
      outside.push(`${describe(el)} ${r.left.toFixed(1)}..${r.right.toFixed(1)} outside ${left.toFixed(1)}..${right.toFixed(1)}`);
    }
  }
  return { wide, outside, ellipsized, checked, scrollChecked };
}

/**
 * One row per screen: nothing overflows (measure), and no text in it is cut in
 * a word, leaves its box or lies on other text (textFaults, #243).
 */
async function checkScreen(page, results, viewport, screen, opts) {
  await settle(page);
  const m = await page.evaluate(measure, { ...opts, eps: EPS });
  const text = await page.evaluate(textFaults, { root: opts.text ?? opts.frame, eps: TEXT_EPS });
  const fails = m.error ? [m.error] : [...m.wide, ...m.outside, ...text.out];
  results.push({
    viewport,
    screen,
    pass: fails.length === 0,
    detail: m.error ?? `${m.scrollChecked} scroll box, ${m.checked} phần tử, ${text.count} từ; ${m.wide.length} tràn scroll, ${m.outside.length} lệch khung, ${text.out.length} lỗi chữ${m.ellipsized.length ? `; ${m.ellipsized.length} chữ "…" có title đủ tên` : ''}`,
    fails,
  });
}

/**
 * HUD (P23): the three clusters must sit inside the viewport, not overlap,
 * hold their content inside their frame and take at most `maxRows` rows;
 * an open camera menu must stay inside the viewport.
 */
/**
 * Waits until the HUD has its final shape: webfonts loaded, then two frames
 * for the ResizeObserver behind hud.ts fitRow to add its step classes. Read
 * before that, a larger "Cỡ chữ" showed the full HUD that fitRow shortens a
 * moment later (#137 review: the result changed from run to run).
 */
async function hudSettled(page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    for (let i = 0; i < 2; i++) await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
}

/**
 * Runs in the page (checkHud): the HUD chips main shows at this width must
 * still show at any "Cỡ chữ" (#137 review): weather and event (when today has
 * them) and Tem from 360 px, the level from 390 px. Only the < 360 / < 390 px
 * short forms of ui.css may hide them.
 */
function hudChipsHidden() {
  const out = [];
  const shown = (el) => el.checkVisibility() && el.getBoundingClientRect().width > 1;
  const want = [];
  // #162: a phone held upright moves weather, event and Tem out of the bar
  // (Việc and Phong cách show them); the level ring stays from 360 px.
  if (matchMedia('(max-width: 640px) and (min-height: 501px)').matches) {
    const level = document.querySelector('.hud .hud-level');
    if (innerWidth >= 360 && level && !level.hidden) want.push(['cấp quán', level]);
  } else if (innerWidth >= 360) {
    const week = document.querySelector('.hud .hud-week');
    if (week && !week.hidden) for (const c of week.querySelectorAll('.week-chip:not([hidden])')) want.push([`chip ${c.dataset.chip}`, c]);
    const tem = document.querySelector(".hud .hud-val:has(> [data-stat='tickets'])");
    if (tem && !tem.hidden) want.push(['Tem', tem]);
  }
  if (innerWidth >= 390 && !matchMedia('(max-width: 640px) and (min-height: 501px)').matches) {
    const level = document.querySelector('.hud .hud-level');
    if (level && !level.hidden) want.push(['cấp quán', level]);
  }
  for (const [name, el] of want) if (!shown(el)) out.push(`${name} hidden (.hud ${[...document.querySelector('.hud').classList].join('.')})`);
  return out;
}

/**
 * Runs in the page (checkHud), UX-601: no Tiến độ number stands alone. The
 * rating keeps its star icon at every width and "Cỡ chữ" (only the coin may
 * step out: "tr" / "₫" say money), and two values side by side in Tiến độ
 * stay at least `minGap` px apart ("341 tr5,0" read as one number).
 */
function hudValueFails({ minGap }) {
  const out = [];
  const shown = (el) => el.checkVisibility() && el.getBoundingClientRect().width > 1;
  const cls = () => [...document.querySelector('.hud').classList].join('.');
  const star = document.querySelector('.hud .hud-progress .hud-val > .ic[data-icon="i-star"]');
  if (!star) out.push('rating: no star icon in Tiến độ');
  else if (!shown(star.parentElement)) out.push(`rating hidden (.hud ${cls()})`);
  else if (!shown(star)) out.push(`rating without its star icon (.hud ${cls()})`);
  const vals = [...document.querySelectorAll('.hud .hud-progress > .hud-val, .hud .hud-progress > .hud-level')].filter(shown);
  for (let i = 1; i < vals.length; i++) {
    const a = vals[i - 1].getBoundingClientRect();
    const b = vals[i].getBoundingClientRect();
    if (b.top >= a.bottom || a.top >= b.bottom) continue; // not on one line
    const gap = b.left - a.right;
    if (gap < minGap) out.push(`Tiến độ: "${vals[i - 1].textContent.trim()}" and "${vals[i].textContent.trim()}" ${gap.toFixed(1)} px apart, at least ${minGap} (.hud ${cls()})`);
  }
  return out;
}

async function checkHud(page, results, viewport, screen, maxRows) {
  await settle(page);
  await hudSettled(page);
  const m = await page.evaluate(hudProbe, { eps: EPS });
  const fails = [...m.fails, ...hudRowFails(m, maxRows), ...(await page.evaluate(hudChipsHidden)), ...(await page.evaluate(hudValueFails, { minGap: 6 - EPS }))];
  await shot(page, `hud-${viewport}-${screen.replace(/[^\p{L}\d]+/gu, '-')}`);
  const event = m.event ? `; sự kiện ${m.event}` : '';
  results.push({ viewport, screen, pass: fails.length === 0, detail: `${m.rows} hàng, cao ${m.height} px; ${m.widths}; ${m.buttons} nút ≥ 44 px${event}`, fails });
}

/** More than `maxRows` rows, or (one row) frames that do not share their top edge and height. */
function hudRowFails(m, maxRows) {
  const fails = [];
  if (m.rows > maxRows) fails.push(`${m.rows} rows, at most ${maxRows}`);
  // One row: the three frames share their top edge and height.
  if (maxRows === 1 && m.tops.length) {
    const [, top0, h0] = m.tops[0];
    for (const [n, top, h] of m.tops) {
      if (Math.abs(top - top0) > EPS || Math.abs(h - h0) > EPS) fails.push(`${n} top ${top.toFixed(1)} h ${h.toFixed(1)} ≠ ${top0.toFixed(1)} h ${h0.toFixed(1)}`);
    }
  }
  return fails;
}

/**
 * Runs in the page (checkHud): the three clusters inside the viewport, not
 * overlapping, content inside each frame, Điều khiển starting in the first
 * row, an open camera menu inside the viewport, every button ≥ --size-target
 * and, while open, each speed button with an icon and an aria-label.
 */
function hudProbe({ eps }) {
  const fails = [];
  const name = (el) => el.dataset.cluster ?? el.className;
  const clusters = [...document.querySelectorAll('.hud > .hud-cluster')];
  if (clusters.length !== 3) fails.push(`${clusters.length} clusters, expected 3`);
  const doc = document.documentElement;
  if (doc.scrollWidth > doc.clientWidth) fails.push(`html scrollWidth ${doc.scrollWidth} > clientWidth ${doc.clientWidth}`);
  const boxes = clusters.map((c) => [c, c.getBoundingClientRect()]);
  for (const [c, r] of boxes) {
    if (r.left < -eps || r.right > innerWidth + eps) fails.push(`${name(c)} ${r.left.toFixed(1)}..${r.right.toFixed(1)} outside 0..${innerWidth}`);
    if (c.scrollWidth > c.clientWidth + 1) fails.push(`${name(c)} scrollWidth ${c.scrollWidth} > clientWidth ${c.clientWidth}`);
    for (const el of c.querySelectorAll('*')) {
      if (el.closest('.hud-menu') || (el.closest('svg') && el.tagName.toLowerCase() !== 'svg')) continue;
      const e = el.getBoundingClientRect();
      if (e.width <= 1 || e.height <= 1) continue;
      if (e.left < r.left - eps || e.right > r.right + eps) fails.push(`${name(c)}: ${el.tagName.toLowerCase()}.${[...el.classList].join('.')} ${e.left.toFixed(1)}..${e.right.toFixed(1)} outside ${r.left.toFixed(1)}..${r.right.toFixed(1)}`);
    }
  }
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const [a, ra] = boxes[i];
      const [b, rb] = boxes[j];
      if (ra.left < rb.right - eps && rb.left < ra.right - eps && ra.top < rb.bottom - eps && rb.top < ra.bottom - eps) fails.push(`${name(a)} ${ra.left.toFixed(1)}..${ra.right.toFixed(1)} overlaps ${name(b)} ${rb.left.toFixed(1)}..${rb.right.toFixed(1)} (.hud ${[...document.querySelector('.hud').classList].join('.')})`);
    }
  }
  // A cluster starts a new row when it begins below the shortest cluster
  // of the current row: centred clusters of different heights share a row
  // with different tops, and Điều khiển spans both grid rows.
  const spans = boxes.map(([, r]) => [r.top, r.bottom]).sort((a, b) => a[0] - b[0]);
  let rows = 0;
  let rowBottom = -Infinity;
  for (const [top, bottom] of spans) {
    if (top >= rowBottom - eps) {
      rows++;
      rowBottom = bottom;
    } else rowBottom = Math.min(rowBottom, bottom);
  }
  // Điều khiển starts in the first row: never wrapped alone under Tiến độ.
  const at = (n) => boxes.find(([c]) => c.dataset.cluster === n)?.[1];
  const today = at('today');
  const controls = at('controls');
  if (today && controls && controls.top >= today.bottom - eps) fails.push(`controls top ${controls.top.toFixed(1)} below today ${today.top.toFixed(1)}..${today.bottom.toFixed(1)}`);
  const menu = document.querySelector('.hud-menu:not([hidden])');
  if (menu) {
    const r = menu.getBoundingClientRect();
    if (r.left < -eps || r.right > innerWidth + eps) fails.push(`menu ${r.left.toFixed(1)}..${r.right.toFixed(1)} outside 0..${innerWidth}`);
  }
  // Every shown button is at least --size-target on both sides.
  const target = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--size-target')) || 44;
  const shown = (el) => {
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1 && getComputedStyle(el).visibility !== 'hidden';
  };
  const buttons = [...document.querySelectorAll('.hud button')].filter(shown);
  for (const b of buttons) {
    const r = b.getBoundingClientRect();
    if (r.width < target - eps || r.height < target - eps) fails.push(`button ${b.dataset.action ?? b.dataset.speed ?? b.getAttribute('aria-label')} ${r.width.toFixed(1)}×${r.height.toFixed(1)} < ${target} px`);
  }
  // While open, the speed control shows: each speed button an icon and a name.
  const speed = buttons.filter((b) => b.matches('.speed button, .speed-cycle'));
  const open = document.querySelector('.phases li[aria-current="step"]')?.dataset.phase;
  if (open && open !== 'preparation' && speed.length === 0) fails.push('no speed button shown while open');
  for (const b of speed) {
    const ic = b.querySelector('.ic');
    if (!ic || !shown(ic)) fails.push(`speed button ${b.getAttribute('aria-label')} shows no icon`);
    if (!b.getAttribute('aria-label')) fails.push('speed button without aria-label');
  }
  const event = document.querySelector('.hud [data-chip="event"]:not([hidden])');
  const bar = document.querySelector('.hud').getBoundingClientRect();
  return {
    fails,
    rows,
    tops: boxes.map(([c, r]) => [name(c), r.top, r.height]),
    height: Math.round(bar.height),
    widths: boxes.map(([c, r]) => `${name(c)} ${Math.round(r.width)}`).join(', '),
    buttons: buttons.length,
    event: event?.getAttribute('aria-label')?.split(':')[0] ?? null,
  };
}

/**
 * "Mở cửa" through the start-day guard (src/ui/openGuard.ts): with no staff
 * or no dish in stock (a new game, the event-day saves) the HUD asks first and
 * the day only opens after "Vẫn mở cửa". Waiting for the speed control
 * without that click timed out on every HUD-only and event-day run.
 */
async function openShop(page) {
  await page.locator('.hud [data-action="open"]').click();
  await page.waitForFunction(() => document.querySelector('.hud .speed:not([hidden]), .hud .hud-confirm [data-action="confirm"]'));
  const confirm = page.locator('.hud .hud-confirm [data-action="confirm"]');
  if (await confirm.count()) await confirm.click();
}

/** Sets 4x: the speed option where the group shows, else the phone's cycling button until it reads 4x. */
async function setSpeed4(page) {
  // Right after "Mở cửa" the HUD has not redrawn yet; the group and the
  // cycling button lose `hidden` together on the next frame.
  await page.locator('.hud .speed:not([hidden])').waitFor({ state: 'attached' });
  const option = page.locator('.hud .speed [data-speed="4"]');
  if (await option.isVisible()) return option.click();
  const cycle = page.locator('.hud [data-action="speed-cycle"]');
  for (let i = 0; i < 3; i++) {
    const now = await cycle.getAttribute('data-current');
    if (now === '4') return;
    await cycle.click();
    // The HUD redraws on the next frame.
    await page.locator(`.hud [data-action="speed-cycle"]:not([data-current="${now}"])`).waitFor();
  }
  throw new Error('the speed button did not reach 4x');
}

/** Rows the HUD may take: one on a wide screen, two from 1279 px down. */
const hudRows = (viewport) => (viewport.width >= 1280 ? 1 : 2);

/** New game on Easy up to the HUD of day 1. */
async function startDayOne(page) {
  await page.goto(URL_BASE);
  const newGame = page.locator(menuButton('difficulty'));
  await newGame.waitFor();
  await page.locator('#boot').waitFor({ state: 'detached' });
  await page.locator('#scene.is-ready').waitFor({ timeout: 60_000 });
  await newGame.click();
  await page.locator('label.choice', { has: page.locator('input[value="easy"]') }).click();
  await page.getByRole('button', { name: L('screens.newGame.start'), exact: true }).click();
  await inShop(page);
  await page.locator('.hud [data-action="open"]').waitFor();
}

/** HUD before opening, with the camera menu open, and while open at 4x. */
async function checkHudPhases(page, results, viewport) {
  const size = `${viewport.width}×${viewport.height}`;
  await checkHud(page, results, size, 'HUD: chuẩn bị', hudRows(viewport));
  // A phone held upright has no camera menu: Tạm dừng holds the reset (#162).
  const more = page.locator('.hud [data-action="more"]');
  if (!(await more.isVisible())) return;
  await more.click();
  await checkHud(page, results, size, 'HUD: menu camera', hudRows(viewport));
  await page.keyboard.press('Escape');
  await page.locator('.hud-menu').waitFor({ state: 'hidden' });
}

/** Viewports where only the HUD is checked (no panels or day). */
const HUD_ONLY = [{ width: 1280, height: 800 }, ...LARGE_VIEWPORTS];

async function runHudOnly(browser, viewport, results) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  await context.addInitScript(
    ({ now, settings }) => {
      Date.now = () => now;
      localStorage.setItem('cst3d:settings', JSON.stringify(settings));
    },
    { now: FIXED_NOW, settings: QUIET_SETTINGS },
  );
  const page = await context.newPage();
  try {
    await startDayOne(page);
    await checkHudPhases(page, results, viewport);
    await openShop(page);
    await setSpeed4(page);
    await checkHud(page, results, `${viewport.width}×${viewport.height}`, 'HUD: mở cửa', hudRows(viewport));
  } finally {
    await context.close();
  }
}

/** Viewports of the event-day HUD check. */
const EVENT_DAY = [
  { width: 390, height: 844 },
  // At 390 px the nine-digit sum overlapped Điều khiển before opening; the
  // HUD now shows it compact ("110 tr", formatMoneyShort).
  { width: 390, height: 844, late: true },
  // From 1024 px up with LATE_GAME values. Between the tablet grid and one
  // row: two rows (.is-stacked), never Điều khiển alone.
  { width: 1100, height: 800, late: true },
  { width: 1280, height: 800, late: true },
  // The event's name shows again from 1440 px (ui.css).
  { width: 1440, height: 900, late: true },
  { width: 1920, height: 1080, late: true },
];
/** The event with the longest name (DAY_EVENT_LABELS "Kiểm tra vệ sinh", #133). */
const EVENT = 'health_inspection';
/** #133: the decision event with the longest offer line (drink name and prepaid sum) on the Task Board. */
const DECISION_EVENT = 'group_booking';
/** #133: viewports of the Task Board with Nhận / Bỏ qua: the phone, the short landscape phone and the narrowest panel. */
const DECISION_DAY = [
  { width: 390, height: 844 },
  { width: 568, height: 320 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
];
/**
 * Late-game HUD values (T451 report: a nine-digit sum, Tem, Cấp 5 at
 * 2929/7000): at 1440 px they pushed Điều khiển to a second row.
 */
const LATE_GAME = { money: 109_582_093, tickets: 2, shopLevel: 5, xp: 14_929 };

/** This tree's sim, save code, retention (Tem) and staff (hire roles), loaded once through vite. */
const loadTree = () =>
  loadSim(ROOT, {
    retention: '/src/sim/retention.ts',
    staff: '/src/sim/staff.ts',
    challenges: '/src/sim/challenges.ts',
    week: '/src/sim/week.ts',
    weekData: '/src/sim/data/week.ts',
    levels: '/src/sim/data/levels.ts',
  });

/**
 * Autosave of a new Easy game on the morning of day 1, its plan turned into
 * an EVENT day (day 1 is always the grand opening), with LATE_GAME values
 * when `late`, written by the sim and save code of this tree (`mods` of loadTree).
 */
function eventDaySave(mods, late, event = EVENT) {
  const state = mods.stateMod.createNewGame('Quán Thử', 'easy', FIXED_NOW >>> 0);
  const today = state.week?.plan.find((p) => p.day === 1);
  if (!today) throw new Error('the new game has no week plan');
  today.event = event;
  if (late) {
    state.money = LATE_GAME.money;
    state.shopLevel = LATE_GAME.shopLevel;
    state.xp = LATE_GAME.xp;
    mods.retention.ensureRetention(state).tickets = LATE_GAME.tickets;
  }
  return saveText(mods.save, state, FIXED_NOW);
}

/**
 * Autosave one tick before the Daily Report of day 1 of the game runViewport
 * starts (same name, difficulty and seed), with HIRES hired and the Kho
 * suggestion bought as the panels do it, the day run by the staff alone;
 * played by this tree's sim (playFirstDay) instead of waiting for the
 * browser's 4x day. The browser plays that last tick itself after Tiếp tục,
 * so the report, its autosave line and toasts come up the usual way.
 */
function firstDaySave(mods) {
  const state = playFirstDay(mods, { ...NEW_GAME, seed: FIXED_NOW >>> 0, hires: HIRES });
  const peek = structuredClone(state);
  mods.sim.step(peek, 1);
  const r = peek.lastReport;
  if (peek.phase !== 'report' || !r) throw new Error('day 1 does not end on the next tick');
  console.log(`day-1 save at ${clockOf(state.minute)}, one tick before the report: ${r.customersServed}/${r.customersArrived} khách, doanh thu ${r.revenue}, ${state.staff.length} nhân viên`);
  return saveText(mods.save, state, FIXED_NOW);
}

/**
 * firstDaySave whose report opens with the longest hire tip, "thuê Pha chế thứ
 * hai" (docs/reports/steady-30.md): one Pha chế and one Phục vụ, a long wait
 * for the Pha chế and money for the wage.
 */
function secondBaristaSave(mods) {
  const state = playFirstDay(mods, { ...NEW_GAME, seed: FIXED_NOW >>> 0, hires: HIRES });
  state.money = 50_000_000;
  state.today.outOfStock = {};
  state.today.baristaWaitMinutes = state.today.customersArrived * 25;
  const peek = structuredClone(state);
  mods.sim.step(peek, 1);
  const key = peek.lastReport?.suggestions[0]?.message?.key;
  if (key !== 'report.tip.hireSecondBarista') throw new Error(`the report opens with ${key ?? 'no tip'}, expected report.tip.hireSecondBarista`);
  return saveText(mods.save, state, FIXED_NOW);
}

/** Desktops with the larger UI (QA-007), where the HUD still says every word it says at 1440 px. */
const HUD_WORDS_VIEWPORTS = [...LARGE_VIEWPORTS, MAXIMISED];

/** Autosave at 11:30 of an EVENT day in week 2 with the longest late-game values: the widest the HUD gets. */
function rushSave(mods) {
  const state = mods.stateMod.createNewGame('Quán Thử', 'easy', FIXED_NOW >>> 0);
  state.day = state.today.day = 12;
  state.week.index = 2;
  state.week.startedDay = 8;
  for (const p of state.week.plan) p.event = EVENT;
  Object.assign(state, { money: LATE_GAME.money, shopLevel: 9, xp: mods.levels.LEVELS[8].xpToReach + 9999, phase: 'peak', minute: 11 * 60 + 30 });
  mods.retention.ensureRetention(state).tickets = 22;
  return saveText(mods.save, state, FIXED_NOW);
}

/** The words .is-compact hides (event, XP count, next change, Tua, Dừng) all show at the rush of an event day, and the HUD keeps one row. */
async function checkHudWords(browser, viewport, save, results) {
  const size = `${viewport.width}×${viewport.height}`;
  const { context, page } = await resumeSave(browser, viewport, save, '.hud [data-chip="event"]:not([hidden])');
  try {
    await page.locator('.hud .speed:not([hidden])').waitFor();
    await checkHud(page, results, size, 'HUD: cao điểm (ngày sự kiện, tuần 2)', 1);
    const m = await page.evaluate(() => {
      const hud = document.querySelector('.hud');
      const words = ['.week-chip-label', '.hud-level .xp-num', '.ph-next', '[data-action="skip"] .lbl-long', '[data-action="pause"] .lbl-long'].map((sel) => {
        const el = hud.querySelector(sel);
        return { sel, text: el?.textContent.trim() ?? '', shown: Boolean(el?.checkVisibility()) && el.getBoundingClientRect().width > 1 };
      });
      return { words, cls: [...hud.classList].join('.') };
    });
    const fails = m.words.filter((w) => !w.shown || !w.text).map((w) => `${w.sel} "${w.text}" not shown (.${m.cls})`);
    if (m.cls.includes('is-compact')) fails.push(`.${m.cls}: the HUD hides its words`);
    results.push({ viewport: size, screen: 'HUD: cao điểm, đủ chữ', pass: fails.length === 0, detail: `${m.words.map((w) => w.text).join(' | ')} (.${m.cls})`, fails });
  } finally {
    await context.close();
  }
}

/** HUD of an EVENT day (from eventDaySave) before opening, with the menu and while open. */
async function runEventDay(browser, viewport, results, eventSave) {
  const size = `${viewport.width}×${viewport.height}`;
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  await context.addInitScript(
    ({ now, settings, save }) => {
      Date.now = () => now;
      localStorage.setItem('cst3d:settings', JSON.stringify(settings));
      localStorage.setItem(save.key, save.text);
    },
    { now: FIXED_NOW, settings: QUIET_SETTINGS, save: eventSave },
  );
  const page = await context.newPage();
  try {
    await page.goto(URL_BASE);
    await page.locator('#boot').waitFor({ state: 'detached' });
    await page.locator('#scene.is-ready').waitFor({ timeout: 60_000 });
    await page.locator(menuButton('continue')).click();
    await inShop(page);
    await page.locator('.hud [data-action="open"]').waitFor();
    // Attached, not visible: a phone held upright shows the event in Việc, not on its bar (#162).
    await page.locator('.hud [data-chip="event"]:not([hidden])').waitFor({ state: 'attached' });
    const before = results.length;
    await checkHudPhases(page, results, viewport);
    await openShop(page);
    await setSpeed4(page);
    await checkHud(page, results, size, 'HUD: mở cửa', hudRows(viewport));
    for (const r of results.slice(before)) r.screen += viewport.late ? ' (ngày sự kiện, cuối game)' : ' (ngày sự kiện)';
  } finally {
    await context.close();
  }
}

/**
 * #133: the Task Board on the morning of a DECISION_EVENT day: the offer with
 * Nhận / Bỏ qua fits the panel and both buttons show; after Nhận, the
 * "Đã nhận" line fits too, and so does Menu with its locked prices (#208).
 */
async function runDecisionDay(browser, viewport, results, save) {
  const size = `${viewport.width}×${viewport.height}`;
  const { context, page } = await resumeSave(browser, viewport, save, 'nav.dock');
  try {
    await openPanel(page, 'tasks');
    const block = '#ui > .panel:not([hidden]) [data-block="event-decision"]';
    await page.locator(`${block} [data-action="event-accept"]`).waitFor();
    await page.locator(block).scrollIntoViewIfNeeded();
    await checkScreen(page, results, size, 'Việc: sự kiện chọn (Nhận / Bỏ qua)', PANEL_FRAME);
    await page.locator(`${block} [data-action="event-accept"]`).click();
    await page.locator(`${block} [data-decision="accepted"]`).waitFor();
    await checkScreen(page, results, size, 'Việc: sự kiện chọn (Đã nhận)', PANEL_FRAME);
    // #208: the group prepaid, so Menu locks its drink's price and Mức giá, each with a reason line.
    await page.locator('#ui > .panel:not([hidden]) .panel-head button').click();
    await page.locator('#ui > .panel').waitFor({ state: 'hidden' });
    await openPanel(page, 'menu');
    const menu = '#ui > .panel:not([hidden])';
    await page.locator(`${menu} [data-seg="price"][aria-disabled="true"]`).waitFor();
    await page.locator(`${menu} [data-section="item-prices"] > .reason`).scrollIntoViewIfNeeded();
    await shot(page, `menu-booked-${viewport.width}x${viewport.height}`);
    await checkScreen(page, results, size, 'Menu: khách đoàn đã trả trước (giá khoá)', PANEL_FRAME);
  } finally {
    await context.close();
  }
}

const PANEL_FRAME = { frame: '#ui > .panel:not([hidden]) .panel-body', scrollers: ['#ui > .panel:not([hidden])', '#ui > .panel:not([hidden]) .panel-body'], text: '#ui > .panel:not([hidden])' };
const REPORT_FRAME = { frame: '.rpt-layer:not([hidden]) .rpt-dialog', scrollers: ['.rpt-layer:not([hidden])', '.rpt-layer:not([hidden]) .rpt-dialog', '.rpt-layer:not([hidden]) .rpt-body:not([hidden])'] };

async function openPanel(page, id) {
  await (await dockPanelButton(page, id)).click();
  // On the phone's rail a button behind Thêm is not drawn once its panel opens (#162).
  await page.locator(`.dock [data-panel="${id}"][aria-pressed="true"]`).waitFor({ state: 'attached' });
  await page.locator('#ui > .panel:not([hidden]) .panel-body > *').first().waitFor();
}

/**
 * The dock button of panel `id`. On a phone held upright (#162) the rail
 * shows Việc, Menu, Kho, Nhân viên and Thêm; the other buttons are in Thêm's
 * sheet, so Thêm is pressed first.
 */
async function dockPanelButton(page, id) {
  const button = page.locator(`.dock [data-panel="${id}"]`);
  if (await button.isVisible()) return button;
  const more = page.locator('.dock [data-action="dock-more"]');
  if (await more.isVisible()) {
    await more.click();
    await button.waitFor();
  }
  return button;
}

/** Starts recording layout shifts in the page; takeShifts() returns and clears them. */
function watchShifts(page) {
  return page.evaluate(() => {
    window.__shifts = [];
    const describe = (n) => (n instanceof Element ? `${n.tagName.toLowerCase()}${[...n.classList].slice(0, 2).map((c) => `.${c}`).join('')}` : String(n?.nodeName ?? 'removed'));
    // A node gone by the time the entry is read is named by where it was.
    const where = (s) => {
      const r = s.previousRect;
      return s.node ? describe(s.node) : `removed@${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.width)}×${Math.round(r.height)}`;
    };
    window.__keepShifts = (entries) => {
      for (const e of entries) window.__shifts.push({ value: e.value, input: e.hadRecentInput, sources: e.sources.map(where) });
    };
    window.__shiftObserver = new PerformanceObserver((list) => window.__keepShifts(list.getEntries()));
    window.__shiftObserver.observe({ type: 'layout-shift' });
  });
}

async function takeShifts(page) {
  await settle(page);
  await sleep(300);
  return page.evaluate(() => {
    window.__keepShifts(window.__shiftObserver.takeRecords());
    return window.__shifts.splice(0);
  });
}

/**
 * Boxes of the Kho foot, its direct rows and the stock list, rounded to
 * 0.1 px; null without a foot. The list's height grows with the cost text,
 * so only its top and left edge count, measured in the scrolled content
 * (clicks scroll the body to their target; that is not a layout change).
 */
function footBoxes(page) {
  return page.evaluate(() => {
    const body = document.querySelector('#ui > .panel:not([hidden]) .panel-body');
    const foot = body?.querySelector('.prep > .panel-foot');
    const list = body?.querySelector('.prep > .stack');
    if (!foot || !list) return null;
    // A short body does not stick the foot (panels.css @container), so it
    // scrolls with the list: read it, like the list, in content coordinates.
    const scroll = getComputedStyle(foot).position === 'sticky' ? 0 : body.scrollTop;
    const box = (el) => {
      const r = el.getBoundingClientRect();
      return [r.top + scroll, r.height, r.left, r.width].map((v) => Math.round(v * 10) / 10);
    };
    const r = list.getBoundingClientRect();
    const at = (v) => Math.round(v * 10) / 10;
    return { foot: box(foot), rows: [...foot.children].map(box), list: [at(r.top + body.scrollTop), at(r.left)] };
  });
}

/** Largest difference between two footBoxes() readings, px. */
function footMoved(a, b) {
  const flat = (x) => [...x.foot, ...x.rows.flat(), ...x.list];
  const fa = flat(a);
  const fb = flat(b);
  if (fa.length !== fb.length) return Infinity;
  return Math.max(...fa.map((v, i) => Math.abs(v - fb[i])));
}

/**
 * Kho: + then − on the first stepper, Auto-restock, then a pack count past
 * the money. Fails on CLS (shifts with no recent input), on any move or
 * resize of the foot or its rows and on a move of the stock list; shifts
 * that follow the click are notes.
 */
async function checkKhoShift(page, results, viewport) {
  const stepper = page.locator('#ui > .panel:not([hidden]) .item .stepper').first();
  const steps = [
    ['+ 1 gói', () => stepper.locator('.step-btn').last().click()],
    ['− 1 gói', () => stepper.locator('.step-btn').first().click()],
    ['Gợi ý nhập tự động', () => page.locator('#ui > .panel:not([hidden]) [data-action="suggest"]').click()],
    [
      'Số gói vượt tiền',
      async () => {
        // Typed key by key: fill() inserts text with no key events, so the
        // centred digits moving inside the field counted as a shift without input.
        await stepper.locator('.step-input').selectText();
        await stepper.locator('.step-input').pressSequentially('99');
        // Clicking away commits the value (change event), as a player would.
        // A click always counts as recent input for layout shift; a Tab key press did not here.
        await page.locator('#ui > .panel:not([hidden]) .kho-note').click();
      },
    ],
  ];
  // Toasts close on a timer and are removed, which shifts the stack outside
  // the panel with no input; hidden here so only the Kho panel is scored.
  const hideToasts = await page.addStyleTag({ content: '#ui > .toasts { display: none !important; }' });
  await settle(page);
  await watchShifts(page);
  const start = await footBoxes(page);
  let cls = 0;
  let afterInput = 0;
  let moved = 0;
  const notes = [];
  for (const [name, act] of steps) {
    await act();
    const shifts = await takeShifts(page);
    const own = shifts.filter((s) => !s.input).reduce((a, s) => a + s.value, 0);
    const input = shifts.filter((s) => s.input).reduce((a, s) => a + s.value, 0);
    cls += own;
    afterInput += input;
    const now = await footBoxes(page);
    const d = start && now ? footMoved(start, now) : Infinity;
    moved = Math.max(moved, d);
    const from = (list) => {
      const names = [...new Set(list.flatMap((s) => s.sources))].join(', ');
      return names ? ` (${names})` : '';
    };
    notes.push(
      `${name}: CLS ${own.toFixed(6)}${from(shifts.filter((s) => !s.input))}, sau thao tác ${input.toFixed(4)}${from(shifts.filter((s) => s.input))}; foot/danh sách lệch ${d.toFixed(1)} px`,
    );
  }
  await hideToasts.evaluate((el) => el.remove());
  // Recorded no more: the next panels get CI's widths again (linuxWidths).
  await page.evaluate(() => {
    window.__shiftObserver.disconnect();
    delete window.__shiftObserver;
  });
  const short = await page.locator('#ui > .panel:not([hidden]) .foot-hint.reason-danger').count();
  const fails = [];
  if (cls > 0) fails.push(`CLS ${cls.toFixed(6)} > 0`);
  if (!start) fails.push('.panel-foot or .stack not found');
  else if (moved > EPS) fails.push(`the foot, one of its rows or the stock list moved by ${moved.toFixed(1)} px`);
  if (short === 0) fails.push('the over-budget step did not show the short-of-money hint');
  results.push({
    viewport,
    screen: 'Kho: đổi số gói',
    pass: fails.length === 0,
    detail: `CLS ${cls.toFixed(6)}; foot cao ${start ? start.foot[1].toFixed(1) : '?'} px; foot/danh sách lệch tối đa ${moved.toFixed(1)} px; shift ngay sau thao tác ${afterInput.toFixed(4)}`,
    fails,
    notes,
  });
}

/** One viewport: new game on Easy, six panels, the shop opened at 4x, then the day-1 report (`report` save) and its reviews tab. */
async function runViewport(browser, viewport, overflow, shift, report) {
  const size = `${viewport.width}×${viewport.height}`;
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  await context.addInitScript(
    ({ now, settings }) => {
      Date.now = () => now;
      localStorage.setItem('cst3d:settings', JSON.stringify(settings));
    },
    { now: FIXED_NOW, settings: QUIET_SETTINGS },
  );
  const page = await context.newPage();
  try {
    await startDayOne(page);
    await checkHudPhases(page, overflow, viewport);

    for (const [id, label] of PANELS) {
      await openPanel(page, id);
      if (id === 'staff') {
        for (let i = 0; i < HIRES; i++) {
          await page.locator('#ui > .panel:not([hidden]) [data-action="hire"]').first().click();
          await sleep(300);
        }
      }
      if (id === 'inventory') await checkKhoShift(page, shift, size);
      await checkScreen(page, overflow, size, label, PANEL_FRAME);
      if (id === 'inventory') {
        // Buy the suggestion so the day sells and the report has every block.
        await page.locator('#ui > .panel:not([hidden]) [data-action="suggest"]').click();
        await page.locator('#ui > .panel:not([hidden]) [data-action="buy"]').click();
      }
    }
    await (await dockPanelButton(page, PANELS.at(-1)[0])).click();
    await page.locator('#ui > .panel').waitFor({ state: 'hidden' });

    await openShop(page);
    await setSpeed4(page);
    await checkHud(page, overflow, size, 'HUD: mở cửa', hudRows(viewport));
  } finally {
    await context.close();
  }
  // That day one tick before its end, played by the sim: after Tiếp tục the
  // browser ends it (dayEnded, autosave) and the Daily Report comes up with its numbers and the autosave line.
  // #164: the figures, not Thu chi: on a phone the money block is folded (no box) until its row is opened.
  const { context: rc, page: rp } = await resumeSave(browser, viewport, report, '.rpt-layer:not([hidden]) [data-block="figures"]');
  try {
    await rp.waitForFunction(() => !document.querySelector('.rpt-layer:not([hidden]) [data-block="busy"]') && document.querySelector('.rpt-layer:not([hidden]) .rpt-save[role]'));
    await checkScreen(rp, overflow, size, 'Daily Report', REPORT_FRAME);
    await rp.locator('.rpt-layer:not([hidden]) [data-tab="reviews"]').click();
    await rp.locator('#rpt-reviews:not([hidden])').waitFor();
    await checkScreen(rp, overflow, size, 'Đánh giá', REPORT_FRAME);
  } finally {
    await rc.close();
  }
}

/** Phone and desktop sizes of the second Pha chế tip. */
const HIRE_TIP_VIEWPORTS = [...[390, 360, 768].map((width) => ({ width, height: 844 })), { width: 1280, height: 720 }];

/** The report with the second Pha chế tip: nothing overflows and the whole text shows inside the card, in at most 4 lines. */
async function checkHireTip(browser, viewport, save, results) {
  const size = `${viewport.width}×${viewport.height}`;
  const { context, page } = await resumeSave(browser, viewport, save, '.rpt-layer:not([hidden]) .rpt-tip[data-kind="hire_barista"]');
  try {
    const tip = page.locator('.rpt-layer:not([hidden]) .rpt-tip[data-kind="hire_barista"] p');
    await tip.scrollIntoViewIfNeeded();
    await checkScreen(page, results, size, 'Daily Report: gợi ý Pha chế thứ hai', REPORT_FRAME);
    await shot(page, `report-hire-tip-${size}`);
    const m = await tip.evaluate((p, eps) => {
      const range = document.createRange();
      range.selectNodeContents(p);
      const text = range.getBoundingClientRect();
      const card = p.closest('[data-block="tomorrow"]').getBoundingClientRect();
      const fails = [];
      if (text.width <= 1 || text.height <= 1) fails.push('tip not shown');
      if (text.left < card.left - eps || text.right > card.right + eps || text.top < card.top - eps || text.bottom > card.bottom + eps) fails.push(`tip ${text.left.toFixed(1)}..${text.right.toFixed(1)} outside its card ${card.left.toFixed(1)}..${card.right.toFixed(1)}`);
      const lines = Math.round(text.height / parseFloat(getComputedStyle(p).lineHeight));
      if (lines > 4) fails.push(`tip takes ${lines} lines, at most 4`);
      if (p.scrollWidth > p.clientWidth + eps || p.scrollHeight > p.clientHeight + eps) fails.push('tip text is cut');
      return { fails, detail: `"${p.textContent}", ${lines} dòng` };
    }, EPS);
    results.push({ viewport: size, screen: 'Gợi ý Pha chế thứ hai đủ chữ', pass: m.fails.length === 0, detail: m.detail, fails: m.fails });
  } finally {
    await context.close();
  }
}

/** Viewports of the consent strip check (E-23 T-81). */
const CONSENT_VIEWPORTS = [{ width: 390, height: 844 }];

/**
 * E-23 T-81: the day-1 report's consent strip must not overlap the HUD
 * (clusters, dock) and must fit the report card with full-size buttons.
 * UX-508: the strip is the last block of the scrolling Tổng kết, so it is
 * scrolled into view first, as a player reaches it.
 */
async function checkConsentStrip(browser, viewport, save, results) {
  const size = `${viewport.width}×${viewport.height}`;
  const { context, page } = await resumeSave(browser, viewport, save, '.rpt-layer:not([hidden]) [data-consent]:not([hidden])');
  try {
    await page.locator('.rpt-layer:not([hidden]) [data-consent]').scrollIntoViewIfNeeded();
    await settle(page);
    await checkScreen(page, results, size, 'Daily Report: hỏi số liệu ẩn danh', REPORT_FRAME);
    const target = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--size-target')) || 44);
    const small = await page.evaluate(smallButtons, { root: '.rpt-layer:not([hidden]) [data-consent]', target, eps: EPS });
    const m = await page.evaluate(({ eps }) => {
      const fails = [];
      const strip = document.querySelector('.rpt-layer:not([hidden]) [data-consent]:not([hidden])');
      if (!strip) return { fails: ['consent strip not shown'], hud: 0 };
      const s = strip.getBoundingClientRect();
      if (s.width <= 1 || s.height <= 1) fails.push('consent strip has no box');
      for (const a of ['consent-yes', 'consent-no']) {
        const b = strip.querySelector(`[data-action="${a}"]`)?.getBoundingClientRect();
        if (!b || b.width <= 1 || b.height <= 1) fails.push(`${a} not shown`);
        else if (b.bottom > innerHeight + eps || b.top < -eps) fails.push(`${a} ${b.top.toFixed(1)}..${b.bottom.toFixed(1)} outside 0..${innerHeight}`);
      }
      const hud = [...document.querySelectorAll('.hud > .hud-cluster, .dock')].filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 1 && r.height > 1 && getComputedStyle(el).visibility !== 'hidden';
      });
      for (const el of hud) {
        const r = el.getBoundingClientRect();
        if (s.left < r.right - eps && r.left < s.right - eps && s.top < r.bottom - eps && r.top < s.bottom - eps) {
          fails.push(`strip ${s.top.toFixed(1)}..${s.bottom.toFixed(1)} overlaps ${el.dataset.cluster ?? el.className} ${r.top.toFixed(1)}..${r.bottom.toFixed(1)}`);
        }
      }
      return { fails, hud: hud.length, top: s.top, bottom: s.bottom };
    }, { eps: EPS });
    const fails = [...m.fails, ...small.out];
    results.push({
      viewport: size,
      screen: 'Dải hỏi số liệu ẩn danh vs HUD',
      pass: fails.length === 0,
      detail: `dải ${m.top?.toFixed(0) ?? '?'}..${m.bottom?.toFixed(0) ?? '?'} px, ${m.hud} khối HUD đo; ${small.count} nút, ${small.out.length} nút nhỏ`,
      fails,
    });
  } finally {
    await context.close();
  }
}

/** #164: phone sizes, and large desktops, where the first screen of the Daily Report must hold the result, tomorrow's fix and Sang ngày mới. */
const PHONE_REPORT_VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 360, height: 640 },
  ...LARGE_VIEWPORTS,
  MAXIMISED,
  { width: 1920, height: 1001 },
];

/**
 * #164 / #161 on the day-1 report: with the summary not scrolled, the
 * result card ([data-block="figures"]) and the "Ngày mai" card
 * ([data-block="tomorrow"]) lie whole inside the shown tab body, and Sang
 * ngày mới inside the viewport. At a larger "Cỡ chữ" on a short phone
 * only the card's new lines must (#213: what opens, the weather and event);
 * its tip and button may need a scroll; the card does not overflow; each folded row
 * opens in place without overflow; no toast lies over the tab body (#161).
 */
/** #166: widths where the report's footer gives the save line little room (641 px en at a large "Cỡ chữ" wrapped it). */
const SAVE_LINE_VIEWPORTS = [641, 680, 720, 768, 900, 1023].map((width) => ({ width, height: 800 }));

/**
 * #166: the Daily Report's save line ("Autosaved day 1 · 17:32, …") may
 * wrap, but never starts a line with its "·": some other character sits on
 * the dot's line before it.
 */
async function checkSaveLine(browser, viewport, save, results) {
  const size = `${viewport.width}×${viewport.height}`;
  const { context, page } = await resumeSave(browser, viewport, save, '.rpt-layer:not([hidden]) .rpt-save[role]');
  try {
    await settle(page);
    const m = await page.evaluate(() => {
      const line = document.querySelector('.rpt-layer:not([hidden]) .rpt-save[role]');
      // Every visible character in reading order, with its box.
      const chars = [];
      const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        for (let i = 0; i < node.textContent.length; i++) {
          const c = node.textContent[i];
          if (/\s/.test(c)) continue;
          const range = document.createRange();
          range.setStart(node, i);
          range.setEnd(node, i + 1);
          const r = range.getBoundingClientRect();
          if (r.width > 0) chars.push({ c, top: r.top, left: r.left });
        }
      }
      const tops = new Set(chars.map((x) => Math.round(x.top)));
      const fails = chars
        .filter((x, i) => x.c === '·' && !chars.slice(0, i).some((y) => Math.abs(y.top - x.top) < 2))
        .map((x) => `"·" starts a line (y ${x.top.toFixed(1)})`);
      return { fails, detail: `"${line.textContent.trim()}", ${tops.size} dòng` };
    });
    results.push({ viewport: size, screen: 'Báo cáo: dòng lưu không mở đầu bằng "·"', pass: m.fails.length === 0, detail: m.detail, fails: m.fails });
  } finally {
    await context.close();
  }
}

async function checkPhoneReport(browser, viewport, save, results) {
  const size = `${viewport.width}×${viewport.height}`;
  // Its rows are open: at a large "Cỡ chữ" tomorrow's card may need a scroll, as on every desktop.
  const wide = viewport.width > 1000;
  const { context, page } = await resumeSave(browser, viewport, save, '.rpt-layer:not([hidden]) [data-block="figures"]');
  try {
    await page.waitForFunction(() => !document.querySelector('.rpt-layer:not([hidden]) [data-block="busy"]') && document.querySelector('.rpt-layer:not([hidden]) .rpt-save[role]'));
    await settle(page);
    await shot(page, `report-first-${size}`);
    const m = await page.evaluate(({ eps, wholeCard, tomorrow, noScroll }) => {
      const fails = [];
      const body = [...document.querySelectorAll('.rpt-layer:not([hidden]) .rpt-body')].find((el) => !el.hidden);
      if (!body) return { fails: ['no shown .rpt-body'] };
      const b = body.getBoundingClientRect();
      const inBox = (r, box) => r.top >= box.top - eps && r.bottom <= box.bottom + eps && r.left >= box.left - eps && r.right <= box.right + eps;
      const view = { top: 0, left: 0, bottom: innerHeight, right: innerWidth };
      const out = {};
      for (const [name, sel, box] of [
        ['thẻ kết quả', '[data-block="figures"]', b],
        ...(wholeCard ? [['thẻ Ngày mai', '[data-block="tomorrow"]', b]] : []),
        ...(tomorrow ? [['dòng Mở khoá', '[data-block="tomorrow-unlocks"]', b], ['dòng thời tiết', '[data-block="tomorrow-plan"]', b]] : []),
        ['Sang ngày mới', '[data-action="next-day"]', view],
      ]) {
        const el = document.querySelector(`.rpt-layer:not([hidden]) ${sel}`);
        const r = el?.getBoundingClientRect();
        if (!r || r.width <= 1 || r.height <= 1) {
          fails.push(`${name} (${sel}) not shown`);
          continue;
        }
        out[name] = `${Math.round(r.top)}..${Math.round(r.bottom)}`;
        if (!inBox(r, box)) fails.push(`${name} ${r.top.toFixed(1)}..${r.bottom.toFixed(1)} not inside ${box === b ? '.rpt-body' : 'the viewport'} ${box.top.toFixed(1)}..${box.bottom.toFixed(1)} without scrolling`);
      }
      if (body.scrollTop > 0) fails.push(`.rpt-body scrolled to ${body.scrollTop}`);
      if (noScroll && body.scrollHeight > body.clientHeight) fails.push(`.rpt-body has ${body.scrollHeight - body.clientHeight} px below the fold`);
      for (const t of document.querySelectorAll('#ui > .toasts .toast')) {
        const r = t.getBoundingClientRect();
        if (r.width > 1 && r.left < b.right - eps && b.left < r.right - eps && r.top < b.bottom - eps && b.top < r.bottom - eps) fails.push(`toast "${t.textContent.trim().slice(0, 40)}" over .rpt-body`);
      }
      return { fails, out, body: `${body.clientHeight} / ${body.scrollHeight}` };
    }, { eps: EPS, wholeCard: TEXT_SIZE !== 'large' || (viewport.height > 740 && !wide), tomorrow: TEXT_SIZE !== 'large' || !wide, noScroll: wide && TEXT_SIZE === 'small' });
    results.push({
      viewport: size,
      screen: 'Báo cáo ngày: kết quả, Ngày mai, Sang ngày mới không cuộn',
      pass: m.fails.length === 0,
      detail: m.out ? `${Object.entries(m.out).map(([k, v]) => `${k} ${v}`).join('; ')}; thân ${m.body} px` : '—',
      fails: m.fails,
    });
    // A wide report has its rows open side by side.
    if (wide) {
      await checkScreen(page, results, size, 'Báo cáo ngày', REPORT_FRAME);
      return;
    }
    // Each folded row opens in place: the card still holds everything, every button stays a full target.
    const heads = await page.locator('.rpt-layer:not([hidden]) #rpt-summary [data-fold-head]').all();
    for (const head of heads) {
      await head.scrollIntoViewIfNeeded();
      await head.click();
    }
    await checkScreen(page, results, size, `Báo cáo ngày: ${heads.length} dòng gập mở hết`, REPORT_FRAME);
    const target = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--size-target')) || 44);
    const small = await page.evaluate(smallButtons, { root: '.rpt-layer:not([hidden])', target, eps: EPS });
    const open = await page.evaluate(() => [...document.querySelectorAll('.rpt-layer:not([hidden]) #rpt-summary [data-fold-head]')].filter((h) => h.getAttribute('aria-expanded') === 'true' && h.parentElement.querySelector('.rpt-fold-body').getBoundingClientRect().height > 1).length);
    const fails = [...small.out];
    if (heads.length < 3) fails.push(`${heads.length} folded rows, expected Thu chi, Nhiệm vụ and Bán chạy at least`);
    if (open !== heads.length) fails.push(`${heads.length - open} folded rows did not open`);
    results.push({ viewport: size, screen: 'Báo cáo ngày: dòng gập mở tại chỗ', pass: fails.length === 0, detail: `${open}/${heads.length} dòng mở; ${small.count} nút ≥ ${target} px`, fails });
  } finally {
    await context.close();
  }
}

/** Viewports of the dock-vs-modal check (UX-406): the phone grid dock (no transform) and the desktop one. */
const DOCK_MODAL_VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
];

/**
 * UX-406 / UX-407: on the day-1 report, Đồng ý leaves a status line naming
 * Cài đặt; then on day 2, with Cài đặt open from Tạm dừng, no dock element
 * (bar, buttons, badges, "Mới" dots) may sit above the open modal
 * (dockAboveModal) and Settings shows the Số liệu ẩn danh row.
 */
async function checkDockVsModal(browser, viewport, save, results) {
  const size = `${viewport.width}×${viewport.height}`;
  const { context, page } = await resumeSave(browser, viewport, save, '.rpt-layer:not([hidden]) [data-consent]:not([hidden])');
  try {
    const fails = [];
    await page.locator('.rpt-layer:not([hidden]) [data-action="consent-yes"]').click();
    const status = page.locator('.rpt-layer:not([hidden]) [data-consent-status]:not([hidden])');
    await status.waitFor();
    const statusText = ((await status.textContent()) ?? '').trim();
    if (!statusText.includes(L('screens.menu.settings'))) fails.push(`consent status "${statusText}" does not name ${L('screens.menu.settings')}`);
    await page.locator('.rpt-layer:not([hidden]) [data-action="next-day"]').click();
    await page.locator('.dock .dock-btn').first().waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.ui-screen[aria-modal="true"]:not([hidden])').waitFor();
    await page.locator('.ui-screen[aria-modal="true"]:not([hidden])').getByRole('button', { name: L('screens.menu.settings') }).click();
    await page.locator('.ui-screen.is-sheet:not([hidden])').waitFor();
    await settle(page);
    const m = await page.evaluate(dockAboveModal);
    fails.push(...m.fails);
    const row = await page.locator('.ui-screen.is-sheet:not([hidden]) input[data-setting="analyticsConsent"]').count();
    if (row !== 2) fails.push(`Settings shows ${row} Số liệu ẩn danh options, expected 2`);
    results.push({
      viewport: size,
      screen: 'Dock dưới Cài đặt đang mở (UX-406/407)',
      pass: fails.length === 0,
      detail: `modal ${m.modal ?? '-'}; ${m.checked} phần tử dock hiện ra được đo; dòng trạng thái "${statusText}"`,
      fails,
    });
  } finally {
    await context.close();
  }
}

/** #246: the phone the issue names (360 px), the narrowest landscape and desktop. */
const GUEST_VIEWPORTS = [{ width: 360, height: 640 }, { width: 568, height: 320 }, { width: 1280, height: 720 }];
/** The day-1 report also at a common phone and a wide desktop. */
const GUEST_REPORT_VIEWPORTS = [...GUEST_VIEWPORTS, { width: 390, height: 844 }, { width: 1440, height: 900 }];

/** What a guest remembers in the saves below: a visit on day 1, back today. */
const guestMemory = (over) => ({ visits: 1, good: 1, item: 'latte', last: 'good', lastDay: 1, nextDay: 2, ...over });

/** Day 2 with two named guests in line, the first a friend of the shop and `second` places before the other; `expanded` adds the side room and the sidewalk. */
function guestQueueSave(mods, expanded, second = 1) {
  const { state } = JSON.parse(prepDay2Save(mods).text);
  state.events = [];
  mods.sim.dispatch(state, { type: 'apply_restock' });
  mods.sim.dispatch(state, { type: 'start_day' });
  // Nobody serves, so the line stands still while it is measured.
  state.staff = [];
  if (expanded) Object.assign(state.upgrades, { expand_area: 2, outdoor_seating: 1 });
  const line = () => state.customers.filter((c) => c.state === 'queueing' && !c.vip && !c.regularId);
  const least = Math.max(4, second + 1);
  for (let i = 0; i < 780 && line().length < least; i++) mods.sim.step(state, 1);
  if (line().length < least) throw new Error(`day 2 never has ${least} customers in line`);
  for (const c of state.customers) {
    delete c.guestId;
    c.patience = c.maxPatience;
  }
  line()[0].guestId = 'nguyet';
  line()[second].guestId = 'suong';
  state.namedGuests = { nguyet: guestMemory({ visits: 3, good: 3 }), suong: guestMemory() };
  return saveText(mods.save, state, FIXED_NOW);
}

/** Day 2, one minute before Sương comes back; the drink sold out last time, the longest line in both languages. */
function guestLineSave(mods) {
  const { state } = JSON.parse(prepDay2Save(mods).text);
  state.namedGuests = { suong: guestMemory({ good: 0, last: 'sold_out', item: 'cappuccino' }) };
  state.events = [];
  mods.sim.dispatch(state, { type: 'apply_restock' });
  mods.sim.dispatch(state, { type: 'start_day' });
  for (let i = 0; i < 780; i++) {
    const before = structuredClone(state);
    state.events = [];
    mods.sim.step(state, 1);
    if (state.events.some((e) => e.type === 'named_guest_arrived')) return saveText(mods.save, { ...before, events: [] }, FIXED_NOW);
  }
  throw new Error('Sương does not come back on day 2');
}

/** In the page: the shown name tags, against each other, the screen edges, the taps and the order bubbles, faces and bars over the guests. */
function guestTagFaults(eps) {
  const fails = [];
  const tags = [...document.querySelectorAll('#ui > .guest-tag:not([hidden])')].map((el) => ({ el, name: el.textContent, r: el.getBoundingClientRect() }));
  const hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > eps && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > eps;
  if (tags.length === 2 && hit(tags[0].r, tags[1].r)) fails.push('the two tags overlap');
  for (const { el, name, r } of tags) {
    if (r.left < -eps || r.right > innerWidth + eps) fails.push(`${name} ${r.left.toFixed(1)}..${r.right.toFixed(1)} outside 0..${innerWidth}`);
    // The text itself: scrollWidth also counts the strokes that join the tag to its guest.
    const range = document.createRange();
    range.selectNodeContents(el);
    const text = range.getBoundingClientRect();
    if (text.left < r.left - eps || text.right > r.right + eps) fails.push(`${name} is cut`);
    if (document.elementsFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2).includes(el)) fails.push(`${name} takes taps`);
  }
  // The sprites over the customers, as the camera last drew them.
  const camera = window.__mediaCamera;
  const canvas = document.getElementById('scene').getBoundingClientRect();
  let sprites = 0;
  window.__mediaScene.traverseVisible((o) => {
    if (!o.isSprite || o.renderOrder < 10 || o.renderOrder > 13) return;
    const at = o.position.clone().setFromMatrixPosition(o.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
    const corner = (x, y) => {
      const v = at.clone();
      v.x += (x - o.center.x) * o.scale.x;
      v.y += (y - o.center.y) * o.scale.y;
      v.applyMatrix4(camera.projectionMatrix);
      return { x: ((v.x + 1) / 2) * canvas.width, y: ((1 - v.y) / 2) * canvas.height };
    };
    const a = corner(0, 1);
    const b = corner(1, 0);
    sprites++;
    for (const { name, r } of tags) if (hit(r, { left: a.x, top: a.y, right: b.x, bottom: b.y })) fails.push(`${name} covers a ${['bar', 'bar', 'bubble or face', 'star'][o.renderOrder - 10]} at ${a.x.toFixed(0)},${a.y.toFixed(0)}`);
  });
  if (sprites === 0) fails.push('no order bubble measured');
  return { fails, tags: tags.map((t) => `${t.name} ${Math.round(t.r.right)},${Math.round(t.r.bottom)}`), sprites };
}

/**
 * Runs in the page before its scripts: each frame is 1/60 s for the game, however
 * long it takes, and holdKey() holds a key for a number of frames. A key held
 * for 600 ms of the machine's clock turned the camera further on a busy one,
 * and moved the tags by up to 77 px from run to run.
 */
function steadyFrames() {
  const raf = window.requestAnimationFrame.bind(window);
  let now = 0;
  const tick = () => {
    now += 1000 / 60;
    raf(tick);
  };
  raf(tick);
  performance.now = () => now;
  window.requestAnimationFrame = (cb) => raf(() => cb(now));
  window.__holdKey = (code, frames) =>
    new Promise((done) => {
      const send = (type) => window.dispatchEvent(new KeyboardEvent(type, { code, key: code.slice(3).toLowerCase(), bubbles: true, cancelable: true }));
      const step = (left) => {
        if (left === frames) send('keydown');
        if (left > 0) return raf(() => step(left - 1));
        send('keyup');
        done();
      };
      raf(() => step(frames));
    });
}
const holdKey = (page, code, frames) => page.evaluate(([code, frames]) => window.__holdKey(code, frames), [code, frames]);

/** Waits until the camera, which eases to its place, has stood still for 12 frames; its context has observeThree. */
async function cameraStill(page) {
  await page.waitForFunction(() => {
    const now = [...window.__mediaCamera.matrixWorldInverse.elements, ...window.__mediaCamera.projectionMatrix.elements];
    const was = window.__cameraWas;
    window.__cameraWas = now;
    window.__cameraFrames = was && now.every((v, i) => Math.abs(v - was[i]) < 1e-4) ? window.__cameraFrames + 1 : 0;
    return window.__cameraFrames >= 12;
  });
  await page.evaluate(() => void (window.__cameraFrames = 0));
}

/** #246: the name tags of two guests side by side, as the camera zooms and turns. */
async function checkGuestTags(browser, viewport, name, save, results) {
  const size = `${viewport.width}×${viewport.height}`;
  const { context, page } = await resumeSave(browser, viewport, save, '#ui > .guest-tag:not([hidden])', `() => { (${observeThree})(); (${steadyFrames})(); }`);
  try {
    // Nunito comes in after the first frames (nunitoInShop); the game reads the tags again by itself.
    await page.waitForFunction(() => document.documentElement.matches('.has-nunito, .nunito-late'));
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    // Space would open Tạm dừng over the tags; nobody serves, so the line stands still by itself.
    const middle = { x: viewport.width / 2, y: viewport.height / 2 };
    const views = [
      ['mặc định', async () => {}, true],
      ['xoay', async () => holdKey(page, 'KeyQ', 36), true],
      ['zoom gần', async () => { await page.mouse.move(middle.x, middle.y); await page.mouse.wheel(0, -500); }, false],
      ['zoom xa', async () => page.mouse.wheel(0, 3000), true],
      // The other way round in small turns: a move off the bubbles once put one tag on the other (#246).
      ...[1, 2, 3, 4].map((n) => [`xoay E ${n}`, async () => holdKey(page, 'KeyE', 21), false]),
    ];
    for (const [view, move, both] of views) {
      await move();
      await cameraStill(page);
      await shot(page, `guests-${name}-${view}-${size}`);
      await linuxText(page);
      const m = await page.evaluate(guestTagFaults, EPS);
      const fails = [...m.fails];
      if (both && m.tags.length !== 2) fails.push(`${m.tags.length} tags shown, expected 2`);
      results.push({ viewport: size, screen: `Nhãn khách có tên: ${name}, ${view}`, pass: fails.length === 0, detail: `${m.tags.join('; ') || 'khách ngoài màn'}; ${m.sprites} hình trên đầu khách`, fails });
    }
  } finally {
    await context.close();
  }
}

/** #246: the line at the door stays on the screen, whole, off the HUD and the dock, and lets taps through. */
async function checkGuestLine(browser, viewport, save, results) {
  const size = `${viewport.width}×${viewport.height}`;
  const { context, page } = await resumeSave(browser, viewport, save, '#ui > .guest-line:not([hidden])');
  try {
    await shot(page, `guest-line-${size}`);
    await linuxText(page);
    const m = await page.evaluate((eps) => {
      const el = document.querySelector('#ui > .guest-line');
      const r = el.getBoundingClientRect();
      const fails = [];
      if (r.width <= 1) fails.push('the line has no box');
      if (r.left < -eps || r.right > innerWidth + eps || r.top < -eps || r.bottom > innerHeight + eps) fails.push(`line ${r.left.toFixed(1)}..${r.right.toFixed(1)} × ${r.top.toFixed(1)}..${r.bottom.toFixed(1)} outside the screen`);
      if (el.scrollWidth > el.clientWidth + 1) fails.push('the line is cut');
      if (document.elementsFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2).includes(el)) fails.push('the line takes taps');
      for (const o of document.querySelectorAll('.hud > .hud-cluster, .dock')) {
        const b = o.getBoundingClientRect();
        if (b.width > 1 && Math.min(r.right, b.right) - Math.max(r.left, b.left) > eps && Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > eps) fails.push(`the line lies under ${o.dataset.cluster ?? o.className}`);
      }
      return { fails, detail: `"${el.textContent}" ${Math.round(r.width)}×${Math.round(r.height)} px tại ${Math.round(r.left)},${Math.round(r.top)}` };
    }, EPS);
    results.push({ viewport: size, screen: 'Câu nhắc của khách có tên', pass: m.fails.length === 0, detail: m.detail, fails: m.fails });
  } finally {
    await context.close();
  }
}

/** The name tags of the three lines of guests and the line at the door, at one of GUEST_VIEWPORTS. */
async function runGuests(browser, viewport, mods, results, out) {
  const saves = [['quán đầu', guestQueueSave(mods, false)], ['quán mở rộng', guestQueueSave(mods, true)], ['cách xa', guestQueueSave(mods, false, 4)]];
  const size = `${viewport.width}×${viewport.height}`;
  try {
    for (const [name, save] of saves) await checkGuestTags(browser, viewport, name, save, results);
    await checkGuestLine(browser, viewport, guestLineSave(mods), results);
  } catch (err) {
    out.error(`${size}: ${err.stack ?? err}`);
    results.push({ viewport: size, screen: 'Khách có tên', pass: false, detail: 'dừng giữa chừng', fails: [String(err.message ?? err).split('\n')[0]] });
  }
}

/** #257: sizes of the check of a gift: the two of the issue, the smallest phone, the narrowest landscape, a desktop. */
const GIFT_VIEWPORTS = [{ width: 390, height: 844 }, { width: 844, height: 390 }, ...GUEST_VIEWPORTS];

/** Day 2, one minute before `guest` is served for the third time in good time and gives the shop an object (#257). */
function guestGiftSave(mods, guest) {
  const { state } = JSON.parse(prepDay2Save(mods).text);
  state.namedGuests = { [guest]: guestMemory({ visits: 2, good: 2 }) };
  state.events = [];
  mods.sim.dispatch(state, { type: 'apply_restock' });
  mods.sim.dispatch(state, { type: 'start_day' });
  for (let i = 0; i < 780; i++) {
    const before = structuredClone(state);
    state.events = [];
    mods.sim.step(state, 1);
    if (state.events.some((e) => e.type === 'named_guest_gift')) return saveText(mods.save, { ...before, events: [] }, FIXED_NOW);
  }
  throw new Error(`${guest} gives nothing on day 2`);
}

/** In the page: the gift's line or toast (`sel`) is whole, on the screen and off the HUD and the dock; `min` is the least height of its button. */
function giftFaults({ sel, min, eps }) {
  const el = document.querySelector(sel);
  if (!el) return { fails: [`no ${sel}`], detail: '-' };
  const r = el.getBoundingClientRect();
  const fails = [];
  if (r.width <= 1) fails.push(`${sel} has no box`);
  if (r.left < -eps || r.right > innerWidth + eps || r.top < -eps || r.bottom > innerHeight + eps) fails.push(`${sel} outside the screen`);
  for (const part of [el, ...el.querySelectorAll('.toast-title, .btn')]) if (part.scrollWidth > part.clientWidth + 1 || (part !== el && part.scrollHeight > part.clientHeight + 1)) fails.push(`"${part.textContent}" is cut`);
  for (const o of document.querySelectorAll('.hud > .hud-cluster, .dock')) {
    const b = o.getBoundingClientRect();
    if (b.width > 1 && Math.min(r.right, b.right) - Math.max(r.left, b.left) > eps && Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > eps) fails.push(`${sel} lies on ${o.dataset.cluster ?? o.className}`);
  }
  const btn = el.querySelector('.btn')?.getBoundingClientRect();
  if (btn && btn.height < min - eps) fails.push(`button ${btn.height.toFixed(1)} px tall`);
  return { fails, detail: `"${el.textContent}" ${Math.round(r.width)}×${Math.round(r.height)} px tại ${Math.round(r.left)},${Math.round(r.top)}` };
}

/** #257: the line of a gift, then its toast, never both; "Xem chuyện" opens the guest's row, where the object is put away. */
async function checkGuestGift(browser, viewport, guest, save, results) {
  const size = `${viewport.width}×${viewport.height}`;
  const line = '#ui > .guest-line:not([hidden])';
  const toast = '.toast:has([data-action="guest-story"])';
  const { context, page } = await resumeSave(browser, viewport, save, line);
  const add = (screen, m) => results.push({ viewport: size, screen: `${screen} (${guest})`, pass: m.fails.length === 0, detail: m.detail, fails: m.fails });
  try {
    await page.evaluate(({ line, toast }) => {
      window.__giftBoth = 0;
      const look = () => {
        if (document.querySelector(line) && document.querySelector(toast)) window.__giftBoth++;
        requestAnimationFrame(look);
      };
      look();
    }, { line, toast });
    await shot(page, `gift-line-${guest}-${size}`);
    await linuxText(page);
    add('Câu nói lúc tặng', await page.evaluate(giftFaults, { sel: line, min: 0, eps: EPS }));
    await page.locator(toast).waitFor({ timeout: 15_000 });
    // The pointer on a toast keeps it up; without this a slow machine (CI) sees it leave before the click.
    await page.locator(toast).dispatchEvent('pointerenter');
    // Its entry animation scales the card.
    await page.locator(toast).evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
    await shot(page, `gift-toast-${guest}-${size}`);
    await linuxText(page);
    const m = await page.evaluate(giftFaults, { sel: toast, min: 44, eps: EPS });
    if (await page.evaluate(() => window.__giftBoth)) m.fails.push('the line and the toast show at the same time');
    add('Thông báo có quà', m);
    await page.locator('[data-action="guest-story"]').click();
    const row = `#ui > .panel:not([hidden]) [data-friend="${guest}"]`;
    await page.locator(`${row}.is-open`).waitFor();
    // Playwright clicks only what nothing covers: the foot "Mở cửa" must not lie on the button.
    await page.locator(`${row} [data-action="object-away"]`).click();
    await page.locator(`${row}.is-away`).waitFor();
    await shot(page, `gift-story-${guest}-${size}`);
    await checkScreen(page, results, size, `Việc: Bạn của quán, đang cất (${guest})`, PANEL_FRAME);
  } finally {
    await context.close();
  }
}

/** The day-1 save with Sương gone after a long wait: the gentle line, longer than the promise. */
function guestWaitSave(report) {
  const file = JSON.parse(report.text);
  file.state.customers = file.state.customers.map(({ guestId, ...c }) => c);
  file.state.namedGuests = { suong: guestMemory({ good: 0, last: 'wait', nextDay: 5 }) };
  return { ...report, text: JSON.stringify(file) };
}

/** The day-1 save with an object given that day (#257), the longest line of the band. */
function guestGiftReportSave(report) {
  const file = JSON.parse(report.text);
  file.state.customers = file.state.customers.map(({ guestId, ...c }) => c);
  file.state.namedGuests = { thinh: guestMemory({ visits: 3, good: 3, gift: 1, nextDay: 3 }) };
  file.state.today.guestGift = 'thinh';
  return { ...report, text: JSON.stringify(file) };
}

/** #246: the band of the day-1 report shows whole in the first view; from 1280 px at Cỡ chữ Nhỏ the summary still fits without scrolling. */
async function checkGuestReport(browser, viewport, name, save, results) {
  const size = `${viewport.width}×${viewport.height}`;
  const { context, page } = await resumeSave(browser, viewport, save, '.rpt-layer:not([hidden]) [data-block="guests"]');
  try {
    await page.locator('.rpt-layer:not([hidden]) .rpt-save[role]').waitFor();
    await settle(page);
    await shot(page, `guest-report-${name}-${size}`);
    await checkScreen(page, results, size, `Báo cáo ngày 1: khách có tên, ${name}`, REPORT_FRAME);
    const m = await page.evaluate(() => {
      const body = document.querySelector('.rpt-layer:not([hidden]) .rpt-body.is-summary');
      const band = body.querySelector('[data-block="guests"]').getBoundingClientRect();
      const view = body.getBoundingClientRect();
      return { band: `${Math.round(band.top)}..${Math.round(band.bottom)}`, view: `${Math.round(view.top)}..${Math.round(view.bottom)}`, seen: body.scrollTop === 0 && band.top >= view.top - 0.5 && band.bottom <= view.bottom + 0.5, text: body.querySelector('[data-block="guests"]').textContent, over: body.scrollHeight - body.clientHeight, client: body.clientHeight };
    });
    results.push({ viewport: size, screen: `Báo cáo ngày 1: thấy dòng "${name}" không cuộn`, pass: m.seen, detail: `dải ${m.band}, khung ${m.view}`, fails: [`the band ${m.band} is not inside ${m.view} without scrolling`] });
    const mustFit = viewport.width >= 1280 && TEXT_SIZE === 'small';
    results.push({ viewport: size, screen: `Báo cáo ngày 1: vừa một màn, ${name}`, pass: !mustFit || m.over <= 0, detail: `"${m.text}"; thân ${m.client} px, thừa ${m.over} px${mustFit ? '' : ' (được cuộn)'}`, fails: [`the summary scrolls ${m.over} px`] });
  } finally {
    await context.close();
  }
}

/** Viewports of the P25 checks: the four widths, 1280 at 720 px high for the level-up report. */
const P25_VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1280, height: 720 },
  { width: 1440, height: 900 },
];
/**
 * Menu row height limits at 390 px: a sellable row, a row with a status label
 * (P25 compact Menu). Room for a name and a "Giá … · lãi …%" line that wrap
 * whole instead of being cut. Lines of text grow with "Cỡ chữ" (#137), so
 * the limits do too (72/96 px at Nhỏ, 94/125 px at Lớn).
 */
const MENU_ROW_MAX = { ok: Math.round(72 * TEXT_SCALE), short: Math.round(96 * TEXT_SCALE) };
const MENU_ROW_WIDTH = 390;

/**
 * Runs in the page: every shown button inside `root` smaller than `target`
 * on a side. A ::before with a size (the 44 px tap area of .badge-btn)
 * counts as part of the button.
 */
function smallButtons({ root, target, eps }) {
  const out = [];
  let count = 0;
  for (const b of document.querySelectorAll(`${root} button`)) {
    const r = b.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1 || getComputedStyle(b).visibility === 'hidden') continue;
    count++;
    const before = getComputedStyle(b, '::before');
    const extra = before.content !== 'none' && before.position === 'absolute';
    const w = Math.max(r.width, extra ? parseFloat(before.width) || 0 : 0);
    const h = Math.max(r.height, extra ? parseFloat(before.height) || 0 : 0);
    if (w < target - eps || h < target - eps) out.push(`button ${b.dataset.action ?? b.getAttribute('aria-label') ?? b.textContent.trim().slice(0, 24)} ${w.toFixed(1)}×${h.toFixed(1)} < ${target} px`);
  }
  return { out, count };
}

/**
 * Runs in the page: the name and meta line of each shown Menu row that is cut,
 * i.e. scrolls sideways (scrollWidth > clientWidth) or shows "…".
 */
function menuTextCut() {
  const out = [];
  let count = 0;
  // The switch rows and (#131) the Giá từng món rows.
  for (const li of document.querySelectorAll('#ui > .panel:not([hidden]) :is(li[data-item], li[data-price-item])')) {
    const id = li.dataset.item ?? `giá ${li.dataset.priceItem}`;
    for (const el of li.querySelectorAll('.item-text > .item-title, .item-text > .item-meta')) {
      if (el.getClientRects().length === 0) continue;
      count++;
      const text = (el.textContent ?? '').trim();
      const kind = el.classList.contains('item-title') ? 'name' : 'meta';
      if (el.scrollWidth > el.clientWidth) out.push(`${id} ${kind} "${text}" scrollWidth ${el.scrollWidth} > clientWidth ${el.clientWidth}`);
      if (text.includes('…')) out.push(`${id} ${kind} "${text}" shows "…"`);
      // #131: a Giá từng món meta line never starts a line with its " · " (the dot at a line's start).
      if (li.dataset.priceItem && kind === 'meta') {
        const left = el.getBoundingClientRect().left;
        for (const node of el.childNodes) {
          const at = node.nodeType === 3 ? node.textContent.indexOf('·') : -1;
          if (at < 0) continue;
          const range = document.createRange();
          range.setStart(node, at);
          range.setEnd(node, at + 1);
          const dot = range.getBoundingClientRect();
          if (dot.width > 0 && dot.left - left < 4) out.push(`${id} meta "${text}" starts a line with "·"`);
        }
      }
    }
  }
  return { out, count };
}

/**
 * Runs in the page: each shown element of `sel` whose text takes more than
 * one line (its text boxes sit on more than one top) or sticks out of it
 * (scrollWidth > clientWidth). UX-308/309: the Phong cách quán slot tabs and
 * the Main Menu button labels stay on one line.
 */
function wrappedText({ sel, eps }) {
  const out = [];
  let count = 0;
  for (const el of document.querySelectorAll(sel)) {
    if (!el.checkVisibility()) continue;
    count++;
    const range = document.createRange();
    range.selectNodeContents(el);
    const tops = new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top / (2 * eps))));
    const text = (el.textContent ?? '').trim();
    if (tops.size > 1) out.push(`"${text}" wraps onto ${tops.size} lines`);
    if (el.scrollWidth > el.clientWidth + eps) out.push(`"${text}" scrollWidth ${el.scrollWidth} > clientWidth ${el.clientWidth}`);
  }
  return { out, count };
}

/**
 * Runs `load` after the one before it has ended. Each playSaves starts a Vite
 * server that writes the same node_modules/.vite, so two jobs must not start
 * theirs together (LAYOUT_JOBS > 1).
 */
let viteTurn = Promise.resolve();
const inViteTurn = (load) => (viteTurn = viteTurn.then(() => load(), () => load()));

/** Morning save of day 3 (Nước cam opens, no Cam) and the report of the first level-up, from scripts/capture-p25.mjs. */
async function p25Saves() {
  const { playSaves } = await import('./capture-p25.mjs');
  const s = await inViteTurn(() => playSaves(ROOT));
  return { morning: s.saves.morning, levelUp: s.saves.levelUp, levelUpDay: s.levelUpDay };
}

/** A page at `viewport` with `save` in the autosave slot, resumed from the Main Menu until `ready`. */
/** `init`: a function of the page, run before the game's own scripts. */
async function resumeSave(browser, viewport, save, ready, init) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  await context.addInitScript(
    ({ now, settings, save, init }) => {
      Date.now = () => now;
      localStorage.setItem('cst3d:settings', JSON.stringify(settings));
      localStorage.setItem(save.key, save.text);
      for (const [key, value] of Object.entries(save.also ?? {})) localStorage.setItem(key, value);
      if (init) (0, eval)(init);
    },
    { now: FIXED_NOW, settings: QUIET_SETTINGS, save, init: init && `(${init})()` },
  );
  const page = await context.newPage();
  await page.goto(URL_BASE);
  await page.locator('#boot').waitFor({ state: 'detached' });
  await page.locator('#scene.is-ready').waitFor({ timeout: 60_000 });
  await page.locator(menuButton('continue')).click();
  await inShop(page);
  await page.locator(ready).first().waitFor();
  return { context, page };
}

/**
 * P25 compact Menu on the day-3 morning, after a click on the Nước cam
 * switch (no Cam in stock): no overflow, every button ≥ --size-target, no
 * name or meta line cut (menuTextCut), and at 390 px each row without a label
 * ≤ MENU_ROW_MAX.ok and each row with one ≤ MENU_ROW_MAX.short.
 */
async function checkMenuCompact(browser, viewport, save, results) {
  const size = `${viewport.width}×${viewport.height}`;
  const { context, page } = await resumeSave(browser, viewport, save, '.hud [data-action="open"]');
  try {
    await openPanel(page, 'menu');
    const sw = page.locator('#ui > .panel:not([hidden]) li[data-item="orange_juice"] .toggle');
    await sw.scrollIntoViewIfNeeded();
    await sw.click();
    await page.locator('#ui > .panel:not([hidden]) li[data-item="orange_juice"] [data-lock="stock"]:not([hidden])').waitFor();
    await checkScreen(page, results, size, 'Menu gọn (Nước cam thiếu Cam)', PANEL_FRAME);
    const rows = await page.evaluate(() =>
      [...document.querySelectorAll('#ui > .panel:not([hidden]) li[data-item]')].map((li) => {
        const miss = li.querySelector('[data-lock="stock"]');
        const labelled = [...li.querySelectorAll('.item-status > *')].some((b) => !b.hidden);
        return { id: li.dataset.item, h: li.getBoundingClientRect().height, short: !!miss && !miss.hidden, labelled };
      }),
    );
    const target = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--size-target')) || 44);
    const small = await page.evaluate(smallButtons, { root: '#ui > .panel:not([hidden])', target, eps: EPS });
    const ok = rows.filter((r) => !r.labelled);
    const labelled = rows.filter((r) => r.labelled);
    const max = (list) => Math.max(0, ...list.map((r) => r.h));
    const fails = [...small.out];
    if (viewport.width === MENU_ROW_WIDTH) {
      for (const r of ok) if (r.h > MENU_ROW_MAX.ok + EPS) fails.push(`${r.id} row ${r.h.toFixed(1)} px > ${MENU_ROW_MAX.ok} px`);
      for (const r of labelled) if (r.h > MENU_ROW_MAX.short + EPS) fails.push(`${r.id} (with a label) row ${r.h.toFixed(1)} px > ${MENU_ROW_MAX.short} px`);
    }
    if (!rows.some((r) => r.short)) fails.push('no row shows a "Thiếu …" label');
    const limit = viewport.width === MENU_ROW_WIDTH ? ` (ngưỡng ${MENU_ROW_MAX.ok}/${MENU_ROW_MAX.short} px)` : '';
    results.push({
      viewport: size,
      screen: 'Menu gọn: cao dòng, nút',
      pass: fails.length === 0,
      detail: `${rows.length} dòng; không nhãn cao tối đa ${max(ok).toFixed(1)} px, có nhãn ${max(labelled).toFixed(1)} px${limit}; ${small.count} nút ≥ ${target} px`,
      fails,
    });
    const cut = await page.evaluate(menuTextCut);
    results.push({
      viewport: size,
      screen: 'Menu gọn: tên, giá không bị cắt',
      pass: cut.out.length === 0,
      detail: `${cut.count} dòng chữ, ${cut.out.length} bị cắt`,
      fails: cut.out,
    });
  } finally {
    await context.close();
  }
}

/** The level-up save with two named guests that day (#246), the longest line of the band among them. */
function levelUpGuestsSave(save, day) {
  const file = JSON.parse(save.text);
  file.state.namedGuests = { suong: guestMemory({ visits: 3, good: 3, lastDay: day, nextDay: day + 2 }), thinh: guestMemory({ item: 'espresso', good: 0, last: 'sold_out', lastDay: day, nextDay: day + 4 }) };
  return { ...save, text: JSON.stringify(file) };
}

/**
 * P25 level-up report (card, unlock chips, confetti): no overflow, every
 * button ≥ --size-target, and at 1280×720 the summary tab fits without
 * scrolling. On a phone the result card and Sang ngày mới stay in the first
 * view (#213: this evening also has the fullest "Ngày mai" card).
 */
async function checkLevelUpReport(browser, viewport, save, day, results, variant = '') {
  const size = `${viewport.width}×${viewport.height}`;
  const { context, page } = await resumeSave(browser, viewport, save, '.rpt-layer:not([hidden]) [data-block="level-up"]');
  try {
    await checkScreen(page, results, size, `Báo cáo ngày ${day} có thẻ lên cấp${variant}`, REPORT_FRAME);
    const target = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--size-target')) || 44);
    const small = await page.evaluate(smallButtons, { root: '.rpt-layer:not([hidden])', target, eps: EPS });
    const fold = await page.evaluate(() => {
      const over = (el) => (el ? Math.max(0, el.scrollHeight - el.clientHeight) : 0);
      return over(document.querySelector('#rpt-summary')) + over(document.querySelector('.rpt-layer:not([hidden])')) + over(document.querySelector('.rpt-layer:not([hidden]) .rpt-dialog'));
    });
    const card = await page.evaluate(() => {
      const el = document.querySelector('.rpt-layer:not([hidden]) [data-block="level-up"]');
      return { h: Math.round(el.getBoundingClientRect().height), chips: el.querySelectorAll('.rpt-unlock').length };
    });
    const fails = [...small.out];
    if (viewport.width <= 640) {
      fails.push(...(await page.evaluate(({ eps }) => {
        const box = (sel) => document.querySelector(`.rpt-layer:not([hidden]) ${sel}`)?.getBoundingClientRect();
        const body = box('#rpt-summary');
        const figs = box('[data-block="figures"]');
        const next = box('[data-action="next-day"]');
        const out = [];
        if (!body || !figs || figs.height <= 1 || figs.top < body.top - eps || figs.bottom > body.bottom + eps) out.push(`result card ${figs?.top.toFixed(1)}..${figs?.bottom.toFixed(1)} not inside #rpt-summary ${body?.top.toFixed(1)}..${body?.bottom.toFixed(1)} without scrolling`);
        if (!next || next.height <= 1 || next.bottom > innerHeight + eps) out.push(`Sang ngày mới bottom ${next?.bottom.toFixed(1)} below the viewport ${innerHeight}`);
        return out;
      }, { eps: EPS })));
    }
    // At a larger "Cỡ chữ" (#137) the report may scroll at 1280×720; it must still not overflow (checkScreen above).
    const mustFit = viewport.width === 1280 && viewport.height === 720 && TEXT_SIZE === 'small';
    if (mustFit && fold > 0) fails.push(`the summary scrolls ${fold} px at 1280×720`);
    results.push({
      viewport: size,
      screen: `Thẻ lên cấp: vừa màn, nút${variant}`,
      pass: fails.length === 0,
      detail: `thẻ cao ${card.h} px, ${card.chips} chip; ${fold > 0 ? `cuộn thêm ${fold} px` : 'vừa một màn'}${mustFit ? ' (phải vừa)' : ''}; ${small.count} nút ≥ ${target} px`,
      fails,
    });
  } finally {
    await context.close();
  }
}

/**
 * #163 sizes: at 390×844 the whole sheet fits (maxScreens 1, no scroll), at
 * 360×640 it scrolls by at most one screen (maxScreens 2).
 */
const PREP_VIEWPORTS = [
  { width: 390, height: 844, maxScreens: 1 },
  { width: 360, height: 640, maxScreens: 2 },
];

/** A new Normal game on the morning of day 1, no staff hired, written by this tree's sim and save code. */
function prepSave(mods) {
  const state = mods.stateMod.createNewGame(NEW_GAME.shopName, 'normal', FIXED_NOW >>> 0);
  return saveText(mods.save, state, FIXED_NOW);
}

/**
 * Runs in the page (checkPrepSheet), UX-613: the head of Việc keeps one line
 * with a late-game title ("Chuẩn bị ngày 67", put in for the measure and then
 * put back), and the daily gift's Nhận, when shown, is inside the viewport
 * without a scroll.
 */
function prepHeadFails({ sel, late, eps }) {
  const out = [];
  const h2 = document.querySelector(`${sel} .panel-head h2`);
  if (!h2) return ['panel title not found'];
  const was = h2.textContent;
  h2.textContent = late;
  const lh = parseFloat(getComputedStyle(h2).lineHeight) || parseFloat(getComputedStyle(h2).fontSize) * 1.2;
  const height = h2.getBoundingClientRect().height;
  h2.textContent = was;
  if (height > lh * 1.5) out.push(`panel title "${late}" ${height.toFixed(1)} px high, more than one ${lh.toFixed(1)} px line`);
  const gift = document.querySelector(`${sel} [data-action="claim-gift-now"]`);
  if (gift?.checkVisibility()) {
    const r = gift.getBoundingClientRect();
    if (r.bottom > innerHeight + eps) out.push(`Nhận quà bottom ${r.bottom.toFixed(1)} > viewport ${innerHeight}`);
  }
  return out;
}

/**
 * #163: Việc as "Chuẩn bị ngày 1". The .panel-body scrolls by at most
 * viewport.maxScreens - 1 screens (none at 390×844), the head names the day,
 * the steps, the Nhập gợi ý button and the Mở cửa foot show, nothing
 * overflows and every button is at least --size-target.
 */
async function checkPrepSheet(browser, viewport, save, results) {
  const size = `${viewport.width}×${viewport.height}`;
  const panel = '#ui > .panel:not([hidden])';
  const { context, page } = await resumeSave(browser, viewport, save, 'nav.dock');
  try {
    await openPanel(page, 'tasks');
    await page.locator(`${panel} .prep-steps [data-action="apply-restock"]`).waitFor();
    await settle(page);
    const m = await page.evaluate((sel) => {
      const body = document.querySelector(`${sel} .panel-body`);
      const shown = (s) => [...document.querySelectorAll(s)].some((e) => e.checkVisibility());
      return {
        client: body.clientHeight,
        scroll: body.scrollHeight,
        title: document.querySelector(`${sel} .panel-head h2`)?.textContent ?? '',
        missing: [`${sel} .prep-steps`, `${sel} [data-action="apply-restock"]`, `${sel} .mission-tiles`, `${sel} [data-fold="gift"]`, `${sel} .panel-foot [data-action="open"]`].filter((s) => !shown(s)),
      };
    }, panel);
    const target = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--size-target')) || 44);
    const small = await page.evaluate(smallButtons, { root: panel, target, eps: EPS });
    const fails = [...small.out, ...m.missing.map((s) => `${s} not shown`)];
    const limit = m.client * viewport.maxScreens;
    if (m.scroll > limit + EPS) fails.push(`.panel-body scrollHeight ${m.scroll} > ${viewport.maxScreens === 1 ? 'clientHeight' : `${viewport.maxScreens} × clientHeight`} ${limit}`);
    const title = L('panels.tasks.prepTitle', { day: 1 });
    if (m.title !== title) fails.push(`panel title "${m.title}", expected "${title}"`);
    fails.push(...(await page.evaluate(prepHeadFails, { sel: panel, late: L('panels.tasks.prepTitle', { day: 67 }), eps: EPS })));
    const screens = (m.scroll / Math.max(1, m.client)).toFixed(2);
    results.push({ viewport: size, screen: 'Việc: Chuẩn bị ngày 1', pass: fails.length === 0, detail: `thân ${m.client} / ${m.scroll} px (${screens} màn, ≤ ${viewport.maxScreens}); ${small.count} nút ≥ ${target} px`, fails });
    await checkScreen(page, results, size, 'Việc: Chuẩn bị ngày 1 (tràn)', PANEL_FRAME);
    await shot(page, `prep-day1-${viewport.width}`);
    await checkPrepNotice(page, results, size, panel);
    // The step's other text, "Xong · đã nhập đủ…": every other part measures the sheet before the restock.
    await page.locator(`${panel} .prep-steps [data-task="restock"][data-done="true"]`).waitFor();
    await checkScreen(page, results, size, 'Việc: Chuẩn bị ngày 1, đã nhập đủ', PANEL_FRAME);
  } finally {
    await context.close();
  }
}

/**
 * #178: Nhập gợi ý shows the "Đã nhập …" toast. With the sheet scrolled to
 * its end, no control of the sheet (above its foot) may sit under the toast,
 * and a tap at the centre of the last one must reach it, not the toast.
 */
async function checkPrepNotice(page, results, size, panel) {
  await page.locator(`${panel} [data-action="apply-restock"]`).click();
  await page.locator('#ui > .toasts > .toast').first().waitFor();
  await settle(page);
  const m = await page.evaluate(({ sel, eps }) => {
    const body = document.querySelector(`${sel} .panel-body`);
    body.scrollTop = body.scrollHeight;
    const toast = document.querySelector('#ui > .toasts > .toast').getBoundingClientRect();
    const view = body.getBoundingClientRect();
    const foot = body.querySelector('.panel-foot')?.getBoundingClientRect();
    const bottom = foot ? foot.top : view.bottom;
    const controls = [...body.querySelectorAll('button, [role="button"], a[href], input, select')].filter((e) => !e.closest('.panel-foot') && e.checkVisibility());
    const out = [];
    let last = null;
    for (const e of controls) {
      const r = e.getBoundingClientRect();
      if (r.bottom <= view.top + eps || r.top >= bottom - eps) continue;
      if (!last || r.bottom > last.r.bottom) last = { e, r };
      const over = r.right > toast.left + eps && r.left < toast.right - eps && r.bottom > toast.top + eps && r.top < toast.bottom - eps;
      if (over) out.push(`"${(e.textContent ?? '').trim().slice(0, 30)}" ${r.top.toFixed(0)}..${r.bottom.toFixed(0)} under the toast ${toast.top.toFixed(0)}..${toast.bottom.toFixed(0)}`);
    }
    if (last) {
      const hit = document.elementFromPoint(last.r.left + last.r.width / 2, last.r.top + last.r.height / 2);
      if (!hit || !last.e.contains(hit)) out.push(`a tap on "${(last.e.textContent ?? '').trim().slice(0, 30)}" hits ${hit?.className || hit?.tagName}`);
    }
    return { out, n: controls.length, toastTop: toast.top, end: body.scrollTop };
  }, { sel: panel, eps: EPS });
  results.push({ viewport: size, screen: 'Việc: Chuẩn bị ngày 1, thông báo nhập hàng', pass: m.out.length === 0, detail: `cuộn tới cuối (${m.end} px); ${m.n} control, toast từ ${m.toastTop.toFixed(0)} px`, fails: m.out });
}

/** #196: side-panel widths of the prepare sheet (the panel is min(380px, 42vw)), from the first px above the phone layout to the last below desktop. */
const PREP_WORD_WIDTHS = [641, 680, 720, 768, 820, 880, 1023];

/** The morning of day 2 after a played day 1: the steps, the missions and the Week 1 goal with money in its sum (#196). */
function prepDay2Save(mods) {
  const state = playFirstDay(mods, { ...NEW_GAME, seed: FIXED_NOW >>> 0, hires: HIRES });
  mods.sim.step(state, 1);
  if (state.phase !== 'report') throw new Error('day 1 does not end on the next tick');
  mods.sim.dispatch(state, { type: 'next_day' });
  if (state.phase !== 'preparation' || state.day !== 2) throw new Error(`expected the morning of day 2, got ${state.phase} day ${state.day}`);
  state.events = [];
  return saveText(mods.save, state, FIXED_NOW);
}

/** #257: a morning with an object of each named guest, bác Thịnh's put away, and chị Hoa's vase put away on her page. */
function prepFriendsSave(mods) {
  const { state } = JSON.parse(prepDay2Save(mods).text);
  const friend = guestMemory({ visits: 9, good: 9, gift: 2, broughtFriend: true, nextDay: 9 });
  state.namedGuests = Object.fromEntries(['suong', 'thinh', 'khue', 'luan', 'nguyet', 'triet'].map((id) => [id, { ...friend, ...(id === 'thinh' ? { away: true } : {}) }]));
  state.regulars = { chi_hoa: { visits: 220, firstDay: 1, lastDay: 1, keptMilestones: 0, away: true } };
  return saveText(mods.save, state, FIXED_NOW);
}

/**
 * The morning of day 2 with a campaign started and a barista hired after it, so
 * Kho shows its longest line; 'bought' stocks the shop up to the suggestion,
 * 'short' leaves money for a cut list only, so Kho and Việc say how much is missing.
 */
function prepCampaignSave(mods, stage) {
  const { state } = JSON.parse(prepDay2Save(mods).text);
  state.events = [];
  state.money = 50_000_000;
  const [candidate] = state.candidates;
  if (!mods.sim.dispatch(state, { type: 'start_campaign', campaignId: 'influencer' })) throw new Error('the campaign did not start');
  // Only the part of the list a campaign adds is cut. Day 1 was as busy as the crew can serve, so 'short' halves its sales and hires nobody.
  if (stage === 'short') for (const id of Object.keys(state.history.at(-1).sold)) state.history.at(-1).sold[id] = Math.ceil(state.history.at(-1).sold[id] / 2);
  if (stage !== 'short' && !mods.sim.dispatch(state, { type: 'hire_staff', candidateId: candidate.id, role: 'barista' })) throw new Error('the hire was refused');
  if (stage === 'bought') mods.sim.dispatch(state, { type: 'apply_restock' });
  if (stage === 'short') {
    state.money = mods.sim.autoRestockSuggestion(state).totalCost - 1000;
    const { skipped, short } = mods.sim.restockPlan(state);
    if (skipped.length > 0 || short !== 1000) throw new Error(`expected a cut list 1000đ short, got ${short}đ and ${skipped.length} lines left out`);
  }
  state.events = [];
  return saveText(mods.save, state, FIXED_NOW);
}

/** The morning of day 3 after day 2 played without its new item (#214): Nước cam opens. */
function prepDay3Save(mods) {
  const { state } = JSON.parse(prepDay2Save(mods).text);
  state.events = [];
  mods.sim.dispatch(state, { type: 'apply_restock' });
  mods.sim.dispatch(state, { type: 'start_day' });
  for (let i = 0; i < 3000 && state.phase !== 'report'; i++) mods.sim.step(state, 1);
  mods.sim.dispatch(state, { type: 'next_day' });
  if (state.phase !== 'preparation' || state.day !== 3) throw new Error(`expected the morning of day 3, got ${state.phase} day ${state.day}`);
  state.events = [];
  return saveText(mods.save, state, FIXED_NOW);
}

/** Kho the morning a campaign and a hire make the suggestion longer: its longest line and foot hint show whole on every screen; with money short, Việc too. */
async function checkKhoCampaign(browser, name, stage, save, results) {
  const panel = '#ui > .panel:not([hidden])';
  const { context, page } = await resumeSave(browser, { width: 390, height: 844 }, save, 'nav.dock');
  try {
    await openPanel(page, 'inventory');
    await page.locator(`${panel} [data-action="suggest"]`).click();
    for (const [width, height] of [[320, 568], [360, 640], [390, 844], [568, 320], [768, 1024], [1280, 720]]) {
      await page.setViewportSize({ width, height });
      await settle(page);
      await checkScreen(page, results, `${width}×${height}`, `Kho: chiến dịch, ${name}`, PANEL_FRAME);
      if (width === 390) await shot(page, `kho-campaign-${stage}-${width}`);
    }
    if (stage !== 'short') return;
    await page.setViewportSize({ width: 390, height: 844 });
    await openPanel(page, 'tasks');
    await page.locator(`${panel} [data-task="restock"] .step-short`).waitFor();
    for (const [width, height] of [[320, 568], [360, 640], [390, 844], [568, 320], [768, 1024], [1280, 720]]) {
      await page.setViewportSize({ width, height });
      await settle(page);
      await checkScreen(page, results, `${width}×${height}`, `Việc: chiến dịch, ${name}`, PANEL_FRAME);
      if (width === 390) await shot(page, `tasks-campaign-${stage}-${width}`);
    }
  } finally {
    await context.close();
  }
}

/** Screens of the "Bán thử" check (#214): the phones, the narrowest side panel and desktop. */
const OFFER_VIEWPORTS = [{ width: 360, height: 640 }, { width: 390, height: 844 }, { width: 641, height: 1024 }, { width: 1280, height: 720 }];

/**
 * #214: step 1 of the morning a new item opens, before and after a tap on
 * "Bán thử": the button and the step texts show whole (no line clamped
 * away; no word cut, by checkScreen), nothing overflows and the buttons keep
 * --size-target. The tap leaves Sửa in step 1 and Nhập gợi ý in the marked
 * step 2.
 */
async function checkNewItemOffer(browser, viewport, day, save, results) {
  const size = `${viewport.width}×${viewport.height}`;
  const panel = '#ui > .panel:not([hidden])';
  const { context, page } = await resumeSave(browser, viewport, save, 'nav.dock');
  try {
    await openPanel(page, 'tasks');
    const tryBtn = page.locator(`${panel} [data-action="try-item"]`);
    await tryBtn.waitFor();
    for (const tapped of [false, true]) {
      if (tapped) {
        await tryBtn.click();
        await page.locator(`${panel} [data-task="restock"].is-now [data-action="apply-restock"]`).waitFor();
        await page.locator(`${panel} [data-task="menu"].is-done [data-goto="menu"]`).waitFor();
      }
      await settle(page);
      const screen = `Việc: ngày ${day}, ${tapped ? 'sau khi bấm Bán thử' : 'mời Bán thử'}`;
      const clamped = await page.evaluate((sel) => {
        const e = document.querySelector(`${sel} [data-task="menu"] .item-meta`);
        return e.scrollHeight > e.clientHeight + 1 ? [`"${e.textContent}" cut: ${e.scrollHeight} px of text in ${e.clientHeight} px`] : [];
      }, panel);
      const target = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--size-target')) || 44);
      const small = await page.evaluate(smallButtons, { root: panel, target, eps: EPS });
      const fails = [...clamped, ...small.out];
      results.push({ viewport: size, screen, pass: fails.length === 0, detail: `${small.count} nút ≥ ${target} px`, fails });
      await checkScreen(page, results, size, `${screen} (tràn)`, PANEL_FRAME);
      await shot(page, `new-item-day${day}-${tapped ? 'after' : 'offer'}-${viewport.width}`);
    }
  } finally {
    await context.close();
  }
}

/**
 * #258: with every row open (at 390×844 unless told otherwise), the foot of
 * Việc stays on top of the sheet from its top to its end: a tap on the edges and the centre of
 * "Mở cửa" reaches the button, and no row shows over the rest of the foot.
 */
async function checkFootOnTop(page, name, results, viewport = { width: 390, height: 844 }) {
  await page.setViewportSize(viewport);
  await settle(page);
  const m = await page.evaluate(() => {
    const body = document.querySelector('#ui > .panel:not([hidden]) .panel-body');
    const foot = body.querySelector('.panel-foot');
    const button = foot.querySelector('[data-action="open"]');
    // A cross, not a grid: the rounded corners of the button belong to the foot.
    const at = (r) => [[0.03, 0.5], [0.25, 0.5], [0.5, 0.1], [0.5, 0.5], [0.5, 0.9], [0.75, 0.5], [0.97, 0.5]].map(([x, y]) => [r.left + r.width * x, r.top + r.height * y]);
    const out = new Set();
    let stops = 0;
    const end = body.scrollHeight - body.clientHeight;
    for (let top = 0; ; top = Math.min(end, top + 24)) {
      body.scrollTop = top;
      stops++;
      for (const e of [foot, button]) {
        for (const [x, y] of at(e.getBoundingClientRect())) {
          const hit = document.elementFromPoint(x, y);
          if (!hit || !e.contains(hit)) out.add(`cuộn ${top} px: ${hit?.className || hit?.tagName} nhận chạm trên ${e === button ? 'nút Mở cửa' : 'chân bảng'}`);
        }
      }
      if (top >= end) break;
    }
    return { out: [...out].slice(0, 5), stops, open: body.querySelectorAll('.regular-row.is-open').length };
  });
  results.push({ viewport: `${viewport.width}×${viewport.height}`, screen: `Việc: ${name}, chân bảng luôn trên cùng`, pass: m.out.length === 0, detail: `${m.stops} vị trí cuộn, ${m.open} trang khách quen đang mở`, fails: m.out });
}

/**
 * #196: no word of Việc as "Chuẩn bị ngày N" is cut in the middle at
 * 768×1024 and across PREP_WORD_WIDTHS, first with the rows folded, then
 * with every row and the first mission open.
 */
async function checkPrepWords(browser, name, save, results) {
  const panel = '#ui > .panel:not([hidden])';
  const { context, page } = await resumeSave(browser, { width: 768, height: 1024 }, save, 'nav.dock');
  try {
    await openPanel(page, 'tasks');
    await page.locator(`${panel} .prep-steps`).waitFor();
    for (const open of [false, true]) {
      if (open) {
        // Always the first one still closed: a list from .all() skips rows, as each click takes one out of it.
        const closed = page.locator(`${panel} .fold-head[aria-expanded="false"]:visible`);
        for (let i = 0; i < 20 && (await closed.count()) > 0; i++) await closed.first().click();
        if (await closed.count()) throw new Error('a folded row stayed closed');
        await page.locator(`${panel} .mission-tile`).first().click();
        // A regular's page: its milestone cells ("245 lần") show only while it is open.
        const book = page.locator(`${panel} [data-book] [aria-expanded="false"]:visible`).first();
        if (await book.count()) {
          await book.click();
          await page.locator(`${panel} .book-cells`).first().waitFor();
        }
        // #257: the story and the button of an object that is put away.
        const friend = page.locator(`${panel} .friend-row.is-away .regular-head`).first();
        if (await friend.count()) {
          await friend.click();
          await page.locator(`${panel} .friend-story:visible`).waitFor();
        }
      }
      for (const width of open ? [320, 340, 360, 390, ...PREP_WORD_WIDTHS, 1280] : PREP_WORD_WIDTHS) {
        await page.setViewportSize({ width, height: 1024 });
        await settle(page);
        await checkScreen(page, results, `${width}×1024`, `Việc: ${name}${open ? ', mở hết dòng gập' : ''}`, PANEL_FRAME);
        if (width === 768) await shot(page, `prep-words-${save.shot}-${open ? 'open' : 'folded'}-${width}`);
      }
      if (open) await checkFootOnTop(page, name, results);
    }
  } finally {
    await context.close();
  }
}

/** Saves of scripts/capture-p27.mjs: GIFT_DAY morning (staff to train), 09:00 of that day (special order), top shop level (Tem prices). */
async function p27Saves() {
  const { playSaves } = await import('./capture-p27.mjs');
  const s = await inViteTurn(() => playSaves(ROOT));
  return { morning: s.saves.morning, tasks: s.saves.tasks, shop: s.saves.shop };
}

/**
 * P27 panels: Việc with the gift card, the special order and the
 * achievements list opened; Nhân viên with the Đào tạo confirm open; Nâng cấp
 * with the Tem-priced furniture in view. Each must not overflow and every
 * button must be at least --size-target.
 */
async function checkP27Panels(browser, viewport, saves, results) {
  const size = `${viewport.width}×${viewport.height}`;
  const panel = '#ui > .panel:not([hidden])';
  const buttons = async (page, screen, extra) => {
    const target = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--size-target')) || 44);
    const small = await page.evaluate(smallButtons, { root: panel, target, eps: EPS });
    const fails = [...small.out, ...extra.fails];
    results.push({ viewport: size, screen, pass: fails.length === 0, detail: `${extra.detail}; ${small.count} nút ≥ ${target} px`, fails });
  };
  const needs = async (page, sels) => {
    const missing = await page.evaluate((list) => list.filter((s) => ![...document.querySelectorAll(s)].some((e) => e.checkVisibility())), sels);
    return missing.map((s) => `${s} not shown`);
  };
  {
    const { context, page } = await resumeSave(browser, viewport, saves.tasks, 'nav.dock');
    try {
      await setSpeed4(page);
      await openPanel(page, 'tasks');
      // The cups run low a few game minutes after 09:00: step 2 then has its longest text and its button.
      await page.locator(`${panel} [data-task="restock"] [data-action="apply-restock"]`).waitFor();
      // #163: the gift card and the special order sit in folded rows; open them, then the achievements.
      await page.locator(`${panel} [data-fold="gift"]`).click();
      await page.locator(`${panel} [data-fold="order"]`).click();
      await page.locator(`${panel} [data-action="achievements"]`).click();
      await page.locator(`${panel} [data-achievement]`).first().waitFor();
      await checkScreen(page, results, size, 'Việc P27: quà, đơn đặc biệt, thành tựu', PANEL_FRAME);
      const fails = await needs(page, [`${panel} .gift`, `${panel} [data-special-order]`, `${panel} [data-achievement]`]);
      await buttons(page, 'Việc P27: nút', { fails, detail: 'thẻ quà, đơn đặc biệt, thành tựu sổ ra' });
    } finally {
      await context.close();
    }
  }
  {
    const { context, page } = await resumeSave(browser, viewport, saves.morning, '.hud [data-action="open"]');
    try {
      await openPanel(page, 'staff');
      await page.locator(`${panel} [data-action="train"]`).first().click();
      await page.locator(`${panel} .item[data-staff] .confirm`).first().waitFor();
      await checkScreen(page, results, size, 'Nhân viên P27: đặc điểm, cấp, xác nhận Đào tạo', PANEL_FRAME);
      const fails = await needs(page, [`${panel} [data-trait]`, `${panel} .item[data-staff] [role="progressbar"]`, `${panel} .item[data-staff] .confirm`]);
      await buttons(page, 'Nhân viên P27: nút', { fails, detail: 'chip đặc điểm, thanh KN, xác nhận Đào tạo mở' });
    } finally {
      await context.close();
    }
  }
  {
    const { context, page } = await resumeSave(browser, viewport, saves.shop, '.hud [data-action="open"]');
    try {
      await openPanel(page, 'upgrades');
      await page.evaluate((sel) => document.querySelector(sel)?.scrollIntoView({ block: 'center' }), `${panel} li[data-upgrade="record_player"]`);
      await checkScreen(page, results, size, 'Nâng cấp P27: giá Tem', PANEL_FRAME);
      // "Tem" in vi, "Stamp(s)" in en: the word of panels.styles.temOnly.
      const temWord = L('panels.styles.temOnly', { tickets: 7 }).replace('7', '').trim().replace(/s$/, '');
      const tem = await page.evaluate(({ sel, word }) => [...document.querySelectorAll(sel)].filter((e) => new RegExp(`\\d+ ${word}`).test(e.textContent ?? '')).length, { sel: `${panel} li[data-upgrade] .item-meta`, word: temWord });
      await buttons(page, 'Nâng cấp P27: nút', { fails: tem >= 2 ? [] : [`${tem} rows priced in Tem, want ≥ 2`], detail: `${tem} dòng giá có Tem` });
    } finally {
      await context.close();
    }
  }
}

/**
 * Autosave of a new Easy game on the morning of day 1 with money and Tem for
 * the cheaper styles (wall_mint, awning_mint), written by this tree's sim;
 * the challenge-gated styles stay locked.
 */
function stylesSave(mods) {
  const state = mods.stateMod.createNewGame('Quán Thử', 'easy', FIXED_NOW >>> 0);
  state.money = 20_000_000;
  mods.retention.ensureRetention(state).tickets = 12;
  return saveText(mods.save, state, FIXED_NOW);
}

/** A new Easy game in week 25 (E-26 T-94): the first season (Mùa xuân) on sale, money and Tem enough to buy Tường hoa đào. */
function seasonSave(mods) {
  const state = mods.stateMod.createNewGame('Quán Thử', 'easy', FIXED_NOW >>> 0);
  state.money = 20_000_000;
  mods.retention.ensureRetention(state).tickets = 75;
  state.week.index = 25;
  return saveText(mods.save, state, FIXED_NOW);
}

/**
 * T-94 Mùa này: the season block shows its title, "Còn N tuần để mua" and the
 * season's rows; then a season style previewed with its Mua confirm open (at
 * ≤ 480 px through the bar, then the list opened again). Must not overflow,
 * no dialog, every button at least --size-target.
 */
async function checkSeasonBlock(browser, viewport, save, results) {
  const size = `${viewport.width}×${viewport.height}`;
  const panel = '#ui > .panel:not([hidden])';
  const { context, page } = await resumeSave(browser, viewport, save, '.hud [data-action="open"]');
  try {
    await openPanel(page, 'styles');
    await page.locator(`${panel} [data-block="season"]:not([hidden])`).waitFor();
    await checkScreen(page, results, size, 'Phong cách quán: Mùa này', PANEL_FRAME);
    const fails = [];
    const left = await page.locator(`${panel} [data-summary="season-weeks"]`).textContent();
    if (!LM('panels.styles.seasonLeft', left, { n: [0, 60] })) fails.push(`weeks left "${left}"`);
    const rows = await page.locator(`${panel} [data-block="season"] li[data-style]:not([hidden])`).count();
    if (rows < 3) fails.push(`${rows} season rows shown`);
    const id = 'wall_peach';
    await page.locator(`${panel} li[data-style="${id}"] [data-action="preview"]`).click();
    if (viewport.width <= PREVIEW_BAR_MAX) {
      await page.locator(`${panel} .style-bar:not([hidden])`).waitFor();
      await page.locator(`${panel} .style-bar [data-action="reopen"]`).click();
      await page.locator(`${panel} .style-list:not([hidden])`).waitFor();
    }
    await page.locator(`${panel} li[data-style="${id}"] [data-action="buy"]`).click();
    await page.locator(`${panel} li[data-style="${id}"] .confirm`).waitFor();
    await checkScreen(page, results, size, 'Phong cách quán: Mùa này, xác nhận Mua', PANEL_FRAME);
    const target = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--size-target')) || 44);
    const small = await page.evaluate(smallButtons, { root: panel, target, eps: EPS });
    const dialogs = await page.evaluate(() => [...document.querySelectorAll('dialog[open], [role="dialog"]:not([hidden]), [aria-modal="true"]')].filter((e) => e.checkVisibility()).length);
    fails.push(...small.out, ...(dialogs ? [`${dialogs} dialog(s) open`] : []));
    results.push({ viewport: size, screen: 'Phong cách quán: Mùa này, nút', pass: fails.length === 0, detail: `${rows} kiểu mùa, "${left}"; ${small.count} nút ≥ ${target} px`, fails });
  } finally {
    await context.close();
  }
}

/** A new Easy game in week 49 (E-33 T-125): Mùa xuân of cycle 1, its colour variants on sale, Tem enough for Tường hoa đào (bản 2). */
function variantSave(mods) {
  const state = mods.stateMod.createNewGame('Quán Thử', 'easy', FIXED_NOW >>> 0);
  state.money = 20_000_000;
  mods.retention.ensureRetention(state).tickets = 200;
  state.week.index = 49;
  return saveText(mods.save, state, FIXED_NOW);
}

/**
 * T-125 Mùa này from week 48: the season's colour variants follow its styles,
 * each priced "N Tem"; then a variant with its Mua confirm open (at ≤ 480 px
 * through the bar, then the list opened again). Must not overflow, no dialog,
 * every button at least --size-target.
 */
async function checkSeasonVariants(browser, viewport, save, results) {
  const size = `${viewport.width}×${viewport.height}`;
  const panel = '#ui > .panel:not([hidden])';
  const { context, page } = await resumeSave(browser, viewport, save, '.hud [data-action="open"]');
  try {
    await openPanel(page, 'styles');
    await page.locator(`${panel} [data-block="season"]:not([hidden])`).waitFor();
    const fails = [];
    const metas = await page.locator(`${panel} [data-block="season"] li[data-style$="_c1"]:not([hidden]) .item-meta`).allTextContents();
    if (metas.length < 3) fails.push(`${metas.length} variant rows shown`);
    const variantPrice = (t) => [...Array(1001).keys()].some((n) => t === L('panels.styles.price', { price: L('panels.styles.temOnly', { tickets: n }) }));
    fails.push(...metas.filter((t) => !variantPrice(t)).map((t) => `variant price "${t}"`));
    const id = 'wall_peach_c1';
    await page.locator(`${panel} li[data-style="${id}"]`).scrollIntoViewIfNeeded();
    await checkScreen(page, results, size, 'Phong cách quán: Mùa này, bản màu', PANEL_FRAME);
    await page.locator(`${panel} li[data-style="${id}"] [data-action="preview"]`).click();
    if (viewport.width <= PREVIEW_BAR_MAX) {
      await page.locator(`${panel} .style-bar:not([hidden])`).waitFor();
      await page.locator(`${panel} .style-bar [data-action="reopen"]`).click();
      await page.locator(`${panel} .style-list:not([hidden])`).waitFor();
    }
    await page.locator(`${panel} li[data-style="${id}"] [data-action="buy"]`).click();
    await page.locator(`${panel} li[data-style="${id}"] .confirm`).waitFor();
    await checkScreen(page, results, size, 'Phong cách quán: Mùa này, bản màu, xác nhận Mua', PANEL_FRAME);
    const target = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--size-target')) || 44);
    const small = await page.evaluate(smallButtons, { root: panel, target, eps: EPS });
    const dialogs = await page.evaluate(() => [...document.querySelectorAll('dialog[open], [role="dialog"]:not([hidden]), [aria-modal="true"]')].filter((e) => e.checkVisibility()).length);
    fails.push(...small.out, ...(dialogs ? [`${dialogs} dialog(s) open`] : []));
    results.push({ viewport: size, screen: 'Phong cách quán: Mùa này, bản màu, nút', pass: fails.length === 0, detail: `${metas.length} bản màu (${metas.join(', ')}); ${small.count} nút ≥ ${target} px`, fails });
  } finally {
    await context.close();
  }
}

/**
 * T-51 Phong cách quán: on Tường the locked Ốp gỗ ấm previewed (its
 * challenge line), then Tường bạc hà previewed with the in-place Mua confirm
 * open; then Mái hiên with the locked Mái hiên vàng nắng previewed. Each must
 * not overflow, must show those parts, and every button and slot tab must be
 * at least --size-target. No dialog may open.
 *
 * E-20 UX-201: at ≤ 480 px each preview collapses the panel into a bar over
 * the dock; the first one (Ốp gỗ ấm) is checked (checkPreviewBar), then every
 * preview opens the list again from the bar.
 */
/** #114: room each slot label keeps inside its tab's content box, CSS px; below it another machine's 1 px rounding runs it past the tab. */
const SLOT_LABEL_SLACK = 2;
/** #173: below this .style-list width the slot tabs go two by two (panels.css @container style-list). */
const SLOT_TWO_ROWS_BELOW = 280;

/**
 * #114: Phong cách quán open on a 768×1024 page, resized through
 * SWEEP_WIDTHS (1024 px high): at each width the four slot tabs share one
 * row (two at LAYOUT_TEXT_SIZE=medium or large, #137, and in a list
 * narrower than SLOT_TWO_ROWS_BELOW, #173), inside the panel body, each tab
 * is at least --size-target wide (#173), and each label's text is at least
 * SLOT_LABEL_SLACK narrower than its tab's content box.
 */
async function checkSlotTabSweep(browser, save, results) {
  const panel = '#ui > .panel:not([hidden])';
  const { context, page } = await resumeSave(browser, { width: 768, height: 1024 }, save, '.hud [data-action="open"]');
  const fails = [];
  const bad = [];
  let least = Infinity;
  try {
    await openPanel(page, 'styles');
    for (const width of SWEEP_WIDTHS) {
      await page.setViewportSize({ width, height: 1024 });
      await settle(page);
      const m = await page.evaluate(
        ({ panel, slack, eps, oneRow, twoRowsBelow }) => {
          const out = [];
          let least = Infinity;
          const body = document.querySelector(`${panel} .panel-body`).getBoundingClientRect();
          const list = document.querySelector(`${panel} .style-list`).getBoundingClientRect().width;
          const target = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--size-target')) || 44;
          const rows = oneRow && list >= twoRowsBelow ? 1 : 2;
          const spans = [...document.querySelectorAll(`${panel} [data-seg="style-slot"] .seg-opt span`)];
          const tops = new Set(spans.map((s) => Math.round(s.getBoundingClientRect().top)));
          if (tops.size !== rows) out.push(`slot tabs in ${tops.size} rows, not ${rows} (list ${list.toFixed(1)} px)`);
          for (const s of spans) {
            const cs = getComputedStyle(s);
            const content = s.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
            const range = document.createRange();
            range.selectNodeContents(s);
            const text = range.getBoundingClientRect().width;
            least = Math.min(least, content - text);
            if (text > content - slack) out.push(`"${s.textContent}" ${text.toFixed(2)} px in ${content.toFixed(2)} px (room ${(content - text).toFixed(2)} < ${slack})`);
            const r = s.getBoundingClientRect();
            if (r.width < target - eps || r.height < target - eps) out.push(`tab ${s.textContent} ${r.width.toFixed(1)}×${r.height.toFixed(1)} < ${target} px`);
            if (r.left < body.left - eps || r.right > body.right + eps) out.push(`"${s.textContent}" tab ${r.left.toFixed(1)}..${r.right.toFixed(1)} outside the panel body ${body.left.toFixed(1)}..${body.right.toFixed(1)}`);
          }
          return { out, least };
        },
        // "Cỡ chữ" Vừa and Lớn put the four tabs two by two (panels.css, #137).
        { panel, slack: SLOT_LABEL_SLACK, eps: EPS, oneRow: TEXT_SIZE === 'small', twoRowsBelow: SLOT_TWO_ROWS_BELOW },
      );
      least = Math.min(least, m.least);
      if (m.out.length) bad.push(width);
      for (const f of m.out) fails.push(`${width}×1024: ${f}`);
    }
  } finally {
    await context.close();
  }
  results.push({ viewport: `${SWEEP_WIDTHS[0]}–${SWEEP_WIDTHS.at(-1)} px`, screen: 'Phong cách quán: tab ô quét bề ngang', pass: fails.length === 0, detail: `${SWEEP_WIDTHS.length} khổ; nhãn còn dư ít nhất ${least.toFixed(2)} px (≥ ${SLOT_LABEL_SLACK})${bad.length ? `; đỏ ở ${bad.join(', ')} px` : ''}`, fails });
}

async function checkStylesPanel(browser, viewport, save, results) {
  const size = `${viewport.width}×${viewport.height}`;
  const panel = '#ui > .panel:not([hidden])';
  const targets = async (page, screen, extra) => {
    const target = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--size-target')) || 44);
    const small = await page.evaluate(smallButtons, { root: panel, target, eps: EPS });
    const tabs = await page.evaluate(
      ({ root, target, eps }) =>
        [...document.querySelectorAll(`${root} [data-seg="style-slot"] .seg-opt span`)].flatMap((el) => {
          const r = el.getBoundingClientRect();
          return r.width < target - eps || r.height < target - eps ? [`tab ${el.textContent} ${r.width.toFixed(1)}×${r.height.toFixed(1)} < ${target} px`] : [];
        }),
      { root: panel, target, eps: EPS },
    );
    const wrapped = await page.evaluate(wrappedText, { sel: `${panel} .seg-opt span`, eps: EPS });
    const dialogs = await page.evaluate(() => [...document.querySelectorAll('dialog[open], [role="dialog"]:not([hidden]), [aria-modal="true"]')].filter((e) => e.checkVisibility()).length);
    // The tick of the chosen tab, whole inside its round corner.
    const tick = await page.evaluate(
      ({ root, eps }) => {
        const tab = document.querySelector(`${root} [data-seg="style-slot"] input:checked + span`);
        const css = getComputedStyle(tab, '::before');
        const own = getComputedStyle(tab);
        const [top, right] = [parseFloat(css.top), parseFloat(css.right)];
        const radius = Math.min(parseFloat(own.borderTopRightRadius), tab.clientHeight / 2, tab.clientWidth / 2);
        const [dx, dy] = [radius - right, radius - top];
        const out = dx > 0 && dy > 0 ? Math.hypot(dx, dy) - radius : -Math.min(top, right);
        return out > eps ? [`the tick of the chosen tab is ${out.toFixed(1)} px outside its round corner`] : [];
      },
      { root: panel, eps: EPS },
    );
    const fails = [...small.out, ...tabs, ...tick, ...wrapped.out, ...extra.fails, ...(dialogs ? [`${dialogs} dialog(s) open`] : [])];
    results.push({ viewport: size, screen, pass: fails.length === 0, detail: `${extra.detail}; ${small.count} nút + 4 tab ≥ ${target} px; ${wrapped.count} nhãn .seg một dòng`, fails });
  };
  const needs = async (page, sels) => {
    const missing = await page.evaluate((list) => list.filter((s) => ![...document.querySelectorAll(s)].some((e) => e.checkVisibility())), sels);
    return missing.map((s) => `${s} not shown`);
  };
  const narrow = viewport.width <= PREVIEW_BAR_MAX;
  let barChecked = false;
  const preview = async (page, id) => {
    await page.locator(`${panel} li[data-style="${id}"] [data-action="preview"]`).click();
    if (narrow) {
      await page.locator(`${panel} .style-bar:not([hidden])`).waitFor();
      if (!barChecked) await checkPreviewBar(page, results, size);
      barChecked = true;
      await page.locator(`${panel} .style-bar [data-action="reopen"]`).click();
      await page.locator(`${panel} .style-list:not([hidden])`).waitFor();
    }
    await page.locator(`${panel} li[data-style="${id}"] [data-action="preview"][aria-pressed="true"]`).waitFor();
  };
  const { context, page } = await resumeSave(browser, viewport, save, '.hud [data-action="open"]');
  try {
    await openPanel(page, 'styles');
    await preview(page, 'wall_wood');
    await checkScreen(page, results, size, 'Phong cách quán: Tường, kiểu khoá xem thử', PANEL_FRAME);
    const locked = await needs(page, [`${panel} li[data-style="wall_wood"] .reason`, `${panel} li[data-style="wall_wood"] [data-action="buy"][aria-disabled="true"]`]);
    const lockText = await page.locator(`${panel} li[data-style="wall_wood"] .reason`).textContent();
    if (!LM('panels.styles.lockedText', lockText, { n: [0, 30], week: [0, 60] })) locked.push(`locked reason "${lockText}" does not name the challenge`);
    await targets(page, 'Phong cách quán: Tường khoá, nút', { fails: locked, detail: 'lý do mở khoá hiện' });

    await preview(page, 'wall_mint');
    await page.locator(`${panel} li[data-style="wall_mint"] [data-action="buy"]`).click();
    await page.locator(`${panel} li[data-style="wall_mint"] .confirm`).waitFor();
    await checkScreen(page, results, size, 'Phong cách quán: xác nhận Mua tại chỗ', PANEL_FRAME);
    const confirm = await needs(page, [`${panel} li[data-style="wall_mint"] .confirm [data-action="confirm"]`, `${panel} li[data-style="wall_mint"] .confirm [data-action="cancel"]`]);
    await targets(page, 'Phong cách quán: xác nhận Mua, nút', { fails: confirm, detail: 'xác nhận Mua mở trong dòng' });
    await page.locator(`${panel} li[data-style="wall_mint"] .confirm [data-action="cancel"]`).click();

    await page.locator(`${panel} [data-seg="style-slot"] .seg-opt`).nth(3).click();
    await page.locator(`${panel} ul[data-slot="awning"]:not([hidden])`).waitFor();
    await preview(page, 'awning_gold');
    await checkScreen(page, results, size, 'Phong cách quán: Mái hiên, kiểu khoá xem thử', PANEL_FRAME);
    const awning = await needs(page, [`${panel} li[data-style="awning_gold"] .reason`]);
    await targets(page, 'Phong cách quán: Mái hiên, nút', { fails: awning, detail: 'tab Mái hiên, lý do mở khoá hiện' });
  } finally {
    await context.close();
  }
}

/** Widest viewport where a style preview collapses into the bar (PREVIEW_BAR_MEDIA in src/ui/panels/styles.ts). */
const PREVIEW_BAR_MAX = 480;

/**
 * E-20 UX-201, a style previewed at ≤ 480 px: the panel is only the preview
 * bar (name, price, "Bỏ xem thử", "Mua"), with no head and no list, sits above
 * the dock and takes at most PREVIEW_BAR_SHARE of the viewport height, so the
 * shop stays in sight. It must not overflow, its buttons must be at least
 * --size-target and no dialog may open.
 */
const PREVIEW_BAR_SHARE = 0.3;
async function checkPreviewBar(page, results, size) {
  const panel = '#ui > .panel:not([hidden])';
  await checkScreen(page, results, size, 'Phong cách quán: thanh xem thử', PANEL_FRAME);
  const target = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--size-target')) || 44);
  const small = await page.evaluate(smallButtons, { root: panel, target, eps: EPS });
  const m = await page.evaluate(
    ({ panel, share, eps, labels }) => {
      const fails = [];
      const el = document.querySelector(panel);
      const bar = el?.querySelector('.style-bar');
      const dock = document.querySelector('.dock');
      if (!el || !bar || !bar.checkVisibility()) return { fails: ['.style-bar not shown'], height: 0 };
      const box = el.getBoundingClientRect();
      const text = (sel) => (bar.querySelector(sel)?.textContent ?? '').trim();
      if (!text('.item-title')) fails.push('no style name in the bar');
      // A sum from 10 triệu shows compact ("60,0 tr", UX-513).
      if (!new RegExp(labels.money).test(text('.item-meta'))) fails.push(`price "${text('.item-meta')}" has no money unit`);
      if (text('[data-action="unpreview"]') !== labels.unpreview) fails.push(`unpreview button reads "${text('[data-action="unpreview"]')}"`);
      if (text('[data-action="buy"]') !== labels.buy) fails.push(`buy button reads "${text('[data-action="buy"]')}"`);
      for (const sel of ['.panel-head', '.style-list']) if (el.querySelector(sel)?.checkVisibility()) fails.push(`${sel} still shown`);
      if (dock && box.bottom > dock.getBoundingClientRect().top + eps) fails.push(`panel bottom ${box.bottom.toFixed(1)} below the dock top ${dock.getBoundingClientRect().top.toFixed(1)}`);
      if (box.height > share * innerHeight + eps) fails.push(`panel ${box.height.toFixed(1)} px tall > ${Math.round(share * 100)}% of ${innerHeight}`);
      const dialogs = [...document.querySelectorAll('dialog[open], [role="dialog"]:not([hidden]), [aria-modal="true"]')].filter((e) => e.checkVisibility()).length;
      if (dialogs) fails.push(`${dialogs} dialog(s) open`);
      if (/\p{Extended_Pictographic}/u.test(bar.textContent ?? '')) fails.push('emoji in the bar');
      return { fails, height: box.height };
    },
    // vi: "60.000đ", "60,0 tr", "1,2 tỷ"; en: "60,000 ₫", "60.0M ₫".
    { panel, share: PREVIEW_BAR_SHARE, eps: EPS, labels: { unpreview: L('panels.styles.unpreview'), buy: L('panels.styles.buy'), money: LOCALE === 'vi' ? 'đ| tr\\b| tỷ\\b' : '₫' } },
  );
  const fails = [...m.fails, ...small.out];
  results.push({ viewport: size, screen: 'Phong cách quán: thanh xem thử, nút', pass: fails.length === 0, detail: `thanh cao ${m.height.toFixed(0)} px trên dock; ${small.count} nút ≥ ${target} px`, fails });
}

/** Week whose morning the challenge check opens: the first with a side challenge (CHALLENGE_FIRST_WEEK). */
const CHALLENGE_WEEK = 5;
/** Narrowest the challenge bar may be, CSS px (E-20 UX-202: it was 0 px at ≤ 480 px). */
const CHALLENGE_BAR_MIN = 40;

/**
 * Autosave of a new Easy game on the morning of week CHALLENGE_WEEK's first
 * day, the week's plan, goal and side challenge drawn by this tree's sim.
 */
function challengeSave(mods) {
  const state = mods.stateMod.createNewGame('Quán Thử', 'easy', FIXED_NOW >>> 0);
  const startedDay = (CHALLENGE_WEEK - 1) * 7 + 1;
  state.day = startedDay;
  state.today = mods.stateMod.createDayStats(startedDay, state.rating);
  state.week = {
    length: 7,
    index: CHALLENGE_WEEK,
    startedDay,
    plan: mods.week.rollWeekPlan(state.seed, CHALLENGE_WEEK),
    goal: mods.weekData.weekGoal('easy', CHALLENGE_WEEK),
  };
  const challenge = mods.challenges.rollWeekChallenge(state.seed, CHALLENGE_WEEK);
  if (!challenge) throw new Error(`week ${CHALLENGE_WEEK} drew no challenge`);
  state.week.challenge = challenge;
  return saveText(mods.save, state, FIXED_NOW);
}

/**
 * E-20 UX-202, Việc on a week with a side challenge: the block must not
 * overflow, its bar must be at least CHALLENGE_BAR_MIN wide (it collapsed to
 * 0 px at ≤ 480 px) and it must name the style it opens.
 */
async function checkChallengeBar(browser, viewport, save, results) {
  const size = `${viewport.width}×${viewport.height}`;
  const panel = '#ui > .panel:not([hidden])';
  const { context, page } = await resumeSave(browser, viewport, save, '.hud [data-action="open"]');
  try {
    await openPanel(page, 'tasks');
    // #163: the challenge sits in the folded week row.
    await page.locator(`${panel} [data-fold="week"]`).click();
    const block = page.locator(`${panel} [data-block="challenge"]`);
    await block.waitFor();
    await block.scrollIntoViewIfNeeded();
    await checkScreen(page, results, size, 'Việc: thử thách tuần', PANEL_FRAME);
    const m = await page.evaluate((panel) => {
      const el = document.querySelector(`${panel} [data-block="challenge"]`);
      const bar = el?.querySelector('[data-challenge="bar"] [role="progressbar"]');
      return { width: bar ? bar.getBoundingClientRect().width : 0, style: el?.querySelector('[data-challenge="style"]')?.textContent ?? '' };
    }, panel);
    const fails = [];
    if (m.width < CHALLENGE_BAR_MIN) fails.push(`challenge bar ${m.width.toFixed(1)} px < ${CHALLENGE_BAR_MIN} px`);
    if (!new RegExp(`^${catalogueRegex(i18n.formatMessage, LOCALE, 'screens.challenge.styleOpens', { style: '.+' })}$`).test(m.style)) fails.push(`style line "${m.style}" does not name the style it opens`);
    results.push({ viewport: size, screen: 'Việc: thanh thử thách', pass: fails.length === 0, detail: `thanh rộng ${m.width.toFixed(0)} px (≥ ${CHALLENGE_BAR_MIN}); ${m.style}`, fails });
  } finally {
    await context.close();
  }
}

/** #140: phone widths of the issue (390, 402, 430), the narrowest phone and a desktop, all with the card at its widest or narrower. */
const WAITING_VIEWPORTS = [
  { width: 360, height: 780 },
  { width: 390, height: 844 },
  { width: 402, height: 874 },
  { width: 430, height: 932 },
  { width: 1280, height: 720 },
];
/** three.js, held back so Tiếp tục waits after a tap (scripts/capture-loading.mjs). */
/** A button of the Main Menu by its action (mainMenu.ts), the one on show. */
const menuButton = (action) => `nav.w-menu [data-action="${action}"]:visible`;

/**
 * Waits until the camera is in the shop and the HUD has slid in (#263, src/ui/core/opening.ts).
 * The way in takes 1.2 s, 2.35 s in a new game, and nothing is measured on it: a tap ends it, as it
 * does for a player (watchSkip). Not a key: the hints of day 1 would name keys. The sim stands still until the camera is in.
 */
async function inShop(page) {
  await page.waitForFunction(() => {
    const html = document.documentElement;
    if (html.matches('.is-opening')) for (const type of ['pointerdown', 'pointerup', 'click']) html.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true }));
    return !html.matches('.is-opening, .hud-in') && document.querySelector('.hud:not([hidden])');
  }, null, { timeout: 15_000 });
}

const THREE_CHUNK = /\/assets\/three-[^/]+\.js$/;

/**
 * Runs in the page: Tiếp tục after a tap while the scene loads (#263). The
 * button keeps the box it had (`before`), does not clip, and "Đang mở cửa…"
 * lies inside its padding box on one line.
 */
function waitingProbe({ eps, before }) {
  const btn = document.querySelector('nav.w-menu .menu-list [data-tapped]');
  if (!btn) return { fails: ['no Tiếp tục button after the tap'], detail: '' };
  const cs = getComputedStyle(btn);
  const r = btn.getBoundingClientRect();
  const inner = {
    left: r.left + parseFloat(cs.borderLeftWidth),
    right: r.right - parseFloat(cs.borderRightWidth),
    top: r.top + parseFloat(cs.borderTopWidth),
    bottom: r.bottom - parseFloat(cs.borderBottomWidth),
  };
  const fails = [];
  if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') fails.push(`button overflow ${cs.overflowX}/${cs.overflowY}, expected visible`);
  if (['x', 'y', 'width', 'height'].some((k) => Math.abs(r[k] - before[k]) > eps)) fails.push(`the button moved: ${JSON.stringify(before)} → ${JSON.stringify(r)}`);
  for (const el of btn.children) {
    const b = el.getBoundingClientRect();
    if (b.width <= 1 || b.height <= 1) continue;
    const name = el.className || el.tagName.toLowerCase();
    if (b.left < inner.left - eps || b.right > inner.right + eps || b.top < inner.top - eps || b.bottom > inner.bottom + eps)
      fails.push(`.${name} ${b.left.toFixed(1)}–${b.right.toFixed(1)} × ${b.top.toFixed(1)}–${b.bottom.toFixed(1)} outside the button ${inner.left.toFixed(1)}–${inner.right.toFixed(1)} × ${inner.top.toFixed(1)}–${inner.bottom.toFixed(1)}`);
  }
  const note = btn.querySelector(':scope > .btn-prep');
  const range = document.createRange();
  if (note) range.selectNodeContents(note);
  const lines = note ? new Set([...range.getClientRects()].filter((x) => x.width > 0).map((x) => Math.round(x.top))).size : 0;
  if (!note) fails.push('no .btn-prep note');
  else if (lines !== 1) fails.push(`"${note.textContent}" on ${lines} lines, expected 1`);
  return { fails, detail: `nút cao ${r.height.toFixed(0)} px; "${note?.textContent ?? ''}" ${lines} dòng` };
}

/** Longest wait for the lift of :hover, ms. */
const HOVER_MS = 10_000;

/** Runs in the page: the button is lifted by :hover, and its transitions are over. */
function hoverSettled(el) {
  return getComputedStyle(el).transform !== 'none' && el.getAnimations().length === 0;
}

/** #140: Tiếp tục tapped while three.js is held back, at each of WAITING_VIEWPORTS. */
async function checkContinueWaiting(browser, viewport, save, results) {
  const size = `${viewport.width}×${viewport.height}`;
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  let release = () => {};
  const held = new Promise((r) => (release = r));
  await context.addInitScript(
    ({ now, save, settings }) => {
      Date.now = () => now;
      localStorage.setItem('cst3d:settings', JSON.stringify(settings));
      localStorage.setItem(save.key, save.text);
    },
    { now: FIXED_NOW, save, settings: TEXT_SIZE_SETTINGS },
  );
  try {
    const page = await context.newPage();
    await page.route(THREE_CHUNK, async (route) => {
      await held;
      await route.abort().catch(() => {});
    });
    await page.goto(URL_BASE);
    await page.locator('#boot').waitFor({ state: 'detached' });
    await settle(page);
    const btn = page.locator('nav.w-menu .menu-list .btn-primary:visible');
    await btn.evaluate((el) => el.setAttribute('data-tapped', ''));
    // Before the tap the save line is on show.
    const dots = await page.evaluate(dotLineStarts, { root: 'nav.w-menu .menu-list [data-tapped] > .btn-sm-text' });
    // Under the mouse already, so the lift of :hover is over. A fixed wait is too short on a CI runner, which draws on the CPU.
    await btn.hover();
    const lifted = await page.waitForFunction(hoverSettled, await btn.elementHandle(), { timeout: HOVER_MS }).then(() => true, () => false);
    const before = await btn.evaluate((el) => el.getBoundingClientRect().toJSON());
    await btn.click();
    await page.locator('nav.w-menu .menu-list [data-tapped] > .btn-prep').waitFor();
    await sleep(300);
    await linuxText(page);
    const m = await page.evaluate(waitingProbe, { eps: EPS, before });
    const fails = [...m.fails, ...dots, ...(lifted ? [] : [`the :hover lift was not over after ${HOVER_MS / 1000} s`])];
    results.push({ viewport: size, screen: 'Màn hình chính: Tiếp tục chờ cảnh 3D', pass: fails.length === 0, detail: m.detail, fails });
  } finally {
    release();
    await context.close();
  }
}

/** Phones held upright where the card once covered the bulbs (#263), between the heights of the CSS queries too. */
const BULB_SIZES = [[320, 568], [360, 640], [360, 720], [390, 720], [412, 732], [360, 800], [390, 844], [412, 915]];
/** Free pixels under the bulbs: another device's font can make the card a line or so taller. */
const BULB_ROOM = 8;
/** Widths of the no-wrap check on the Main Menu (UX-309). */
const MENU_VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 1280, height: 720 },
  ...LARGE_VIEWPORTS,
];

/**
 * Autosave of a shop with a name of SHOP_NAME_MAX (24) characters saved at
 * 12:30 with the doors open, so "Tiếp tục" has its longest detail beside it.
 */
function menuSave(mods) {
  const state = mods.stateMod.createNewGame('Cà Phê Gió Mùa Sài Gòn 1', 'easy', FIXED_NOW >>> 0);
  state.phase = 'peak';
  state.minute = 12 * 60 + 30;
  return saveText(mods.save, state, FIXED_NOW);
}

/**
 * Runs in the page: every button of the Main Menu that shows takes a tap on
 * all of it, on 5 × 5 points from edge to edge. An empty box of the same grid
 * cell once lay over "Nhận hàng": nothing to see, and no tap came through.
 */
function menuTaps() {
  const fails = [];
  let count = 0;
  for (const b of document.querySelectorAll('nav.w-menu button')) {
    if (!b.checkVisibility({ visibilityProperty: true })) continue;
    b.scrollIntoView({ block: 'nearest' });
    count++;
    const r = b.getBoundingClientRect();
    const over = new Map();
    for (let i = 0; i < 25; i++) {
      const el = document.elementFromPoint(r.left + (0.1 + 0.2 * (i % 5)) * r.width, r.top + (0.1 + 0.2 * Math.floor(i / 5)) * r.height);
      if (b.contains(el)) continue;
      const name = el ? `${el.tagName.toLowerCase()}.${el.className}` : 'the edge of the screen';
      over.set(name, (over.get(name) ?? 0) + 1);
    }
    for (const [name, n] of over) fails.push(`"${b.textContent.trim() || b.getAttribute('aria-label')}": ${n} of 25 points are under ${name}`);
  }
  return { count, fails };
}
/** Checks menuTaps on the menu of `page` now, then with the line of a failed scene under it too. */
async function checkMenuTaps(page, results, size, screen) {
  const check = async (what, least) => {
    const { count, fails } = await page.evaluate(menuTaps);
    if (count < least) fails.push(`${count} buttons, expected at least ${least}`);
    results.push({ viewport: size, screen: `${screen}: chạm được cả nút${what}`, pass: fails.length === 0, detail: `${count} nút, 25 điểm mỗi nút`, fails });
    return count;
  };
  const before = await check('', 3);
  const failed = (on) =>
    page.evaluate((on) => {
      for (const el of document.querySelectorAll('nav.w-menu :is(.scene-load, .scene-load-list, [data-component="code"], [data-component="code"] button)')) el.hidden = !on;
    }, on);
  await failed(true);
  await check(', cảnh lỗi', before + 1);
  await failed(false);
  await page.locator('.ui-screen.is-menu:has(> .w-menu)').evaluate((el) => (el.scrollTop = 0));
}

/**
 * UX-309, the Main Menu with a save: every button label ("Tiếp tục" beside
 * its detail, Ván mới, Tải game, Cài đặt) on one line, the card must not
 * overflow and every button must be at least --size-target.
 */
async function checkMainMenu(browser, viewport, save, results) {
  const size = `${viewport.width}×${viewport.height}`;
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  await context.addInitScript(
    ({ now, save, settings }) => {
      Date.now = () => now;
      localStorage.setItem('cst3d:settings', JSON.stringify(settings));
      localStorage.setItem(save.key, save.text);
    },
    { now: FIXED_NOW, save, settings: TEXT_SIZE_SETTINGS },
  );
  try {
    const page = await context.newPage();
    await page.goto(URL_BASE);
    await page.locator('#boot').waitFor({ state: 'detached' });
    await page.locator(menuButton('continue')).waitFor();
    await settle(page);
    const root = 'nav.w-menu';
    const target = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--size-target')) || 44);
    const small = await page.evaluate(smallButtons, { root, target, eps: EPS });
    const wrapped = await page.evaluate(wrappedText, { sel: `${root} .menu-list .btn-label`, eps: EPS });
    const fails = [...small.out, ...wrapped.out];
    if (wrapped.count < 4) fails.push(`${wrapped.count} menu button labels shown, expected 4`);
    const line = await page.locator(`${root} .menu-line`).textContent();
    // The shop's name follows it where the card covers the sign.
    if (!line.startsWith(L('screens.menu.guestsWait'))) fails.push(`the line of the card is "${line}", not that of an open shop`);
    results.push({ viewport: size, screen: 'Màn hình chính: nhãn nút một dòng', pass: fails.length === 0, detail: `${wrapped.count} nhãn một dòng; ${small.count} nút ≥ ${target} px`, fails });
    await checkScreen(page, results, size, 'Màn hình chính', { frame: root, scrollers: [root] });
    await checkMenuTaps(page, results, size, 'Màn hình chính');
    if (viewport.width > viewport.height) await checkWideMenu(page, results, size, viewport);
  } finally {
    await context.close();
  }
}

/**
 * QA-001 and QA-007 on a wide screen: the card leaves the door and its planters free, is as wide as
 * index.html places the street for (--card-w), and from 1920 px on its text is larger than the design's 14 and 16 px.
 */
async function checkWideMenu(page, results, size, { width }) {
  const m = await page.evaluate(() => {
    const card = document.querySelector('nav.w-menu').getBoundingClientRect();
    const door = document.getElementById('street-door').getBoundingClientRect();
    const probe = document.body.appendChild(document.createElement('div'));
    probe.style.width = 'var(--card-w)';
    const planned = probe.getBoundingClientRect().width;
    probe.remove();
    const px = (sel) => parseFloat(getComputedStyle(document.querySelector(sel)).fontSize);
    return { right: card.right, width: card.width, planned, entrance: door.left - 1.9 * door.width, roof: door.left, text: px('nav.w-menu .menu-small .btn-label'), under: document.querySelector('nav.w-menu .menu-foot').getBoundingClientRect().top - Math.max(...[...document.querySelectorAll('nav.w-menu .btn')].filter((b) => b.checkVisibility({ visibilityProperty: true })).map((b) => b.getBoundingClientRect().bottom)) };
  });
  const scale = TEXT_SIZE === 'large' ? 1.3 : 1;
  const fails = [];
  if (m.right > m.entrance) fails.push(`the card ends at ${m.right.toFixed(0)} px, over the entrance from ${m.entrance.toFixed(0)} px on`);
  if (Math.abs(m.width - m.planned) > 1) fails.push(`the card is ${m.width.toFixed(0)} px wide, --card-w ${m.planned.toFixed(0)}`);
  const least = 14 * scale * (width >= 2400 ? 1.4 : width >= 1920 ? 1.2 : 1);
  // The room for the status line showed as a gap under the last buttons.
  if (m.under > (24 * least) / 14 / scale) fails.push(`${m.under.toFixed(0)} px free between the last button and the foot of the card`);
  if (m.text < least - 0.1) fails.push(`small text ${m.text} px, expected ${least.toFixed(1)}`);
  results.push({ viewport: size, screen: 'Màn hình chính: thẻ không che cửa, chữ theo khổ màn', pass: fails.length === 0, detail: `thẻ tới ${m.right.toFixed(0)}, lối vào từ ${m.entrance.toFixed(0)} px; chữ nhỏ ${m.text} px; nút cuối cách chân thẻ ${m.under.toFixed(0)} px`, fails });
}

/** Windows as wide as a desktop but low, and MAXIMISED: the lines over the menu card must not start above the screen. */
const MENU_STATUS_VIEWPORTS = [{ width: 1000, height: 520 }, { width: 1024, height: 600 }, { width: 1366, height: 650 }, { width: 1280, height: 720 }, MAXIMISED];

/** "Có hàng mới về" and the lines of a failed scene, each and together: whole on the screen or a scroll down away. */
async function checkMenuStatus(browser, save, results) {
  const context = await browser.newContext({ viewport: MENU_STATUS_VIEWPORTS[0], deviceScaleFactor: 1 });
  await context.addInitScript(
    ({ save, settings }) => {
      localStorage.setItem('cst3d:settings', JSON.stringify(settings));
      localStorage.setItem(save.key, save.text);
    },
    { save, settings: TEXT_SIZE_SETTINGS },
  );
  try {
    const page = await context.newPage();
    await page.goto(URL_BASE);
    await page.locator('#boot').waitFor({ state: 'detached' });
    await page.locator(menuButton('continue')).waitFor();
    for (const viewport of MENU_STATUS_VIEWPORTS) {
      await page.setViewportSize(viewport);
      await settle(page);
      const cases = await page.evaluate(({ eps }) => {
        const screen = document.querySelector('.ui-screen.is-menu:has(> .w-menu)');
        const update = screen.querySelector('.menu-update');
        const line = screen.querySelector('.scene-load');
        const msg = line.querySelector('.scene-load-msg');
        const parts = [...line.querySelectorAll('.scene-load-list, [data-component="code"], [data-component="code"] button')];
        const was = [update, line, ...parts].map((el) => [el, el.hidden]);
        const words = msg.textContent;
        const out = [];
        for (const [name, up, failed] of [['hàng mới', true, false], ['cảnh lỗi', false, true], ['cả hai', true, true]]) {
          update.hidden = !up;
          for (const el of [line, ...parts]) el.hidden = !failed;
          line.classList.toggle('is-failed', failed);
          msg.textContent = failed ? msg.dataset.text : '';
          screen.scrollTop = 0;
          const edge = screen.getBoundingClientRect();
          for (const el of [up && update, failed && line].filter(Boolean)) {
            const r = el.getBoundingClientRect();
            const place = `${name} ${r.top.toFixed(0)}..${r.bottom.toFixed(0)}`;
            out.push({ place, bad: r.height <= 1 || r.top < edge.top - eps || r.bottom > edge.top + screen.scrollHeight + eps });
          }
        }
        for (const [el, hidden] of was) el.hidden = hidden;
        line.classList.remove('is-failed');
        msg.textContent = words;
        return out;
      }, { eps: EPS });
      const fails = cases.filter((c) => c.bad).map((c) => `${c.place}: above the screen, and no scroll reaches it`);
      results.push({ viewport: `${viewport.width}×${viewport.height}`, screen: 'Màn hình chính: đọc được dòng hàng mới, cảnh lỗi', pass: fails.length === 0, detail: cases.map((c) => c.place).join('; '), fails });
    }
  } finally {
    await context.close();
  }
}

/**
 * #263: the bulbs are the only progress display, so the menu card covers none
 * at any phone size. three.js does not arrive: the bulbs leave with the street
 * picture 1 s after the scene is in (STREET_GONE_MS in main.ts).
 */
async function checkBulbs(browser, save, results) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  await context.addInitScript(
    ({ save, settings }) => {
      localStorage.setItem('cst3d:settings', JSON.stringify(settings));
      localStorage.setItem(save.key, save.text);
    },
    { save, settings: TEXT_SIZE_SETTINGS },
  );
  try {
    const page = await context.newPage();
    await page.route(THREE_CHUNK, () => {});
    await page.goto(URL_BASE);
    await page.locator('nav.w-menu .menu-list .btn-primary:visible').waitFor();
    const fails = [];
    for (const [width, height] of BULB_SIZES) {
      await page.setViewportSize({ width, height });
      await settle(page);
      const m = await page.evaluate((room) => {
        const top = document.querySelector('nav.w-menu').getBoundingClientRect().top - room;
        const bulbs = [...document.querySelectorAll('#bulbs circle')].map((b) => b.getBoundingClientRect()).filter((r) => r.width > 0);
        return { shown: bulbs.length, under: bulbs.filter((r) => r.bottom > top).length, off: bulbs.filter((r) => r.top < 0).length };
      }, BULB_ROOM);
      if (m.shown !== 18 || m.under > 0 || m.off > 0) fails.push(`${width}×${height}: ${m.shown} bulbs, ${m.under} under the card, ${m.off} off the screen`);
    }
    results.push({ viewport: '320–412 dọc', screen: 'Màn hình chính: thẻ không che bóng đèn', pass: fails.length === 0, detail: `${BULB_SIZES.length} cỡ màn`, fails });
  } finally {
    await context.close();
  }
}

/**
 * #191: English chosen but its chunk does not arrive. The Main Menu opens in
 * Vietnamese with the two-language line in view without scrolling; picking
 * English again in Settings shows the error in the foot. Nothing overflows.
 */
async function checkLanguageFailed(browser, viewport, results) {
  const size = `${viewport.width}×${viewport.height}`;
  const vi = (key) => i18n.formatMessage('vi', key);
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  await context.addInitScript(({ settings }) => localStorage.setItem('cst3d:settings', JSON.stringify({ ...settings, language: 'en' })), { settings: TEXT_SIZE_SETTINGS });
  try {
    const page = await context.newPage();
    await page.route(/\/assets\/en-[^/]*\.js$/, (r) => r.abort());
    await page.goto(URL_BASE);
    await page.locator('#boot').waitFor({ state: 'detached' });
    await settle(page);
    const line = await page.locator('nav.w-menu [data-language-failed]').boundingBox();
    const fails = !line ? ['no languageFailed line'] : line.y + line.height > viewport.height + EPS ? [`line ends at y=${Math.round(line.y + line.height)}, below the ${viewport.height} px screen`] : [];
    results.push({ viewport: size, screen: 'Màn hình chính: lỗi tải tiếng Anh', pass: fails.length === 0, detail: line ? `dòng lỗi y=${Math.round(line.y)}` : 'không có dòng lỗi', fails });
    await checkScreen(page, results, size, 'Màn hình chính: lỗi tải tiếng Anh', { frame: 'nav.w-menu', scrollers: ['nav.w-menu'] });
    await page.locator(menuButton('settings')).click();
    await page.locator('.settings-sheet .seg-opt', { hasText: 'English' }).click();
    await page.locator('.settings-foot .status-line.is-error').waitFor();
    await checkScreen(page, results, size, 'Cài đặt: lỗi tải tiếng Anh', { frame: '.settings-sheet', scrollers: ['.settings-sheet', '.settings-body'] });
  } finally {
    await context.close();
  }
}

/**
 * Ca 22 (#120): Tạm dừng's "Ghi đè?" box over Ô lưu 1 holding a shop named
 * with SHOP_NAME_MAX characters (menuSave, also the autosave Tiếp tục opens):
 * the question and its Huỷ / Ghi đè buttons stay inside the pause card, no
 * overflow, every button ≥ --size-target.
 */
async function checkOverwriteAsk(browser, viewport, save, results) {
  const size = `${viewport.width}×${viewport.height}`;
  const manual = { key: save.key.replace(/auto$/, '1'), text: save.text };
  const { context, page } = await resumeSave(browser, viewport, save, '.hud [data-action="pause"]');
  try {
    await page.evaluate((m) => localStorage.setItem(m.key, m.text), manual);
    await page.locator('.hud [data-action="pause"]').click();
    await page.locator('.w-pause [data-save-slot="1"]').click();
    const box = page.locator('.w-pause .confirm');
    await box.waitFor();
    const text = (await box.textContent()) ?? '';
    const root = '.ui-screen:not([hidden]) .w-pause';
    await linuxText(page);
    const target = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--size-target')) || 44);
    const small = await page.evaluate(smallButtons, { root, target, eps: EPS });
    const fails = [...small.out];
    if (!text.includes(L('screens.overwrite.game', { n: 1, shop: 'Cà Phê Gió Mùa Sài Gòn 1', day: 1 }))) fails.push(`question "${text.trim()}"`);
    results.push({ viewport: size, screen: 'Tạm dừng: hỏi Ghi đè Ô lưu 1', pass: fails.length === 0, detail: `${small.count} nút ≥ ${target} px`, fails });
    await checkScreen(page, results, size, 'Tạm dừng: hộp hỏi Ghi đè', { frame: root, scrollers: [root] });
    await shot(page, `pause-overwrite-${viewport.width}`);
  } finally {
    await context.close();
  }
}

/**
 * Runs in the page (pitfall: a " · " join that wraps). Every "·" in the text
 * under `root` must share its line with the character before it, so no line
 * starts with the dot.
 */
function dotLineStarts({ root }) {
  const out = [];
  const walker = document.createTreeWalker(document.querySelector(root), NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = n.textContent ?? '';
    for (let i = text.indexOf('·'); i > 0; i = text.indexOf('·', i + 1)) {
      let j = i - 1;
      while (j > 0 && /\s/.test(text[j])) j--;
      const rect = (k) => {
        const r = document.createRange();
        r.setStart(n, k);
        r.setEnd(n, k + 1);
        return r.getBoundingClientRect();
      };
      const dot = rect(i);
      const before = rect(j);
      if (dot.height && before.height && dot.top > before.bottom - 2) out.push(`"·" starts a line in "${text.trim().slice(0, 60)}"`);
    }
  }
  return out;
}

/**
 * #137: Tạm dừng with "Khách kiên nhẫn hơn", then Cài đặt opened from it
 * (a game runs, so Trợ năng holds Cỡ chữ and the assist row), at
 * LOAD_VIEWPORTS: no overflow in the pause card or the settings sheet,
 * every button there ≥ --size-target, and each option of the two
 * Trợ năng rows at least --size-target tall.
 */
async function checkA11ySettings(browser, viewport, save, results) {
  const size = `${viewport.width}×${viewport.height}`;
  const { context, page } = await resumeSave(browser, viewport, save, '.hud [data-action="pause"]');
  try {
    await page.locator('.hud [data-action="pause"]').click();
    const pause = '.ui-screen:not([hidden]) .w-pause';
    await page.locator(`${pause} .assist-row`).waitFor();
    await checkScreen(page, results, size, 'Tạm dừng: Khách kiên nhẫn hơn', { frame: pause, scrollers: [pause] });
    const dots = await page.evaluate(dotLineStarts, { root: pause });
    results.push({ viewport: size, screen: 'Tạm dừng: không dòng nào mở đầu bằng "·"', pass: dots.length === 0, detail: `phụ đề "${(await page.locator(`${pause} .card-sub`).textContent())?.trim()}"`, fails: dots });
    await page.locator(pause).getByRole('button', { name: L('screens.menu.settings') }).click();
    const sheet = '.ui-screen:not([hidden]) .settings-sheet';
    await page.locator(`${sheet} .assist-row:not([hidden])`).waitFor();
    await page.locator(`${sheet} input[data-setting="textSize"]`).first().scrollIntoViewIfNeeded();
    await linuxText(page);
    const target = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--size-target')) || 44);
    const small = await page.evaluate(smallButtons, { root: sheet, target, eps: EPS });
    const fails = [...small.out];
    const opts = await page.evaluate(
      ({ sheet, target, eps }) =>
        [...document.querySelectorAll(`${sheet} :is([data-setting="textSize"], [data-setting="assistPatience"]) + span`)].map((s) => ({
          text: s.textContent,
          h: s.getBoundingClientRect().height,
          ok: s.getBoundingClientRect().height >= target - eps,
        })),
      { sheet, target, eps: EPS },
    );
    if (opts.length !== 5) fails.push(`${opts.length} Trợ năng options, not 5 (Nhỏ Vừa Lớn, Tắt Bật)`);
    for (const o of opts) if (!o.ok) fails.push(`option "${o.text}" ${o.h.toFixed(1)} px < ${target} px`);
    results.push({ viewport: size, screen: 'Cài đặt: Trợ năng, nút', pass: fails.length === 0, detail: `${opts.length} lựa chọn; ${small.count} nút ≥ ${target} px`, fails });
    await checkScreen(page, results, size, 'Cài đặt: Trợ năng', { frame: sheet, scrollers: [`${sheet} .settings-body`] });
    const sheetDots = await page.evaluate(dotLineStarts, { root: sheet });
    results.push({ viewport: size, screen: 'Cài đặt: không dòng nào mở đầu bằng "·"', pass: sheetDots.length === 0, detail: 'cả bảng', fails: sheetDots });
    await shot(page, `settings-a11y-${viewport.width}`);
  } finally {
    await context.close();
  }
}

/** First character of each line `sel`'s text is laid out on (#136: no line may start with "·"). */
function lineStarts({ sel }) {
  const el = document.querySelector(sel);
  if (!el || !el.checkVisibility()) return null;
  const starts = [];
  let top = -Infinity;
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    for (let i = 0; i < node.length; i++) {
      if (/\s/.test(node.data[i])) continue;
      const range = document.createRange();
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      const r = range.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      if (r.top > top + 2) {
        starts.push(node.data[i]);
        top = r.top;
      }
    }
  }
  return starts;
}

/**
 * #136: Ván mới with Tuỳ chỉnh open and Chơi tự do chosen: four choices, the
 * seed row, the start money and the two multipliers inside the card, no overflow, every button ≥
 * --size-target.
 */
async function checkNewGameCustom(browser, viewport, results) {
  const size = `${viewport.width}×${viewport.height}`;
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  await context.addInitScript(
    ({ now, settings }) => {
      Date.now = () => now;
      localStorage.setItem('cst3d:settings', JSON.stringify(settings));
    },
    { now: FIXED_NOW, settings: TEXT_SIZE_SETTINGS },
  );
  try {
    const page = await context.newPage();
    await page.goto(URL_BASE);
    await page.locator('#boot').waitFor({ state: 'detached' });
    await page.locator(menuButton('difficulty')).click();
    const root = '.ui-screen:not([hidden]) form.w-form';
    await page.locator(`${root} details.ng-custom > summary`).click();
    await page.locator(`${root} label.choice`, { has: page.locator('input[value="sandbox"]') }).click();
    await page.locator(`${root} input[name="seed"]`).waitFor();
    await linuxText(page);
    const target = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--size-target')) || 44);
    const small = await page.evaluate(smallButtons, { root, target, eps: EPS });
    const fails = [...small.out];
    const choices = await page.locator(`${root} label.choice`).count();
    if (choices !== 4) fails.push(`${choices} choices, expected 4`);
    results.push({ viewport: size, screen: 'Ván mới: Tuỳ chỉnh mở, Chơi tự do', pass: fails.length === 0, detail: `${choices} lựa chọn; ${small.count} nút ≥ ${target} px`, fails });
    await checkScreen(page, results, size, 'Ván mới: Tuỳ chỉnh mở', { frame: root, scrollers: ['.ui-screen:not([hidden])', root] });
    await shot(page, `new-game-custom-${viewport.width}`);
  } finally {
    await context.close();
  }
}

/**
 * #205: the notice while the browser has taken the WebGL context away, in an
 * open day (menuSave): the clock stands still, no second dialog, no overflow
 * with and without the "Vẫn tải lại" question, then Tạm dừng once it is back.
 */
async function checkSceneLost(browser, viewport, save, results) {
  const size = `${viewport.width}×${viewport.height}`;
  const { context, page } = await resumeSave(browser, viewport, save, '.hud [data-action="pause"]');
  try {
    const clock = () => page.evaluate(() => document.querySelector('.hud [data-stat="clock"]')?.textContent?.trim() ?? '');
    const dialogs = () => page.evaluate(() => [...document.querySelectorAll('[role="dialog"]')].filter((d) => d.checkVisibility()).map((d) => d.dataset.screen ?? d.querySelector('h2')?.textContent?.trim() ?? '?'));
    const root = '[data-screen="scene-lost"]:not([hidden]) .card';
    const layout = async (screen) => {
      await linuxText(page);
      const target = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--size-target')) || 44);
      const { out, count } = await page.evaluate(smallButtons, { root, target, eps: EPS });
      const wrapped = await page.evaluate(
        (root) =>
          [...document.querySelectorAll(`${root} button`)].flatMap((b) => {
            const range = document.createRange();
            range.selectNodeContents([...b.childNodes].find((n) => n.nodeType === Node.TEXT_NODE));
            const lines = range.getClientRects().length;
            return lines === 1 ? [] : [`button "${b.textContent.trim()}" on ${lines} lines`];
          }),
        root,
      );
      const fails = [...out, ...wrapped, ...(count === 0 ? ['no button'] : [])];
      results.push({ viewport: size, screen: `${screen}: nút`, pass: fails.length === 0, detail: `${count} nút ≥ ${target} px`, fails });
      await checkScreen(page, results, size, screen, { frame: root, scrollers: [root] });
    };
    await page.evaluate(() => {
      window.__lose = document.getElementById('scene').getContext('webgl2').getExtension('WEBGL_lose_context');
      window.__lose.loseContext();
    });
    await page.locator(root).waitFor();
    const at = await clock();
    await sleep(1500);
    const fails = [];
    if ((await clock()) !== at) fails.push(`clock went on from ${at} to ${await clock()}`);
    const shown = await dialogs();
    if (shown.join() !== 'scene-lost') fails.push(`dialogs shown: ${shown.join(', ') || 'none'}`);
    results.push({ viewport: size, screen: '#205: mất WebGL context, ngày dừng', pass: fails.length === 0, detail: `đồng hồ ${at}`, fails });
    await layout('#205: cảnh 3D đã dừng');
    await shot(page, `scene-lost-${LOCALE}-${TEXT_SIZE}-${viewport.width}`);
    // Full storage: the save before the reload fails, so the notice asks.
    await page.evaluate(() => {
      Storage.prototype.setItem = () => {
        throw new DOMException('full', 'QuotaExceededError');
      };
    });
    await page.locator(`${root} [data-action="reload-page"]`).click();
    await page.locator(`${root} [data-action="reload-anyway"]`).waitFor();
    await layout('#205: hỏi trước khi tải lại');
    await shot(page, `scene-lost-ask-${LOCALE}-${TEXT_SIZE}-${viewport.width}`);
    await page.evaluate(() => window.__lose.restoreContext());
    await page.locator('.ui-screen:not([hidden]) .w-pause [data-save-slot="1"]').waitFor();
    const back = [];
    if ((await dialogs()).length !== 1) back.push(`dialogs shown: ${(await dialogs()).join(', ')}`);
    await sleep(1000);
    if ((await clock()) !== at) back.push(`clock went on from ${at} to ${await clock()}`);
    results.push({ viewport: size, screen: '#205: context trở lại, vẫn Tạm dừng', pass: back.length === 0, detail: `đồng hồ ${await clock()}`, fails: back });
  } finally {
    await context.close();
  }
}

/** A Chơi tự do game with custom start money, both multipliers and the longest shop name, for the longest pause line. */
function sandboxSave(mods) {
  const custom = { startMoney: 50_000_000, customerMult: 1.25, patienceMult: 0.75 };
  const state = mods.stateMod.createNewGame('Cà Phê Gió Mùa Sài Gòn 1', 'normal', 4294967295, { sandbox: true, custom });
  return saveText(mods.save, state, FIXED_NOW);
}

/**
 * #136: Tạm dừng in Chơi tự do: the seed line ("Seed … · Chơi tự do · Ván
 * tuỳ chỉnh · Vốn 50 tr đ · Khách ×1,25 · Kiên nhẫn ×0,75") and its Chép button, and "+1 tr đ", inside the card; no line
 * of the seed text starts with "·".
 */
async function checkSandboxPause(browser, viewport, save, results) {
  const size = `${viewport.width}×${viewport.height}`;
  const { context, page } = await resumeSave(browser, viewport, save, '.hud [data-action="pause"]');
  try {
    await page.locator('.hud [data-action="pause"]').click();
    const root = '.ui-screen:not([hidden]) .w-pause';
    await page.locator(`${root} [data-action="sandbox-money"]`).waitFor();
    await linuxText(page);
    const target = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--size-target')) || 44);
    const small = await page.evaluate(smallButtons, { root, target, eps: EPS });
    const starts = await page.evaluate(lineStarts, { sel: `${root} [data-run]` });
    const fails = [...small.out];
    if (starts === null) fails.push('seed line not shown');
    else if (starts.some((c) => c === '·')) fails.push(`a seed line starts with "·" (${starts.join('')})`);
    results.push({ viewport: size, screen: 'Tạm dừng: seed, Chơi tự do', pass: fails.length === 0, detail: `${starts?.length ?? 0} dòng seed; ${small.count} nút ≥ ${target} px`, fails });
    await checkScreen(page, results, size, 'Tạm dừng: Chơi tự do', { frame: root, scrollers: [root] });
    await shot(page, `pause-sandbox-${viewport.width}`);
  } finally {
    await context.close();
  }
}

/** #130 #203: Tải game at the narrowest phones (320, 360, 375 px), a phone, a short landscape phone, a tablet and a laptop. */
const LOAD_VIEWPORTS = [
  { width: 320, height: 640 },
  { width: 360, height: 640 },
  { width: 375, height: 667 },
  { width: 390, height: 844 },
  { width: 568, height: 320 },
  { width: 768, height: 1024 },
  { width: 1280, height: 720 },
];

/** Buttons under `root` whose label text runs onto a second line (icons left out). */
function wrappedButtons({ root, eps }) {
  const out = [];
  let count = 0;
  for (const b of document.querySelectorAll(`${root} button`)) {
    if (!b.checkVisibility()) continue;
    count++;
    const tops = new Set();
    const walker = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) if (r.width > 0) tops.add(Math.round(r.top / (2 * eps)));
    }
    if (tops.size > 1) out.push(`"${b.textContent.trim()}" wraps onto ${tops.size} lines`);
  }
  return { out, count };
}

/** #176: the `#save=` payload of a save text, deflate-raw then base64url, as src/save/transfer.ts encodeTransfer. */
async function linkPayload(text) {
  const packed = await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer();
  return Buffer.from(packed).toString('base64url');
}

/**
 * #130 Tải game with the long-named shop in its autosave and in Ô lưu 1:
 * Tải, Xuất file and Xoá of each entry, then Nhập file's slot choice and its
 * "Ghi đè?" box over Ô lưu 1, then (#176) the page opened on a `#save=` link
 * of that game, whose slot choice also names the money: no overflow, every
 * button ≥ --size-target and on one line.
 */
async function checkLoadScreen(browser, viewport, save, results) {
  const size = `${viewport.width}×${viewport.height}`;
  const wrapped = JSON.parse(save.text);
  // #176: Ô lưu 1 holds the same game plus 400 reviews of random letters, so its link never fits one QR code.
  let seed = 9;
  const word = () => Array.from({ length: 12 }, () => String.fromCharCode(97 + ((seed = (seed * 1103515245 + 12345) % 2147483648) % 26))).join('');
  const reviews = Array.from({ length: 400 }, (_, i) => ({ day: 1, stars: 3 + (i % 3), text: word(), author: word() }));
  const manual = { key: save.key.replace(/auto$/, '1'), text: JSON.stringify({ ...wrapped, state: { ...wrapped.state, reviews: [...(wrapped.state.reviews ?? []), ...reviews] } }) };
  // Ô lưu 2 holds the same game without its past days, small enough for one QR code.
  const small = { key: save.key.replace(/auto$/, '2'), text: JSON.stringify({ ...wrapped, state: { ...wrapped.state, history: [], reviews: [], lastReport: null } }) };
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  await context.addInitScript(
    ({ now, save, manual, small, settings }) => {
      Date.now = () => now;
      localStorage.setItem('cst3d:settings', JSON.stringify(settings));
      localStorage.setItem(save.key, save.text);
      localStorage.setItem(manual.key, manual.text);
      localStorage.setItem(small.key, small.text);
      // No share sheet in the check: Chép link shows, as on a browser without Web Share.
      delete Navigator.prototype.share;
    },
    { now: FIXED_NOW, save, manual, small, settings: TEXT_SIZE_SETTINGS },
  );
  try {
    const page = await context.newPage();
    await page.goto(URL_BASE);
    await page.locator('#boot').waitFor({ state: 'detached' });
    await page.locator(menuButton('load')).click();
    const root = '.ui-screen:not([hidden]) .w-wide';
    await page.locator(`${root} [data-group="import"] [data-action="import"]`).waitFor();
    await linuxText(page);
    const target = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--size-target')) || 44);
    const steps = [
      ['Tải game: Tải, Xuất file, Xoá, Nhập file', 'load', async () => {}],
      ['Tải game: Chuyển sang máy khác, link dài', 'load-send-long', async () => {
        await page.locator(`${root} [data-slot="1"] [data-action="transfer"]`).click();
        await page.locator(`${root} [data-slot="1"] [data-note="transfer"]`).waitFor();
      }],
      ['Tải game: Chuyển sang máy khác, mã QR', 'load-send-qr', async () => {
        await page.locator(`${root} [data-slot="2"] [data-action="transfer"]`).click();
        await page.locator(`${root} [data-slot="2"] [data-note="transfer"]`).waitFor();
      }],
      ['Tải game: Nhập file, chọn ô', 'load-import', async () => {
        await page.locator(`${root} [data-note="transfer"] button:not([data-action])`).click();
        await page.locator(`${root} [data-group="import"] input[type="file"]`).setInputFiles({ name: 'save.cst3d.json', mimeType: 'application/json', buffer: Buffer.from(save.text) });
        await page.locator(`${root} [data-import-slot="1"]`).waitFor();
      }],
      ['Tải game: Nhập file, hỏi Ghi đè Ô lưu 1', 'load-import-ask', async () => {
        await page.locator(`${root} [data-import-slot="1"]`).click();
        await page.locator(`${root} [data-group="import"] .confirm`).waitFor();
      }],
      ['Tải game: link #save=, chọn ô', 'load-link', async () => {
        // A new load: a goto that changes only the fragment does not reload the page.
        await page.goto('about:blank');
        await page.goto(`${URL_BASE}#save=${await linkPayload(save.text)}`);
        await page.locator('#boot').waitFor({ state: 'detached' });
        // UX-608: the link's question is in its own block at the top of the screen.
        await page.locator(`${root} [data-group="link"] .save-row`).waitFor();
      }],
    ];
    for (const [name, file, act] of steps) {
      await act();
      await settle(page);
      const small = await page.evaluate(smallButtons, { root, target, eps: EPS });
      const wrapped = await page.evaluate(wrappedButtons, { root, eps: EPS });
      const fails = [...small.out, ...wrapped.out];
      if (file === 'load' && (await page.locator(`${root} [data-action="export"]`).count()) < 2) fails.push('expected Xuất file on the autosave and Ô lưu 1');
      if (file === 'load-send-long' && (await page.locator(`${root} [data-note="transfer"][data-link="long"] [data-action="copy-link"]`).count()) !== 1) fails.push(`expected the long-link line and Chép link, got ${await page.locator(`${root} [data-note="transfer"]`).evaluate((n) => `${n.dataset.link}: ${[...n.querySelectorAll('button')].map((b) => b.dataset.action ?? 'close').join(', ')}`).catch(() => 'no panel')}`);
      if (file === 'load-send-qr' && (await page.locator(`${root} [data-note="transfer"][data-link="qr"] svg[role="img"]`).count()) !== 1) fails.push(`expected the QR code for the small save in Ô lưu 2, got ${await page.locator(`${root} [data-note="transfer"]`).evaluate((n) => n.dataset.link).catch(() => 'no panel')}`);
      if (file === 'load-link' && new URL(page.url()).hash !== '') fails.push(`the address still has ${new URL(page.url()).hash.slice(0, 12)}…`);
      results.push({ viewport: size, screen: `${name}: nút một dòng`, pass: fails.length === 0, detail: `${wrapped.count} nhãn một dòng; ${small.count} nút ≥ ${target} px`, fails });
      await checkScreen(page, results, size, name, { frame: root, scrollers: [root] });
      await shot(page, `${file}-${viewport.width}`);
    }
  } finally {
    await context.close();
  }
}

/** UX-608: the narrowest phone of the designer's report and the phone width of the issue. */
const LINK_VIEWPORTS = [
  { width: 360, height: 640 },
  { width: 390, height: 844 },
];

/**
 * UX-608, device B: a browser with no save opens a `#save=` link. The block
 * "Ván gửi từ máy khác" is the first block under the title, and its question
 * and the Ô lưu 1–3 buttons are on screen without scrolling. After Ô lưu 1,
 * the "Đã nhập …" line is inside that slot's entry and on screen, and the
 * link block is gone. No overflow at either step.
 */
async function checkLinkFirstOpen(browser, viewport, save, results) {
  const size = `${viewport.width}×${viewport.height}`;
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  await context.addInitScript(({ settings }) => localStorage.setItem('cst3d:settings', JSON.stringify(settings)), { settings: TEXT_SIZE_SETTINGS });
  try {
    const page = await context.newPage();
    await page.goto(`${URL_BASE}#save=${await linkPayload(save.text)}`);
    await page.locator('#boot').waitFor({ state: 'detached' });
    const root = '.ui-screen:not([hidden]) .w-wide';
    await page.locator(`${root} [data-group="link"] .save-row`).waitFor();
    await settle(page);
    const ask = await page.evaluate((root) => {
      const card = document.querySelector(root);
      const block = card.querySelector('[data-group="link"]');
      const first = [...card.querySelectorAll('.slot-group')].find((g) => !g.hidden);
      const parts = [block.querySelector('.section-title'), block.querySelector('.save-row .label'), ...block.querySelectorAll('[data-import-slot]')];
      const off = parts
        .map((el) => ({ el, r: el.getBoundingClientRect() }))
        .filter(({ r }) => r.top < -0.5 || r.bottom > innerHeight + 0.5)
        .map(({ el, r }) => `"${el.textContent.trim().slice(0, 40)}" at ${Math.round(r.top)}–${Math.round(r.bottom)} px, screen ${innerHeight} px`);
      return { first: first === block, off, top: Math.round(block.getBoundingClientRect().top) };
    }, root);
    const fails = [...ask.off];
    if (!ask.first) fails.push('the link block is not the first block of Tải game');
    results.push({ viewport: size, screen: 'Tải game: link #save= trên máy chưa có save, thấy khối không cần cuộn', pass: fails.length === 0, detail: `khối link ở ${ask.top} px`, fails });
    await checkScreen(page, results, size, 'Tải game: link #save=, máy chưa có save', { frame: root, scrollers: [root] });
    await shot(page, `load-link-new-${viewport.width}`);

    await page.locator(`${root} [data-group="link"] [data-import-slot="1"]`).click();
    const note = page.locator(`${root} [data-slot="1"] [data-note="import"]`);
    await note.waitFor();
    await settle(page);
    const done = await page.evaluate((root) => {
      const n = document.querySelector(`${root} [data-slot="1"] [data-note="import"]`);
      const r = n.getBoundingClientRect();
      return { top: Math.round(r.top), bottom: Math.round(r.bottom), h: innerHeight, linkHidden: document.querySelector(`${root} [data-group="link"]`).hidden };
    }, root);
    const doneFails = [];
    if (done.top < 0 || done.bottom > done.h) doneFails.push(`"Đã nhập" line at ${done.top}–${done.bottom} px, screen ${done.h} px`);
    if (!done.linkHidden) doneFails.push('the link block still shows after the write');
    results.push({ viewport: size, screen: 'Tải game: "Đã nhập" dưới Ô lưu 1', pass: doneFails.length === 0, detail: `dòng ở ${done.top}–${done.bottom} px`, fails: doneFails });
    await checkScreen(page, results, size, 'Tải game: đã nhập từ link', { frame: root, scrollers: [root] });
    await shot(page, `load-link-done-${viewport.width}`);
  } finally {
    await context.close();
  }
}

/** UX-410: the reset buttons of the High-expiry toasts (src/ui/highExpiry.ts), each on one line. */
const RESET_BUTTONS = [
  ['toast-price-high-again', 'panels.menu.highReset'],
  ['toast-wage-high-again', 'panels.staff.highReset'],
];

/**
 * The day-1 save one tick before the report (firstDaySave) with High price and
 * High wage set 6 days before: "Ngày tiếp theo" starts day 2, both run out
 * there and their toasts show the reset buttons.
 */
function highExpirySave(mods) {
  const state = playFirstDay(mods, { ...NEW_GAME, seed: FIXED_NOW >>> 0, hires: HIRES });
  state.policies = { ...state.policies, price: 'high', wage: 'high' };
  state.highPriceSinceDay = state.day - 6;
  state.highWageSinceDay = state.day - 6;
  const peek = structuredClone(state);
  mods.sim.step(peek, 1);
  if (peek.phase !== 'report') throw new Error('day 1 does not end on the next tick');
  peek.events = [];
  mods.sim.dispatch(peek, { type: 'next_day' });
  const notes = peek.events.filter((e) => e.type === 'notify' && /^(Giá|Lương) cao đã hết/.test(e.text));
  if (notes.length !== 2) throw new Error(`next_day gave ${notes.length} High expiry notify, expected 2`);
  return saveText(mods.save, state, FIXED_NOW);
}

/**
 * UX-410: on day 2, after High price and High wage ran out, each toast's reset
 * button ("Đặt lại giá Cao", "Đặt lại lương Cao") stays on one line and is at
 * least --size-target; the toasts stay inside the viewport.
 */
async function checkResetButtons(browser, viewport, save, results) {
  const size = `${viewport.width}×${viewport.height}`;
  const { context, page } = await resumeSave(browser, viewport, save, '.rpt-layer:not([hidden]) [data-action="next-day"]');
  try {
    await page.locator('.rpt-layer:not([hidden]) [data-action="next-day"]').click();
    const sel = RESET_BUTTONS.map(([a]) => `.toast-action[data-action="${a}"]`).join(', ');
    // On a phone held upright either reset toast may show first; the other waits (#162).
    await page.locator(sel).first().waitFor().catch(async (err) => {
      const shown = await page.evaluate(() => [...document.querySelectorAll('.toast')].map((t) => t.querySelector('.toast-title')?.textContent).join(' | '));
      throw new Error(`${String(err.message).split('\n')[0]}; toasts shown: ${shown || 'none'}`);
    });
    // A phone held upright shows one notice at a time (#162): the other waits
    // until this one closes, so each is measured in its turn.
    const oneLine = await page.evaluate(() => matchMedia('(max-width: 640px) and (min-height: 501px)').matches);
    await linuxText(page);
    const target = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--size-target')) || 44);
    const measureReset = ({ actions, target, eps, only }) => {
      const fails = [];
      const found = [];
      for (const [action, label] of actions) {
        const b = document.querySelector(`.toast-action[data-action="${action}"]`);
        if (only && !b?.checkVisibility()) continue;
        if (!b || !b.checkVisibility()) {
          fails.push(`${action} not shown`);
          continue;
        }
        const text = (b.textContent ?? '').trim();
        if (text !== label) fails.push(`${action} label "${text}", expected "${label}"`);
        if (getComputedStyle(b).whiteSpace !== 'nowrap') fails.push(`${action} white-space ${getComputedStyle(b).whiteSpace}, expected nowrap`);
        const r = b.getBoundingClientRect();
        if (r.width < target - eps || r.height < target - eps) fails.push(`${action} ${r.width.toFixed(1)}×${r.height.toFixed(1)} < ${target} px`);
        const t = b.closest('.toast').getBoundingClientRect();
        if (r.left < t.left - eps || r.right > t.right + eps) fails.push(`${action} ${r.left.toFixed(1)}..${r.right.toFixed(1)} outside its toast ${t.left.toFixed(1)}..${t.right.toFixed(1)}`);
        if (t.left < -eps || t.right > innerWidth + eps) fails.push(`toast of ${action} ${t.left.toFixed(1)}..${t.right.toFixed(1)} outside 0..${innerWidth}`);
        found.push(`${Math.round(r.width)} px`);
      }
      return { fails, found };
    };
    const actions = RESET_BUTTONS.map(([a, key]) => [a, L(key)]);
    const m = { fails: [], found: [] };
    const wrapped = { out: [], count: 0 };
    const lines = [];
    for (let turn = 0; turn < (oneLine ? actions.length : 1); turn++) {
      await page.evaluate(() => {
        // Hold the toasts while measuring (they close after 8 s).
        for (const t of document.querySelectorAll('.toast')) t.dispatchEvent(new PointerEvent('pointerenter'));
      });
      await settle(page);
      const w = await page.evaluate(wrappedText, { sel, eps: EPS });
      wrapped.out.push(...w.out);
      wrapped.count += w.count;
      await linuxText(page);
      const r = await page.evaluate(measureReset, { actions, target, eps: EPS, only: oneLine });
      lines.push(await page.locator('#ui > .toasts > .toast').count());
      m.fails.push(...r.fails);
      m.found.push(...r.found);
      if (!oneLine || turn === actions.length - 1) break;
      // Close the shown notice; the waiting one takes the line.
      const shown = await page.evaluate((s) => [...document.querySelectorAll(s)].find((b) => b.checkVisibility())?.dataset.action ?? null, sel);
      await page.locator('#ui > .toasts > .toast', { has: page.locator(`[data-action="${shown}"]`) }).locator('.toast-close').click();
      await page.waitForFunction((a) => !document.querySelector(`.toast-action[data-action="${a}"]`), shown);
      await page.locator(sel).first().waitFor();
    }
    if (m.found.length < actions.length) m.fails.push(`${m.found.length}/${actions.length} reset buttons shown`);
    const fails = [...m.fails, ...wrapped.out];
    results.push({ viewport: size, screen: 'Toast hết Cao: nút Đặt lại một dòng', pass: fails.length === 0, detail: `${wrapped.count} nút một dòng (${m.found.join(', ')}); ≥ ${target} px; toast hiện mỗi lượt: ${lines.join(', ')}`, fails });
  } finally {
    await context.close();
  }
}


/** A phone context (touch, mobile viewport) at `viewport` with a frozen clock and QUIET_SETTINGS. */
async function phoneContext(browser, viewport) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await context.addInitScript(
    ({ now, settings }) => {
      Date.now = () => now;
      localStorage.setItem('cst3d:settings', JSON.stringify(settings));
    },
    { now: FIXED_NOW, settings: QUIET_SETTINGS },
  );
  return context;
}

/** #78: phone landscape sizes; 640×360 and 568×320 also take the full-width phone panel (max-width: 640px). */
const LANDSCAPE = [
  { width: 844, height: 390 },
  { width: 640, height: 360 },
  { width: 740, height: 360 },
  { width: 667, height: 375 },
  { width: 568, height: 320 },
];
/** Panels measured in landscape: the longest list (Kho, with its Nhập hàng foot), Việc, Nâng cấp and (#131, Giá từng món steppers) Menu. */
const LANDSCAPE_PANELS = [
  ['inventory', 'Kho'],
  ['tasks', 'Việc'],
  ['upgrades', 'Nâng cấp'],
  ['menu', 'Menu'],
];
/** Smallest .panel-body height in landscape, CSS px: room for 4–5 list rows (#78). */
const PANEL_BODY_MIN = 200;

/**
 * #78: in phone landscape each panel's body is at least PANEL_BODY_MIN tall,
 * its head and Đóng are inside the viewport and on top (elementFromPoint),
 * and in Kho the Nhập hàng button is on screen and on top without scrolling.
 * Each panel is closed with Đóng before the next opens from the dock.
 */
async function checkLandscapePanels(browser, viewport, results) {
  const size = `${viewport.width}×${viewport.height}`;
  const context = await phoneContext(browser, viewport);
  try {
    const page = await context.newPage();
    await startDayOne(page);
    await settle(page);
    const hud = await page.evaluate(narrowHudDock, { eps: EPS });
    results.push({ viewport: size, screen: 'Ngang: chữ dưới Điều khiển, chữ dock', pass: hud.fails.length === 0, detail: `${hud.texts} chữ HUD, ${hud.words} từ dock`, fails: hud.fails });
    for (const [id, title] of LANDSCAPE_PANELS) {
      await openPanel(page, id);
      await settle(page);
      const m = await page.evaluate(
        ({ id, min, eps }) => {
          const fails = [];
          const panel = document.querySelector('#ui > .panel:not([hidden])');
          const body = panel.querySelector('.panel-body');
          const head = panel.querySelector('.panel-head');
          const close = head.querySelector('button');
          const p = panel.getBoundingClientRect();
          const inside = (r) => r.top >= -eps && r.left >= -eps && r.bottom <= innerHeight + eps && r.right <= innerWidth + eps;
          const onTop = (el) => {
            const r = el.getBoundingClientRect();
            const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            return hit !== null && (hit === el || el.contains(hit));
          };
          if (body.clientHeight < min) fails.push(`.panel-body ${body.clientHeight} px tall, at least ${min}`);
          if (!inside(p)) fails.push(`panel ${p.left.toFixed(1)},${p.top.toFixed(1)}..${p.right.toFixed(1)},${p.bottom.toFixed(1)} outside the viewport`);
          if (!inside(head.getBoundingClientRect())) fails.push('panel head outside the viewport');
          if (!onTop(close)) fails.push('Đóng is covered');
          if (!onTop(head.querySelector('h2'))) fails.push('panel title is covered');
          // UX-512: wider than 640 px the side panel leaves the dock in sight, so another panel opens without Đóng.
          // Thêm (#162) is drawn on a phone held upright only.
          if (innerWidth > 640) for (const b of document.querySelectorAll('.dock .dock-btn')) if (b.checkVisibility() && !onTop(b)) fails.push(`dock button ${b.dataset.panel} is covered`);
          // Over the HUD and the dock by DOM order only: a z-index would also lift it over the report, toasts and screens that follow it.
          if (getComputedStyle(panel).zIndex !== 'auto') fails.push(`panel z-index ${getComputedStyle(panel).zIndex}, expected auto`);
          // #131: the Giá từng món rows (− price + on a second line) never push the body sideways.
          if (id === 'menu') {
            if (body.scrollWidth > body.clientWidth + eps) fails.push(`.panel-body scrollWidth ${body.scrollWidth} > clientWidth ${body.clientWidth}`);
            if (!body.querySelector('[data-list="item-prices"] li:not([hidden])')) fails.push('no Giá từng món row shown');
            for (const el of body.querySelectorAll('[data-list="item-prices"] li:not([hidden]) :is(.item-meta, .stepper)')) {
              const r = el.getBoundingClientRect();
              if (r.right > body.getBoundingClientRect().right + eps) fails.push(`${el.className} of ${el.closest('li').dataset.priceItem} ends at ${r.right.toFixed(1)}, past the body`);
            }
          }
          let buy = null;
          if (id === 'inventory') {
            const b = body.querySelector('[data-action="buy"]');
            const r = b?.getBoundingClientRect();
            if (!b || !inside(r) || r.bottom > body.getBoundingClientRect().bottom + eps) fails.push('Nhập hàng not on screen without scrolling');
            else if (!onTop(b)) fails.push('Nhập hàng is covered');
            else buy = Math.round(r.top);
          }
          // Room the list scrolls in: the body minus a sticky foot (Kho, Việc).
          const foot = body.querySelector('.panel-foot');
          const stuck = foot && getComputedStyle(foot).position === 'sticky' ? foot.getBoundingClientRect().height : 0;
          return { fails, panel: Math.round(p.height), body: body.clientHeight, content: body.scrollHeight, free: Math.round(body.clientHeight - stuck), buy };
        },
        { id, min: PANEL_BODY_MIN, eps: EPS },
      );
      m.fails.push(...(await page.evaluate(textFaults, { root: PANEL_FRAME.text, eps: TEXT_EPS })).out);
      const buy = m.buy === null ? '' : `; Nhập hàng ở y ${m.buy}`;
      results.push({ viewport: size, screen: `Ngang: ${title}`, pass: m.fails.length === 0, detail: `bảng cao ${m.panel} px; thân ${m.body} / ${m.content} px, cuộn ${m.free} px${buy}`, fails: m.fails });
      await page.locator('#ui > .panel:not([hidden]) .panel-head button').click();
      await page.locator('#ui > .panel').waitFor({ state: 'hidden' });
    }
  } finally {
    await context.close();
  }
}

/** #81: narrow phones: 320 (the issue), 360 and 375 (the two steps of the packed HUD) and 480 (dock cells under 640 px). */
const NARROW = [
  { width: 320, height: 568 },
  { width: 360, height: 740 },
  { width: 375, height: 667 },
  { width: 480, height: 854 },
];

/**
 * Runs in the page (#81). Every shown leaf text of the HUD outside Điều
 * khiển must not overlap the .hud-controls box, and no dock label may break
 * inside a word: each word's Range must lie on one line, inside its button.
 */
function narrowHudDock({ eps }) {
  const fails = [];
  const controls = document.querySelector('.hud-controls').getBoundingClientRect();
  const hits = (a, b) => a.left < b.right - eps && b.left < a.right - eps && a.top < b.bottom - eps && b.top < a.bottom - eps;
  const walker = document.createTreeWalker(document.querySelector('.hud'), NodeFilter.SHOW_TEXT);
  let texts = 0;
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement;
    // .sr-only words (the value names read by screen readers) are clipped to 1 px: never drawn, so never under anything.
    if (!n.textContent.trim() || el.closest('.hud-controls, .hud-menu, .phases, .sr-only') || !el.checkVisibility({ visibilityProperty: true })) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    for (const r of range.getClientRects()) {
      if (r.width <= 1 || r.height <= 1) continue;
      texts++;
      if (hits(r, controls)) fails.push(`"${n.textContent.trim()}" ${r.left.toFixed(1)}..${r.right.toFixed(1)} under Điều khiển ${controls.left.toFixed(1)}..`);
    }
  }
  const labels = [];
  for (const btn of document.querySelectorAll('.dock .dock-btn')) {
    if (!btn.checkVisibility()) continue;
    const b = btn.getBoundingClientRect();
    const tw = document.createTreeWalker(btn, NodeFilter.SHOW_TEXT);
    for (let n = tw.nextNode(); n; n = tw.nextNode()) {
      const el = n.parentElement;
      if (!el.checkVisibility({ visibilityProperty: true }) || getComputedStyle(el).position === 'absolute') continue;
      for (const m of n.textContent.matchAll(/\S+/g)) {
        const range = document.createRange();
        range.setStart(n, m.index);
        range.setEnd(n, m.index + m[0].length);
        const rects = [...range.getClientRects()].filter((r) => r.width > 0);
        if (rects.length === 0) continue;
        labels.push(m[0]);
        if (new Set(rects.map((r) => Math.round(r.top))).size > 1) fails.push(`dock word "${m[0]}" breaks across lines`);
        for (const r of rects) if (r.left < b.left - eps || r.right > b.right + eps) fails.push(`dock word "${m[0]}" ${r.left.toFixed(1)}..${r.right.toFixed(1)} outside its button ${b.left.toFixed(1)}..${b.right.toFixed(1)}`);
      }
    }
  }
  return { fails, texts, words: labels.length };
}

/**
 * #81 at each NARROW size: the HUD check (three clusters inside the viewport, no
 * overlap, content inside each frame, buttons ≥ 44 px) before and while
 * open, no HUD text under Điều khiển, and no dock word broken.
 */
async function checkNarrow(browser, viewport, results) {
  const size = `${viewport.width}×${viewport.height}`;
  const context = await phoneContext(browser, viewport);
  try {
    const page = await context.newPage();
    await startDayOne(page);
    const steps = [['chuẩn bị', null], ['mở cửa', async () => {
      await openShop(page);
      await setSpeed4(page);
    }]];
    for (const [phase, go] of steps) {
      await go?.();
      await checkHud(page, results, size, `HUD hẹp: ${phase}`, hudRows(viewport));
      await settle(page);
      const m = await page.evaluate(narrowHudDock, { eps: EPS });
      results.push({ viewport: size, screen: `HUD hẹp: ${phase}, chữ dưới Điều khiển, chữ dock`, pass: m.fails.length === 0, detail: `${m.texts} chữ HUD, ${m.words} từ dock`, fails: m.fails });
    }
  } finally {
    await context.close();
  }
}

/**
 * #162: phones held upright. At each size the status bar must be one row
 * and, with the rail, take at most RAIL_SHARE_MAX of the height while the
 * shop is open (the issue's acceptance at 360×640, 390×844 and 412×915;
 * 320×640 adds the one-row check at the narrowest width).
 */
const RAIL_VIEWPORTS = [
  { width: 320, height: 640 },
  { width: 360, height: 640 },
  { width: 390, height: 844 },
  { width: 412, height: 915 },
];
/** #162: the most of the viewport height the status bar plus the rail may take while open. */
const RAIL_SHARE_MAX = 0.25;
/** #162: height of the status bar and of a one-line notice, CSS px (ui.css --size-top-bar, --size-notice). */
const TOP_BAR_H = 52;
const NOTICE_H = 40;
/** #162: panels the Thêm sheet must hold (Đánh giá joins them once a day has ended). */
const MORE_PANELS = ['marketing', 'upgrades', 'styles'];

/**
 * Runs in the page (#162): the status bar is one row TOP_BAR_H high with
 * the three clusters inside it; the rail is one row of five targets ≥ 44 px
 * ending with Thêm and its sheet is closed; the bar and the rail take at
 * most `shareMax` of the height; each notice is one line, at most NOTICE_H
 * high (an open one shows its detail instead), over the rail and over an
 * open panel's foot, and never on the serve hint.
 */
function railProbe({ eps, shareMax, barH, noticeH }) {
  const fails = [];
  const box = (el) => el.getBoundingClientRect();
  const hits = (a, b) => a.left < b.right - eps && b.left < a.right - eps && a.top < b.bottom - eps && b.top < a.bottom - eps;
  const target = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--size-target')) || 44;
  const hud = document.querySelector('.hud');
  const clusters = [...hud.querySelectorAll(':scope > .hud-cluster')].map((c) => [c.dataset.cluster, box(c)]);
  const barTop = Math.min(...clusters.map(([, r]) => r.top));
  const barBottom = Math.max(...clusters.map(([, r]) => r.bottom));
  if (barBottom - barTop > barH + eps) fails.push(`status bar ${(barBottom - barTop).toFixed(1)} px tall, at most ${barH} (one row)`);
  for (const [name, r] of clusters) if (r.left < -eps || r.right > innerWidth + eps) fails.push(`${name} ${r.left.toFixed(1)}..${r.right.toFixed(1)} outside 0..${innerWidth}`);
  const dock = document.querySelector('nav.dock');
  const rail = box(dock);
  const tabs = [...dock.querySelectorAll(':scope > .dock-btn')].filter((b) => b.checkVisibility());
  if (tabs.length !== 5) fails.push(`rail has ${tabs.length} tabs, expected 5`);
  if (tabs.at(-1)?.dataset.action !== 'dock-more') fails.push('the last tab is not Thêm');
  if (new Set(tabs.map((b) => Math.round(box(b).top))).size > 1) fails.push('rail tabs in more than one row');
  for (const b of tabs) {
    const r = box(b);
    if (r.width < target - eps || r.height < target - eps) fails.push(`tab ${b.dataset.panel ?? b.dataset.action} ${r.width.toFixed(1)}×${r.height.toFixed(1)} < ${target} px`);
  }
  if (document.querySelector('.dock-more')?.checkVisibility()) fails.push('Thêm sheet open without a press');
  const share = (barBottom + (innerHeight - rail.top)) / innerHeight;
  if (share > shareMax + 1e-9) fails.push(`status bar + rail ${(share * 100).toFixed(1)} % of the height, at most ${shareMax * 100} %`);
  const hint = document.querySelector('#ui > .serve-hint');
  const hintBox = hint?.checkVisibility() ? box(hint) : null;
  const foot = document.querySelector('#ui > .panel:not([hidden]) .panel-foot');
  const footBox = foot?.checkVisibility() ? box(foot) : null;
  const notices = [...document.querySelectorAll('#ui > .toasts > .toast')].filter((t) => t.checkVisibility());
  for (const t of notices) {
    const r = box(t);
    const title = t.querySelector('.toast-title');
    // An open notice (⌄ or an error) shows its detail under the title: taller on purpose.
    const open = t.classList.contains('is-open');
    if (!open && r.height > noticeH + eps) fails.push(`notice ${r.height.toFixed(1)} px tall, at most ${noticeH}`);
    if (!open && title && title.getClientRects().length > 1) fails.push('notice title wraps');
    const text = t.querySelector('.toast-text');
    if (open && text && !(text.checkVisibility() && box(text).width > 1 && box(text).height > 1)) fails.push('open notice hides its detail');
    if (open && text && box(text).right > r.right + eps) fails.push('open notice detail runs out of the line');
    if (r.bottom > rail.top + eps) fails.push(`notice bottom ${r.bottom.toFixed(1)} under the rail top ${rail.top.toFixed(1)}`);
    if (footBox && hits(r, footBox)) fails.push(`notice ${r.top.toFixed(1)}..${r.bottom.toFixed(1)} on the panel foot ${footBox.top.toFixed(1)}..${footBox.bottom.toFixed(1)}`);
    if (hintBox && hits(r, hintBox)) fails.push('notice on the serve hint');
  }
  return {
    fails,
    detail: `thanh ${Math.round(barBottom - barTop)} px, rail ${Math.round(rail.height)} px, chiếm ${(share * 100).toFixed(1)} %; ${tabs.length} tab ${tabs.map((b) => `${Math.round(box(b).width)}×${Math.round(box(b).height)}`).join(' ')}; ${notices.length} thông báo${footBox ? ', chân bảng' : ''}${hintBox ? ', serve hint' : ''}`,
  };
}

/** Runs in the page (#162): the open Thêm sheet holds `want` panels, each a target ≥ 44 px above the rail and inside the viewport. */
function moreSheetProbe({ eps, want }) {
  const fails = [];
  const target = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--size-target')) || 44;
  const sheet = document.querySelector('.dock-more');
  const rail = document.querySelector('nav.dock').getBoundingClientRect();
  if (!sheet?.checkVisibility()) return { fails: ['Thêm sheet not shown'], detail: '' };
  const buttons = [...sheet.querySelectorAll('[data-panel]')].filter((b) => b.checkVisibility());
  const ids = buttons.map((b) => b.dataset.panel);
  for (const id of want) if (!ids.includes(id)) fails.push(`sheet lacks ${id}`);
  for (const b of buttons) {
    const r = b.getBoundingClientRect();
    if (r.width < target - eps || r.height < target - eps) fails.push(`sheet ${b.dataset.panel} ${r.width.toFixed(1)}×${r.height.toFixed(1)} < ${target} px`);
    if (r.bottom > rail.top + eps || r.left < -eps || r.right > innerWidth + eps || r.top < -eps) fails.push(`sheet ${b.dataset.panel} outside the band over the rail`);
  }
  if (document.querySelector('.dock [data-action="dock-more"]')?.getAttribute('aria-expanded') !== 'true') fails.push('Thêm not aria-expanded');
  return { fails, detail: `${ids.join(', ')}` };
}

/**
 * #162 at each RAIL_VIEWPORTS size: before opening, Kho with a "Đã nhập"
 * notice (notice over the rail and the panel foot); then Thêm's sheet and a
 * panel from it; then the shop open at 4x (one-row bar, share of the
 * height, notices, serve hint).
 */
async function checkRail(browser, viewport, results) {
  const size = `${viewport.width}×${viewport.height}`;
  const context = await phoneContext(browser, viewport);
  const push = (screen, m) => results.push({ viewport: size, screen, pass: m.fails.length === 0, detail: m.detail, fails: m.fails });
  const probe = (page) => page.evaluate(railProbe, { eps: EPS, shareMax: RAIL_SHARE_MAX, barH: TOP_BAR_H, noticeH: NOTICE_H });
  try {
    const page = await context.newPage();
    await startDayOne(page);
    await openPanel(page, 'inventory');
    await page.locator('#ui > .panel:not([hidden]) [data-action="suggest"]').click();
    await page.locator('#ui > .panel:not([hidden]) [data-action="buy"]').click();
    await page.locator('#ui > .toasts > .toast').first().waitFor();
    // Hold the notice (it closes after 4 s) for the two probes.
    await page.evaluate(() => document.querySelectorAll('#ui > .toasts > .toast').forEach((t) => t.dispatchEvent(new PointerEvent('pointerenter'))));
    await settle(page);
    push('Rail: Kho và thông báo', await probe(page));
    // The buy notice has a detail ("−… · Còn …"): ⌄ shows it under the title.
    const more = page.locator('#ui > .toasts > .toast .toast-more:not([hidden])').first();
    if (await more.count()) {
      await more.click();
      await settle(page);
      const m = await probe(page);
      if (!(await page.locator('#ui > .toasts > .toast.is-open').count())) m.fails.push('⌄ did not open the notice');
      push('Rail: thông báo mở chi tiết', m);
    } else push('Rail: thông báo mở chi tiết', { fails: ['the buy notice has no ⌄'], detail: '' });
    await page.keyboard.press('Escape');
    await page.locator('#ui > .panel').waitFor({ state: 'hidden' });

    await page.locator('.dock [data-action="dock-more"]').click();
    await settle(page);
    const sheet = await page.evaluate(moreSheetProbe, { eps: EPS, want: MORE_PANELS });
    await page.locator('.dock-more [data-panel="marketing"]').click();
    await page.locator('.dock [data-panel="marketing"][aria-pressed="true"]').waitFor({ state: 'attached' });
    if (await page.locator('.dock-more').isVisible()) sheet.fails.push('sheet still open after picking Marketing');
    if (!(await page.locator('.dock [data-action="dock-more"].is-current').count())) sheet.fails.push('Thêm not marked while Marketing is open');
    push('Rail: Thêm', sheet);
    await page.keyboard.press('Escape');
    await page.locator('#ui > .panel').waitFor({ state: 'hidden' });

    await openShop(page);
    await setSpeed4(page);
    // The notice stays up until the first guest is in line and the serve hint shows: neither may lie on the other.
    await page.evaluate(() => document.querySelectorAll('#ui > .toasts > .toast').forEach((t) => t.dispatchEvent(new PointerEvent('pointerenter'))));
    await page.locator('#ui > .serve-hint').waitFor({ timeout: 20_000 });
    await settle(page);
    await hudSettled(page);
    push('Rail: mở cửa', await probe(page));
  } finally {
    await context.close();
  }
}

/** #160: the phone where the walkout count and the serve hint met. */
const WALKOUT_PHONE = { width: 390, height: 844 };
/** #160: real seconds to wait at 4x for the second day-1 walkout. */
const WALKOUT_WAIT_MS = 150_000;

/**
 * #160 at 390×844: day 1 open at 4x with nobody served until the second
 * walkout. While the serve hint shows, the count is part of it ("· 2 đã
 * bỏ đi") and the walkout box is hidden; the two boxes never overlap.
 */
async function checkWalkoutHint(browser, results) {
  const size = `${WALKOUT_PHONE.width}×${WALKOUT_PHONE.height}`;
  const context = await phoneContext(browser, WALKOUT_PHONE);
  try {
    const page = await context.newPage();
    await startDayOne(page);
    await openShop(page);
    await setSpeed4(page);
    await page.waitForFunction(() => {
      const hint = document.querySelector('#ui > .serve-hint');
      return document.querySelector('#ui > .walkout-count:not([hidden])') || (hint?.checkVisibility() && hint.querySelector('.serve-hint-walkouts:not([hidden])'));
    }, null, { timeout: WALKOUT_WAIT_MS });
    // A hint that shows within the next seconds (the next one in line) is measured too.
    await page.waitForFunction(() => document.querySelector('#ui > .serve-hint')?.checkVisibility(), null, { timeout: 20_000 }).catch(() => {});
    await linuxText(page);
    const m = await page.evaluate(({ eps }) => {
      const fails = [];
      const hint = document.querySelector('#ui > .serve-hint');
      const count = document.querySelector('#ui > .walkout-count');
      const shown = (el) => el?.checkVisibility() && el.getBoundingClientRect().width > 1;
      const a = shown(hint) ? hint.getBoundingClientRect() : null;
      const b = shown(count) ? count.getBoundingClientRect() : null;
      if (a && b && a.left < b.right - eps && b.left < a.right - eps && a.top < b.bottom - eps && b.top < a.bottom - eps) fails.push(`walkout count ${b.left.toFixed(0)},${b.top.toFixed(0)} ${b.width.toFixed(0)}×${b.height.toFixed(0)} on the serve hint ${a.left.toFixed(0)},${a.top.toFixed(0)} ${a.width.toFixed(0)}×${a.height.toFixed(0)}`);
      if (a && b) fails.push('serve hint and walkout count shown together');
      if (a && (a.left < -eps || a.right > innerWidth + eps)) fails.push(`serve hint ${a.left.toFixed(0)}..${a.right.toFixed(0)} outside 0..${innerWidth}`);
      return { fails, text: a ? hint.textContent : count?.textContent ?? '', both: Boolean(a), width: (a ?? b)?.width ?? 0 };
    }, { eps: EPS });
    if (m.both && !LR('hud.serveHint.walkedOut', { n: '\\d+' }).test(m.text)) m.fails.push(`serve hint "${m.text}" has no walkout count`);
    results.push({ viewport: size, screen: '#160: serve hint và số khách bỏ đi', pass: m.fails.length === 0, detail: `"${m.text}", rộng ${m.width.toFixed(1)} px`, fails: m.fails });
  } finally {
    await context.close();
  }
}

/** #202: touch screens where no key hint may show, and a computer where each one must. */
const KEY_HINT_SCREENS = [
  { width: 390, height: 844, touch: true },
  { width: 768, height: 1024, touch: true },
  { width: 1280, height: 800, touch: false },
];

/**
 * #202: the touch block of ui.css against the real cascade. On the Main Menu,
 * Cài đặt and Tạm dừng every keyHint() element and every <kbd> is hidden on a
 * touch screen and shown with a mouse (Phím tắt opened first).
 */
async function checkKeyHints(browser, { touch, ...viewport }, results) {
  const size = `${viewport.width}×${viewport.height}`;
  const context = touch ? await phoneContext(browser, viewport) : await browser.newContext({ viewport });
  if (!touch) await context.addInitScript(({ settings }) => localStorage.setItem('cst3d:settings', JSON.stringify(settings)), { settings: QUIET_SETTINGS });
  try {
    const page = await context.newPage();
    const check = async (screen, root) => {
      await page.locator(root).waitFor();
      await linuxText(page);
      const m = await page.evaluate((root) => {
        const hints = [...document.querySelector(root).querySelectorAll('.key-hint, kbd')];
        const name = (el) => (el.textContent ?? '').trim().slice(0, 40);
        return { shown: hints.filter((el) => el.checkVisibility()).map(name), hidden: hints.filter((el) => !el.checkVisibility()).map(name) };
      }, root);
      const wrong = touch ? m.shown : m.hidden;
      const fails = wrong.map((text) => `"${text}" ${touch ? 'shows on a touch screen' : 'is hidden with a mouse'}`);
      if (m.shown.length + m.hidden.length === 0) fails.push(`no key hint under ${root}`);
      results.push({ viewport: size, screen: `#202: gợi ý phím, ${screen}`, pass: fails.length === 0, detail: `${touch ? 'cảm ứng' : 'chuột'}: ${m.shown.length} hiện, ${m.hidden.length} ẩn`, fails });
    };
    await page.goto(URL_BASE);
    await page.locator('#boot').waitFor({ state: 'detached' });
    await check('Main Menu', '.ui-screen:not([hidden]) .w-menu');
    await page.locator(menuButton('settings')).click();
    // Open Phím tắt: a shut <details> hides its rows by itself.
    await page.locator('.settings-sheet .key-hint details').evaluate((d) => void (d.open = true));
    await check('Cài đặt', '.ui-screen:not([hidden]) .settings-sheet');
    await startDayOne(page);
    await page.locator('.hud [data-action="pause"]').click();
    await check('Tạm dừng', '.ui-screen:not([hidden]) .w-pause');
    await shot(page, `pause-keys-${viewport.width}`);
  } finally {
    await context.close();
  }
}

/** #77: the phone the pinch runs on. */
const PINCH_PHONE = { width: 390, height: 844 };

/**
 * #77 at 390×844 with touch: a two-finger pinch-out in the middle of the 3D
 * view (2 × 120 px over 15 moves, by CDP as in the issue) must leave
 * visualViewport.scale at 1 (the camera zooms, not the page), and #scene
 * must have touch-action: none. #138: the same pinch starting on the dock and
 * on the HUD leaves the scale at 1 too.
 */
async function checkPinch(browser, results) {
  const size = `${PINCH_PHONE.width}×${PINCH_PHONE.height}`;
  const context = await phoneContext(browser, PINCH_PHONE);
  try {
    const page = await context.newPage();
    await startDayOne(page);
    await settle(page);
    const cdp = await context.newCDPSession(page);
    const pinchAt = async (x, y) => {
      const points = (gap) => [
        { x: x - gap, y, id: 0 },
        { x: x + gap, y, id: 1 },
      ];
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(30) });
      for (let i = 1; i <= 15; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(30 + (120 * i) / 15) });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await settle(page);
      return page.evaluate(() => visualViewport.scale);
    };
    const scale = await pinchAt(PINCH_PHONE.width / 2, PINCH_PHONE.height / 2);
    const touchAction = await page.evaluate(() => getComputedStyle(document.getElementById('scene')).touchAction);
    const fails = [];
    if (Math.abs(scale - 1) > 1e-3) fails.push(`visualViewport.scale ${scale.toFixed(2)} after a pinch, expected 1`);
    if (touchAction !== 'none') fails.push(`#scene touch-action ${touchAction}, expected none`);
    results.push({ viewport: size, screen: 'Kẹp hai ngón trên cảnh 3D', pass: fails.length === 0, detail: `scale ${scale.toFixed(2)}; touch-action ${touchAction}`, fails });

    // #138: the same pinch starting on the dock, then on the HUD, leaves the page at 1x too.
    const chrome = [];
    const chromeFails = [];
    for (const [name, sel] of [
      ['dock', '#ui .dock'],
      // The money shows at every width; the day card leaves the phone's bar (#162).
      ['HUD', '#ui .hud [data-stat="money"]'],
    ]) {
      const box = await page.locator(sel).first().boundingBox();
      if (!box) {
        chromeFails.push(`${sel} not shown`);
        continue;
      }
      const s = await pinchAt(PINCH_PHONE.width / 2, box.y + box.height / 2);
      chrome.push(`${name} ${s.toFixed(2)}`);
      if (Math.abs(s - 1) > 1e-3) chromeFails.push(`visualViewport.scale ${s.toFixed(2)} after a pinch on the ${name}, expected 1`);
    }
    const actions = await page.evaluate(() => ['#ui', '#ui .hud', '#ui .dock'].map((sel) => [sel, getComputedStyle(document.querySelector(sel)).touchAction]));
    const want = { '#ui': 'manipulation', '#ui .hud': 'pan-x pan-y', '#ui .dock': 'pan-x pan-y' };
    for (const [sel, value] of actions) if (value !== want[sel]) chromeFails.push(`${sel} touch-action ${value}, expected ${want[sel]}`);
    results.push({
      viewport: size,
      screen: 'Kẹp hai ngón trên dock, HUD',
      pass: chromeFails.length === 0,
      detail: `scale ${chrome.join(', ')}; touch-action ${actions.map(([sel, v]) => `${sel} ${v}`).join(', ')}`,
      fails: chromeFails,
    });
  } finally {
    await context.close();
  }
}

/** #106 #114: widths of the sweeps, 320–1440 px in 10 px steps plus each breakpoint's edge and the issues' 667 and 768. */
const SWEEP_WIDTHS = [...new Set([...Array.from({ length: 113 }, (_, i) => 320 + 10 * i), 359, 389, 641, 667, 689, 768, 1023, 1024, 1279, 1439])].sort((a, b) => a - b);
/** #106: heights of the sweep: a phone held landscape (the max-height: 500px rules) and a tall window. */
const SWEEP_HEIGHTS = [375, 800];

/** Runs in the page (#193): the notice at `sel` inside the viewport, its text whole, clear of the elements `clear`. */
function noticeProbe({ sel, texts, clear, target, eps }) {
  const el = document.querySelector(sel);
  if (!el?.checkVisibility()) return [`${sel} not shown`];
  const fails = [];
  const r = el.getBoundingClientRect();
  if (r.left < -eps || r.right > innerWidth + eps || r.top < -eps || r.bottom > innerHeight + eps) fails.push(`${sel} ${r.left.toFixed(1)},${r.top.toFixed(1)}..${r.right.toFixed(1)},${r.bottom.toFixed(1)} outside ${innerWidth}×${innerHeight}`);
  for (const t of texts) {
    const line = el.querySelector(t);
    if (!line?.checkVisibility()) fails.push(`${t} not shown`);
    else if (line.scrollWidth > line.clientWidth + 1 || line.scrollHeight > line.clientHeight + 1) fails.push(`"${line.textContent}" is cut (${line.scrollWidth}×${line.scrollHeight} in ${line.clientWidth}×${line.clientHeight})`);
  }
  for (const b of el.querySelectorAll('button')) {
    if (!b.checkVisibility()) continue;
    const q = b.getBoundingClientRect();
    if (q.width < target - eps || q.height < target - eps) fails.push(`button "${b.textContent}" ${q.width.toFixed(1)}×${q.height.toFixed(1)} < ${target} px`);
    if (q.left < r.left - eps || q.right > r.right + eps || q.bottom > r.bottom + eps) fails.push(`button "${b.textContent}" leaves the notice`);
  }
  const action = el.querySelector('.btn');
  const lineHeight = parseFloat(getComputedStyle(action).lineHeight) || parseFloat(getComputedStyle(action).fontSize) * 1.25;
  const range = document.createRange();
  range.selectNodeContents(action.lastChild);
  if (range.getBoundingClientRect().height > lineHeight * 1.5) fails.push(`"${action.textContent}" takes two lines`);
  for (const other of document.querySelectorAll(clear)) {
    if (!other.checkVisibility()) continue;
    const o = other.getBoundingClientRect();
    if (Math.min(r.right, o.right) - Math.max(r.left, o.left) > eps && Math.min(r.bottom, o.bottom) - Math.max(r.top, o.top) > eps) fails.push(`${sel} covers ${other.className}`);
  }
  return fails;
}

/** The most the waiting build can say (#265): three notes of 45 characters, the limit of tests/data/player-notes.test.ts. */
const LONGEST_NOTES = [
  {
    version: 'next',
    vi: ['Khách quen ngồi lâu hơn khi quán có thêm hoa.', 'Nhân viên pha chế nhanh hơn vào mỗi buổi sáng', 'Mưa to thì khách vào quán nhiều hơn mọi hôm ạ'],
    en: ['Regular guests stay longer when flowers grow.', 'Your baristas make drinks faster at mornings.', 'More people walk into the shop when it rains.'],
  },
];
if (LONGEST_NOTES.some((n) => [...n.vi, ...n.en].some((line) => line.length !== 45))) throw new Error('LONGEST_NOTES: every line must have 45 characters');

/** The sizes of #265: phones held upright, a phone on its side, a tablet and a desktop. */
const DELIVERY_VIEWPORTS = {
  small: [{ width: 320, height: 640 }, { width: 360, height: 640 }],
  phone: [{ width: 390, height: 844 }],
  landscape: [{ width: 568, height: 320 }, { width: 844, height: 390 }],
  wide: [{ width: 768, height: 1024 }, { width: 1440, height: 900 }, { width: 1920, height: 1080 }],
};
/** Share of the box at the door that no card covers and that lies in the screen (#265). */
const BOX_SEEN = 0.7;

/**
 * Runs in the page (its context has observeThree): the frame of the box in the
 * live scene, and the share of 12 × 12 points of it where the street shows.
 */
function boxProbe() {
  const scene = window.__mediaScene;
  const camera = window.__mediaCamera;
  let box = null;
  scene?.traverse((o) => {
    if (o.name === 'delivery-box') box = o;
  });
  if (!box) return { error: 'no box in the scene' };
  for (let o = box; o; o = o.parent) if (!o.visible) return { error: 'the box is hidden' };
  const at = box.geometry.getAttribute('position');
  const v = box.position.clone();
  const [xs, ys] = [[], []];
  for (let i = 0; i < at.count; i++) {
    v.fromBufferAttribute(at, i).applyMatrix4(box.matrixWorld).project(camera);
    xs.push(((v.x + 1) / 2) * innerWidth);
    ys.push(((1 - v.y) / 2) * innerHeight);
  }
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  let seen = 0;
  const over = new Set();
  for (let i = 0; i < 12; i++) {
    for (let j = 0; j < 12; j++) {
      const el = document.elementFromPoint(x0 + ((i + 0.5) / 12) * (x1 - x0), y0 + ((j + 0.5) / 12) * (y1 - y0));
      // The layer of the menu and of the night has no colour of its own.
      if (el?.matches('#scene, #ui, .ui-screen.is-menu')) seen++;
      else over.add(el ? `${el.tagName.toLowerCase()}.${el.className}` : 'the edge of the screen');
    }
  }
  return { seen: seen / 144, frame: [x0, y0, x1, y1].map(Math.round), over: [...over] };
}

/**
 * #193 #265: "Có hàng mới về" on the Main Menu, in Tạm dừng and Cài đặt, and the
 * card at the end of the day with `lines` notes; `full`: the newer build has no
 * cache. With all three notes also the save that fails and the build that does not come.
 */
async function checkDelivery(browser, viewport, save, results, { lines, full }) {
  const size = `${viewport.width}×${viewport.height}`;
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  await context.addInitScript(observeThree);
  const notes = LONGEST_NOTES.map((n) => ({ ...n, vi: n.vi.slice(0, lines), en: n.en.slice(0, lines) }));
  await context.addInitScript(
    ({ now, save, settings, notes, kept }) => {
      // A Service Worker is active and a newer build waits; nothing is really registered.
      const worker = (state) => Object.assign(new EventTarget(), {
        state,
        postMessage(message, ports) {
          if (message.type === 'NOTES') ports[0].postMessage(notes);
          if (message.type === 'KEPT') ports[0].postMessage(kept);
        },
      });
      const registration = Object.assign(new EventTarget(), { active: worker('activated'), waiting: worker('installed'), installing: null, update: async () => undefined });
      const container = Object.assign(new EventTarget(), { controller: registration.active, register: async () => registration, getRegistration: async () => registration });
      Object.defineProperty(navigator, 'serviceWorker', { value: container, configurable: true });
      Date.now = () => now;
      localStorage.setItem('cst3d:settings', JSON.stringify(settings));
      localStorage.setItem(save.key, save.text);
      globalThis.__storageFails = (on) => {
        globalThis.__setItem ??= Storage.prototype.setItem;
        Storage.prototype.setItem = on
          ? () => {
              throw new DOMException('full', 'QuotaExceededError');
            }
          : globalThis.__setItem;
      };
    },
    { now: FIXED_NOW, save, settings: QUIET_SETTINGS, notes, kept: !full },
  );
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(10_000);
    await page.goto(URL_BASE);
    await page.locator('#scene.is-ready').waitFor({ timeout: 60_000 });
    await linuxText(page);
    const target = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--size-target')) || 44);
    const probe = async (screen, sel, texts, clear) => {
      await linuxText(page);
      const fails = await page.evaluate(noticeProbe, { sel, texts, clear, target, eps: EPS });
      results.push({ viewport: size, screen, pass: fails.length === 0, detail: `nút ≥ ${target} px, chữ đủ`, fails });
      await shot(page, `update-${screen.replace(/[^a-z0-9]+/gi, '-')}-${size}-${LOCALE}-${TEXT_SIZE}`);
    };
    /** The quiet line of `frame`: as it comes in, then with the reason of a failed save. */
    const quiet = async (screen, frame, clear, scroller = frame) => {
      const line = page.locator(`${frame} [data-menu-line="update"]`);
      await line.waitFor();
      await settle(page);
      // The card scrolls on a short screen.
      await line.scrollIntoViewIfNeeded();
      await probe(`Hàng mới: ${screen}`, `${frame} [data-menu-line="update"]`, ['span[aria-live]'], clear);
      await checkScreen(page, results, size, `Hàng mới: ${screen}`, { frame, scrollers: [scroller] });
      if (frame === 'nav.w-menu') return;
      await page.evaluate(() => globalThis.__storageFails(true));
      const said = await line.locator('span[aria-live]').textContent();
      await line.locator('[data-action="update"]').click();
      await page.waitForFunction(({ frame, said }) => document.querySelector(`${frame} [data-menu-line="update"] span[aria-live]`).textContent !== said, { frame, said });
      await page.evaluate(() => globalThis.__storageFails(false));
      await line.scrollIntoViewIfNeeded();
      await probe(`Hàng mới: ${screen}, chưa lưu được`, `${frame} [data-menu-line="update"]`, ['span[aria-live]'], clear);
    };
    /** The box at the door: what the delivery is about must be on the screen. */
    const boxSeen = async (screen) => {
      // On the narrowest phone the card with three notes reaches the top: no room for both.
      if (viewport.width < 360) return;
      // The street has moved to its place, and the scene after it.
      await settle(page);
      let r = await page.evaluate(boxProbe);
      for (let i = 0, last = ''; i < 50 && String(r.frame) !== last; i++) {
        last = String(r.frame);
        await page.waitForTimeout(100);
        await settle(page);
        r = await page.evaluate(boxProbe);
      }
      const fails = r.error ? [r.error] : r.seen < BOX_SEEN ? [`${Math.round(r.seen * 100)} % of the box ${r.frame.join(',')} shows, under ${r.over.join(', ')}`] : [];
      results.push({ viewport: size, screen: `${screen}: thùng hàng`, pass: fails.length === 0, detail: `thấy ${Math.round((r.seen ?? 0) * 100)} %, cần ≥ ${BOX_SEEN * 100} %`, fails });
    };
    /** A phone on its side with a notch: the card moves in from it, the street does not. */
    const boxByNotch = async (screen) => {
      if (viewport.width !== 844) return;
      const notch = (px) => page.evaluate((px) => ['--safe-left', '--safe-right'].forEach((k) => (px ? document.getElementById('ui').style.setProperty(k, px) : document.getElementById('ui').style.removeProperty(k))), px);
      await notch('47px');
      await boxSeen(`${screen}, có tai thỏ`);
      await notch(null);
      await settle(page);
    };
    /** The page after the reload draws the street where this one left it: the same rules under is-dawn (index.html). */
    const streetStays = async (screen) => {
      const door = () => page.evaluate(() => Object.values(document.getElementById('street-door').getBoundingClientRect().toJSON()).slice(0, 4));
      const swap = (from, to) => page.evaluate(([from, to]) => document.getElementById('street').classList.replace(from, to), [from, to]);
      const here = await door();
      await swap('has-box', 'is-dawn');
      await settle(page);
      const there = await door();
      await swap('is-dawn', 'has-box');
      await settle(page);
      const off = Math.max(...here.map((v, i) => Math.abs(v - there[i])));
      results.push({ viewport: size, screen: `${screen}: phố sau khi tải lại`, pass: off < EPS, detail: `lệch ${off.toFixed(1)} px`, fails: off < EPS ? [] : [`the door of the street moves ${off.toFixed(1)} px over the reload`] });
    };
    // The game asks for a newer build once it is idle; a day that ends before that has no card.
    await page.locator('nav.w-menu [data-menu-line="update"]').waitFor();
    if (lines === 3) {
      const before = await page.locator('nav.w-menu .menu-list').boundingBox();
      const button = await page.locator('nav.w-menu [data-action="update"]').boundingBox();
      const low = button.y < 0 || button.y + button.height > viewport.height;
      results.push({ viewport: size, screen: 'Hàng mới: menu, thấy ngay không cần cuộn', pass: !low, detail: `nút y=${Math.round(button.y)}–${Math.round(button.y + button.height)}`, fails: low ? [`"Nhận hàng" at y=${Math.round(button.y)}–${Math.round(button.y + button.height)} on a ${viewport.height} px screen`] : [] });
      await quiet('menu', 'nav.w-menu', '.w-menu .menu-list .btn, .w-menu .menu-foot');
      await page.locator('.ui-screen.is-menu:has(> .w-menu)').evaluate((el) => (el.scrollTop = 0));
      await boxSeen('Hàng mới: menu');
      await boxByNotch('Hàng mới: menu');
      await checkMenuTaps(page, results, size, 'Hàng mới: menu');
      const after = await page.locator('nav.w-menu .menu-list').boundingBox();
      const moved = Math.max(...['x', 'y'].map((k) => Math.abs(after[k] - before[k])));
      results.push({ viewport: size, screen: 'Hàng mới: menu, thẻ đứng yên', pass: moved < EPS, detail: `lệch ${moved.toFixed(1)} px`, fails: moved < EPS ? [] : [`the buttons moved ${moved.toFixed(1)} px`] });
    }
    await page.locator(menuButton('continue')).click();
    await inShop(page);
    // The shop says it only at the end of a day (#265).
    await page.locator('.rpt-layer:not([hidden]) [data-action="next-day"]').click();
    const card = page.locator('.w-delivery:visible');
    /** The card stands at its place, all of it reachable. */
    const night = async (screen) => {
      await card.waitFor();
      await card.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
      await settle(page);
      const fails = await page.evaluate(({ target, eps }) => {
        const fails = [];
        const card = document.querySelector('.w-delivery');
        const r = card.getBoundingClientRect();
        if (r.left < -eps || r.right > innerWidth + eps || r.top < -eps || r.bottom > innerHeight + eps) fails.push(`the card ${r.left.toFixed(1)},${r.top.toFixed(1)}..${r.right.toFixed(1)},${r.bottom.toFixed(1)} outside ${innerWidth}×${innerHeight}`);
        for (const b of card.querySelectorAll('button')) {
          if (!b.checkVisibility()) continue;
          b.scrollIntoView({ block: 'nearest' });
          const q = b.getBoundingClientRect();
          const min = b.matches('.btn-primary') ? 58 : target;
          if (q.height < min - eps) fails.push(`"${b.textContent}" ${q.height.toFixed(1)} < ${min} px`);
          if (!b.contains(document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2))) fails.push(`a tap on "${b.textContent}" does not reach it`);
        }
        if (document.querySelector('.hud')?.checkVisibility({ visibilityProperty: true, opacityProperty: true })) fails.push('the HUD shows at night');
        return fails;
      }, { target, eps: EPS });
      results.push({ viewport: size, screen, pass: fails.length === 0, detail: `nút ≥ 58 và ${target} px, thẻ trong màn`, fails });
      await checkScreen(page, results, size, screen, { frame: '.w-delivery', scrollers: ['.w-delivery'] });
      await boxSeen(screen);
      await boxByNotch(screen);
      await streetStays(screen);
      await shot(page, `update-${screen.replace(/[^a-z0-9]+/gi, '-')}-${size}-${LOCALE}-${TEXT_SIZE}`);
    };
    await night(`Màn đêm: ${lines} ghi chú${full ? ', máy sắp đầy' : ''}`);
    const shown = await card.locator('li').allTextContents();
    if (shown.join('\n') !== notes[0][LOCALE].join('\n')) throw new Error(`the card says ${JSON.stringify(shown)}, not the notes`);
    if (lines < 3) return;
    // The next visit to this night: the failed save, then a site that does not answer.
    const take = card.locator('[data-action="update"]');
    await page.evaluate(() => globalThis.__storageFails(true));
    await take.click();
    await card.locator('[role="alert"]').waitFor();
    await night('Màn đêm: chưa lưu được');
    await page.evaluate(() => globalThis.__storageFails(false));
    await page.route('**/*', (route) => (route.request().method() === 'HEAD' ? route.abort() : route.continue()));
    await take.click();
    await page.waitForFunction(() => document.querySelector('.w-delivery [data-action="update"]').hidden);
    await night('Màn đêm: hàng chưa tới');
    await card.locator('[data-action="update-later"]').click();
    await page.unroute('**/*');
    await inShop(page);
    await page.locator('.hud [data-action="pause"]').click();
    await quiet('Tạm dừng', '.w-pause', '.w-pause .menu-list .btn');
    await page.locator('.w-pause .btn').filter({ hasText: LOCALE === 'vi' ? 'Cài đặt' : 'Settings' }).click();
    await quiet('Cài đặt', '.settings-sheet', '.settings-sheet > .btn-primary, .settings-foot', '.settings-body');
  } finally {
    await context.close();
  }
}

async function runDelivery(browser, viewports, mods, overflow, out) {
  // One tick before the report of day 1: the box comes after it.
  const save = saveText(mods.save, playFirstDay(mods, { shopName: 'Cà Phê Gió Mùa Sài Gòn 1', difficulty: 'easy', seed: FIXED_NOW >>> 0, hires: HIRES }), FIXED_NOW);
  for (const viewport of viewports) {
    const size = `${viewport.width}×${viewport.height}`;
    for (const state of [{ lines: 1, full: false }, { lines: 2, full: true }, { lines: 3, full: true }]) {
      try {
        await checkDelivery(browser, viewport, save, overflow, state);
      } catch (err) {
        out.error(`${size}: ${err.stack ?? err}`);
        overflow.push({ viewport: size, screen: `#265: hàng mới, ${state.lines} ghi chú`, pass: false, detail: 'dừng giữa chừng', fails: [String(err.message ?? err).split('\n')[0]] });
      }
    }
  }
}

/** #239: phones held upright and landscape (the issue's two sizes and the smallest of each), a tablet and a desktop. */
const HIRE_VIEWPORTS = {
  upright: [{ width: 390, height: 844 }, { width: 412, height: 915 }, { width: 430, height: 932 }, { width: 360, height: 640 }, { width: 320, height: 568 }],
  landscape: [{ width: 844, height: 390 }, { width: 568, height: 320 }],
  wide: [{ width: 768, height: 1024 }, { width: 1440, height: 900 }],
};

/** Day 1 at 08:05 on Normal, played alone, with the first four lessons done: the hire tip shows right after Tiếp tục. */
function hireTipSave(mods) {
  const { sim } = mods;
  const state = mods.stateMod.createNewGame(NEW_GAME.shopName, 'normal', FIXED_NOW >>> 0);
  sim.dispatch(state, { type: 'start_day' });
  while (state.minute < 8 * 60 + 5) {
    sim.step(state, 0.5);
    if (state.playerTasks.length > 0) continue;
    const order = state.orders.find((o) => o.status === 'ready') ?? state.orders.find((o) => o.status === 'pending');
    const customer = state.customers.find((c) => c.state === 'queueing');
    if (order) sim.dispatch(state, order.status === 'ready' ? { type: 'deliver', orderId: order.id } : { type: 'brew', orderId: order.id });
    else if (customer) sim.dispatch(state, { type: 'take_order', customerId: customer.id });
  }
  state.events = [];
  return { ...saveText(mods.save, state, FIXED_NOW), also: { 'cst3d:hint:serve': 'order,brew,serve,collect' } };
}

/** Runs in the page (#239): each of `sels` is in the panel's view as it opened, no scroll, and a tap on a button reaches it; no "Tuyển" in view lies under the toast. */
function inPanelView({ sels, eps }) {
  const fails = [];
  const body = document.querySelector('#ui > .panel:not([hidden]) .panel-body');
  const foot = body.querySelector('.panel-foot')?.getBoundingClientRect();
  const view = body.getBoundingClientRect();
  const bottom = Math.min(foot ? foot.top : view.bottom, view.bottom, innerHeight);
  for (const sel of sels) {
    const e = body.querySelector(sel);
    if (!e?.checkVisibility()) {
      fails.push(`${sel} not shown`);
      continue;
    }
    const r = e.getBoundingClientRect();
    if (r.top < view.top - eps || r.bottom > bottom + eps) fails.push(`${sel} ${r.top.toFixed(1)}..${r.bottom.toFixed(1)} outside the view ${view.top.toFixed(1)}..${bottom.toFixed(1)}`);
    else if (e.matches('button') && !e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))) fails.push(`a tap on ${sel} does not reach it`);
  }
  const toast = document.querySelector('#ui > .toasts > .toast')?.getBoundingClientRect();
  for (const e of toast ? body.querySelectorAll('[data-action="hire"]') : []) {
    const r = e.getBoundingClientRect();
    if (r.bottom <= view.top + eps || r.top >= bottom - eps) continue;
    if (r.right > toast.left + eps && r.left < toast.right - eps && r.bottom > toast.top + eps && r.top < toast.bottom - eps) fails.push(`the toast covers ${e.getAttribute('aria-label')}`);
  }
  return fails;
}

/** Runs in the page (#239): a serving hint whose target is at the bottom edge stops above the toast (--hint-floor), as serveHints.ts places it. */
function hintOverToast({ eps }) {
  const toast = document.querySelector('#ui > .toasts > .toast').getBoundingClientRect();
  const hint = document.querySelector('#ui > .serve-hint').cloneNode(true);
  hint.hidden = false;
  hint.firstElementChild.textContent = 'x';
  hint.style.left = `${toast.left + toast.width / 2}px`;
  hint.style.top = 'min(9999px, calc(100% - var(--hint-floor, 0px)))';
  document.querySelector('#ui').append(hint);
  const bottom = hint.getBoundingClientRect().bottom;
  hint.remove();
  return bottom > toast.top + eps ? [`a serving hint at the bottom edge (${bottom.toFixed(1)}) goes under the toast (${toast.top.toFixed(1)})`] : [];
}

/** #239: the day-1 hire tip, the candidates it opens, the toast after the hire and the stock step that opens. */
async function checkDayOneHire(browser, viewport, save, results) {
  const size = `${viewport.width}×${viewport.height}`;
  const { context, page } = await resumeSave(browser, viewport, save, '.toast [data-action="hire-tip"]');
  try {
    await linuxText(page);
    const target = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--size-target')) || 44);
    const add = async (screen, fails) => {
      results.push({ viewport: size, screen, pass: fails.length === 0, detail: `nút ≥ ${target} px, chữ đủ, không cần cuộn`, fails });
      await shot(page, `hire-${results.filter((r) => r.viewport === size).length}-${size}-${LOCALE}-${TEXT_SIZE}`);
    };
    const notice = async (action, clear) => {
      const toast = page.locator('.toast', { has: page.locator(`[data-action="${action}"]`) });
      await toast.waitFor();
      // Hold it while measuring (it closes by itself).
      await toast.dispatchEvent('pointerenter');
      await settle(page);
      const fails = await page.evaluate(noticeProbe, { sel: `.toast:has([data-action="${action}"])`, texts: ['.toast-title'], clear, target, eps: EPS });
      // An open panel lifts the toast over its foot, and covers the shop with its hints on a phone.
      if (await page.locator('#ui > .panel:not([hidden])').count()) return fails;
      return [...fails, ...(await page.evaluate(hintOverToast, { eps: EPS }))];
    };
    await add('Gợi ý thuê Pha chế', await notice('hire-tip', '.hud > .hud-cluster, nav.dock, #ui > .serve-hint'));
    await page.locator('[data-action="hire-tip"]').click();
    await page.locator('#ui > .panel [data-action="hire"]').first().waitFor();
    await settle(page);
    await add('Gợi ý thuê: Ứng viên', await page.evaluate(inPanelView, { sels: ['[data-hint="full-wage"]', '[data-action="hire"]'], eps: EPS }));
    await checkScreen(page, results, size, 'Gợi ý thuê: Ứng viên (tràn)', PANEL_FRAME);
    await page.locator('#ui > .panel [data-action="hire"]').first().click();
    const after = await notice('hire-stock', `nav.dock, ${viewport.width > 640 ? '#ui > .panel' : '#ui > .panel .panel-foot, #ui > .panel .panel-head'}`);
    await add('Gợi ý thuê: vừa tuyển', [...after, ...(await page.evaluate(inPanelView, { sels: ['li[data-staff] .item-title'], eps: EPS }))]);
    await page.locator('[data-action="hire-stock"]').click();
    await page.locator('#ui > .panel [data-action="apply-restock"]').waitFor();
    await settle(page);
    await add('Gợi ý thuê: Nhập gợi ý', await page.evaluate(inPanelView, { sels: ['[data-action="apply-restock"]'], eps: EPS }));
  } finally {
    await context.close();
  }
}

/** checkDayOneHire at each of `viewports`; a size that stops halfway is a failing row. */
async function runDayOneHire(browser, viewports, mods, results, out) {
  const save = hireTipSave(mods);
  for (const viewport of viewports) {
    const size = `${viewport.width}×${viewport.height}`;
    try {
      await checkDayOneHire(browser, viewport, save, results);
    } catch (err) {
      out.error(`${size}: ${err.stack ?? err}`);
      results.push({ viewport: size, screen: '#239: gợi ý thuê Pha chế', pass: false, detail: 'dừng giữa chừng', fails: [String(err.message ?? err).split('\n')[0]] });
    }
  }
}

/**
 * #106: on one page in `phase` (open: speed group or cycling button
 * shown), the window is resized through SWEEP_WIDTHS × SWEEP_HEIGHTS and the
 * HUD check (hudProbe: three clusters inside the viewport, none overlapping
 * another, content inside each frame, buttons ≥ 44 px) runs at each size,
 * with at most hudRows rows. One result row per save; a failing size lists
 * its size in front of each fail.
 */
async function checkHudSweep(page, results, label, phase = 'mở cửa') {
  // One fail line per failing size, all its fails joined; the detail names every failing size.
  const fails = [];
  const bad = [];
  let sizes = 0;
  for (const height of SWEEP_HEIGHTS) {
    for (const width of SWEEP_WIDTHS) {
      await page.setViewportSize({ width, height });
      await settle(page);
      const m = await page.evaluate(hudProbe, { eps: EPS });
      sizes++;
      const f = [...m.fails, ...hudRowFails(m, hudRows({ width })), ...(await page.evaluate(hudValueFails, { minGap: 6 - EPS }))];
      if (f.length === 0) continue;
      bad.push(`${width}×${height}`);
      fails.push(`${width}×${height}: ${f.join('; ')}`);
    }
  }
  const where = bad.length ? `; đỏ ở ${bad.join(', ')}` : '';
  results.push({ viewport: `${SWEEP_WIDTHS[0]}–${SWEEP_WIDTHS.at(-1)} px`, screen: `HUD quét bề ngang: ${phase}${label}`, pass: fails.length === 0, detail: `${sizes} khổ (cao ${SWEEP_HEIGHTS.join(', ')} px)${where}`, fails });
}

/** #106: a new game opened at 4x, then the late-game event-day save before and after opening, each swept. */
async function runHudSweep(browser, lateSave, results) {
  const start = { width: 667, height: 375 };
  const context = await browser.newContext({ viewport: start, deviceScaleFactor: 1 });
  await context.addInitScript(
    ({ now, settings }) => {
      Date.now = () => now;
      localStorage.setItem('cst3d:settings', JSON.stringify(settings));
    },
    { now: FIXED_NOW, settings: QUIET_SETTINGS },
  );
  try {
    const page = await context.newPage();
    await startDayOne(page);
    await openShop(page);
    await setSpeed4(page);
    await checkHudSweep(page, results, '');
  } finally {
    await context.close();
  }
  const late = await resumeSave(browser, start, lateSave, '.hud [data-action="open"]');
  try {
    await checkHudSweep(late.page, results, ' (ngày sự kiện, cuối game)', 'chuẩn bị');
    await late.page.setViewportSize(start);
    await openShop(late.page);
    await setSpeed4(late.page);
    await checkHudSweep(late.page, results, ' (ngày sự kiện, cuối game)');
  } finally {
    await late.context.close();
  }
}

/** #107: tallest one-row dock, CSS px (a 56 px button, padding and outline). */
const DOCK_ROW_MAX = 76;
/** #107: smallest band of the 3D shop between the HUD's bottom and the dock's top in phone landscape, CSS px. */
const SCENE_BAND_MIN = 150;

/**
 * #107 in phone landscape, in the open phase: the dock is one row (every
 * button on one top) at most DOCK_ROW_MAX tall inside the viewport, every
 * dock button at least --size-target, no dock word broken or outside its
 * button (narrowHudDock), and the band between the HUD and the dock at least
 * SCENE_BAND_MIN; --dock-space (the room panels and toasts leave the dock)
 * covers the dock.
 */
async function checkLandscapeDock(browser, viewport, results) {
  const size = `${viewport.width}×${viewport.height}`;
  const context = await phoneContext(browser, viewport);
  try {
    const page = await context.newPage();
    await startDayOne(page);
    await openShop(page);
    await setSpeed4(page);
    await settle(page);
    const m = await page.evaluate(
      ({ eps, rowMax, bandMin }) => {
        const fails = [];
        const target = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--size-target')) || 44;
        const dock = document.querySelector('nav.dock');
        const d = dock.getBoundingClientRect();
        const buttons = [...dock.querySelectorAll('.dock-btn')].filter((b) => b.checkVisibility());
        const tops = new Set(buttons.map((b) => Math.round(b.getBoundingClientRect().top)));
        if (tops.size > 1) fails.push(`dock in ${tops.size} rows`);
        if (d.height > rowMax + eps) fails.push(`dock ${d.height.toFixed(1)} px tall, at most ${rowMax}`);
        if (d.left < -eps || d.right > innerWidth + eps || d.bottom > innerHeight + eps) fails.push(`dock ${d.left.toFixed(1)},${d.top.toFixed(1)}..${d.right.toFixed(1)},${d.bottom.toFixed(1)} outside the viewport`);
        for (const b of buttons) {
          const r = b.getBoundingClientRect();
          if (r.width < target - eps || r.height < target - eps) fails.push(`dock button ${b.dataset.panel} ${r.width.toFixed(1)}×${r.height.toFixed(1)} < ${target} px`);
          if (!b.getAttribute('aria-label') && !b.textContent.trim()) fails.push(`dock button ${b.dataset.panel} has no name`);
        }
        const hudBottom = Math.max(...[...document.querySelectorAll('.hud > .hud-cluster')].map((c) => c.getBoundingClientRect().bottom));
        const band = d.top - hudBottom;
        if (band < bandMin - eps) fails.push(`scene band ${band.toFixed(1)} px between the HUD (bottom ${hudBottom.toFixed(1)}) and the dock (top ${d.top.toFixed(1)}), at least ${bandMin}`);
        const probe = document.createElement('div');
        probe.style.cssText = 'position:absolute;height:var(--dock-space);visibility:hidden';
        document.getElementById('ui').append(probe);
        const space = probe.getBoundingClientRect().height;
        probe.remove();
        if (space < innerHeight - d.top - eps) fails.push(`--dock-space ${space.toFixed(1)} px, the dock takes ${(innerHeight - d.top).toFixed(1)}`);
        return { fails, rows: tops.size, height: Math.round(d.height), band: Math.round(band), buttons: buttons.length, space: Math.round(space) };
      },
      { eps: EPS, rowMax: DOCK_ROW_MAX, bandMin: SCENE_BAND_MIN },
    );
    const words = await page.evaluate(narrowHudDock, { eps: EPS });
    await shot(page, `landscape-dock-${size}`);
    const fails = [...m.fails, ...words.fails];
    results.push({ viewport: size, screen: 'Ngang: dock một hàng, dải cảnh', pass: fails.length === 0, detail: `dock ${m.rows} hàng, cao ${m.height} px, ${m.buttons} nút; dải cảnh ${m.band} px; --dock-space ${m.space} px; ${words.words} từ dock`, fails });
  } finally {
    await context.close();
  }
}

/** #109: phone landscape sizes of the report check (the issue's four). */
const LANDSCAPE_REPORT = [
  { width: 568, height: 320 },
  { width: 640, height: 360 },
  { width: 667, height: 375 },
  { width: 812, height: 375 },
  // Short portrait (iPhone SE with the toolbar, Android with the keyboard up):
  // the landscape rules must not reach here; only overflow and targets are checked.
  { width: 320, height: 480, portrait: true },
  { width: 360, height: 480, portrait: true },
  // #135: phone and tablet portrait, for "Chia sẻ" in the score block.
  { width: 390, height: 844, portrait: true },
  { width: 768, height: 1024, portrait: true },
];

/** #109: autosave on the Daily Report of day 7, the week scored (its foot offers Xem tổng kết tuần). */
function weekEndSave(mods) {
  const s = newGame(mods, FIXED_NOW >>> 0);
  playDay(mods, s);
  playToReport(mods, s, 7);
  if (s.phase !== 'report' || s.day !== 7) throw new Error(`day 7 report expected, got day ${s.day} ${s.phase}`);
  return saveText(mods.save, s, FIXED_NOW);
}

/** #268: the two smallest phones, phones, the tablet's side panel and desktop. */
const STREET_VIEWPORTS = [
  { width: 320, height: 568 },
  { width: 568, height: 320 },
  { width: 360, height: 740 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
];

/** #268: the Monday of week 5 with two stories, and the report of its Sunday, in a game with the stories on. */
function streetSaves(mods) {
  const s = newGame(mods, FIXED_NOW >>> 0);
  s.streetStories = true;
  playDay(mods, s);
  playToReport(mods, s, 28);
  s.events = [];
  if (!mods.sim.dispatch(s, { type: 'next_day' })) throw new Error('next_day refused after day 28');
  if (s.week.street?.stories.length !== 2) throw new Error(`week 5 has ${s.week.street?.stories.length ?? 0} stories, expected 2`);
  // The two longest names, and regulars whose pages open over the foot (#258).
  s.week.street.stories = ['rival', 'rush'];
  s.regulars = { chi_hoa: { visits: 220, firstDay: 1, lastDay: 1, keptMilestones: 0 } };
  s.events = [];
  const monday = saveText(mods.save, s, FIXED_NOW);
  // The pair with one line more in the box: why High adds less.
  const pair = structuredClone(s);
  pair.week.street.stories = ['feast', 'rush'];
  const highLess = saveText(mods.save, pair, FIXED_NOW);
  mods.sim.dispatch(s, { type: 'set_sell_way', way: 'hands' });
  playDay(mods, s);
  playToReport(mods, s, 35);
  if (!s.week.result?.street) throw new Error('week 5 has no story result');
  return { monday, highLess, end: saveText(mods.save, s, FIXED_NOW) };
}

/** Runs in the page: each story and each name of a way takes one line, and no picture is wider than its button. */
function streetFaults(root) {
  const out = [];
  let count = 0;
  for (const el of document.querySelectorAll(`${root} :is(.street-story > span:last-child, .way-name, .way-effect)`)) {
    if (el.getClientRects().length === 0) continue;
    count++;
    const range = document.createRange();
    range.selectNodeContents(el);
    const lines = new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
    if (lines > 1) out.push(`"${el.textContent}" ${lines} dòng`);
  }
  for (const pic of document.querySelectorAll(`${root} .way-pic`)) {
    const box = pic.getBoundingClientRect();
    for (const head of pic.querySelectorAll('.way-head')) {
      const r = head.getBoundingClientRect();
      if (r.right > box.right + 1 || r.top < box.top - 1) out.push(`${pic.parentElement.dataset.way}: khách vẽ ra ngoài hình`);
    }
  }
  return { out, count };
}

async function checkStreet(browser, viewport, saves, results) {
  const size = `${viewport.width}×${viewport.height}`;
  const panel = '#ui > .panel:not([hidden])';
  const lines = async (page, screen, root, want) => {
    await settle(page);
    const m = await page.evaluate(streetFaults, root);
    const small = await page.evaluate(smallButtons, { root, target: 44, eps: EPS });
    const fails = [...m.out, ...small.out];
    if (m.count < want) fails.push(`${m.count} dòng chuyện và cách bán, cần ít nhất ${want}`);
    results.push({ viewport: size, screen, pass: fails.length === 0, detail: `${m.count} dòng, ${small.count} nút`, fails });
  };
  const monday = await resumeSave(browser, viewport, saves.monday, 'nav.dock');
  try {
    const { page } = monday;
    if (!(await page.locator(`${panel} [data-block="street"]`).isVisible())) await openPanel(page, 'tasks');
    await page.locator(`${panel} [data-way]`).first().waitFor();
    // The panel slides in.
    await settle(page);
    const open = await page.locator(`${panel} .panel-foot [data-action="open"]`).boundingBox();
    results.push({ viewport: size, screen: 'Việc: nút Mở cửa khi có chuyện', pass: open !== null && open.y >= 0 && open.y + open.height <= viewport.height, detail: open ? `${Math.round(open.y)}–${Math.round(open.y + open.height)} px` : 'không thấy', fails: open && open.y + open.height <= viewport.height ? [] : ['nút nằm ngoài màn hình'] });
    await checkScreen(page, results, size, 'Việc: ba cách bán', PANEL_FRAME);
    await lines(page, 'Việc: ba cách bán, mỗi thứ một dòng', `${panel} [data-block="street"]`, 8);
    await shot(page, `street-monday-${LOCALE}-${TEXT_SIZE}-${viewport.width}`);
    if ([360, 390, 1440].includes(viewport.width)) {
      await checkFootOnTop(page, 'tuần có chuyện', results, viewport);
      for (const sel of ['.fold-head', '.regular-row .regular-head']) {
        await page.evaluate((q) => document.querySelectorAll(`#ui > .panel:not([hidden]) ${q}[aria-expanded="false"]`).forEach((b) => b.click()), sel);
      }
      await checkFootOnTop(page, 'tuần có chuyện, mở hết các hàng', results, viewport);
    }
    await page.locator(`${panel} [data-way="hands"]`).click();
    await page.locator(`${panel} [data-action="change-way"]`).waitFor();
    await checkScreen(page, results, size, 'Việc: đã chọn cách bán', PANEL_FRAME);
    await lines(page, 'Việc: đã chọn, mỗi thứ một dòng', `${panel} [data-block="street"]`, 3);
    await shot(page, `street-chosen-${LOCALE}-${TEXT_SIZE}-${viewport.width}`);
    for (const id of ['menu', 'staff', 'inventory']) {
      // In phone landscape the open panel covers the dock.
      await page.locator(`${panel} .panel-head button`).click();
      await openPanel(page, id);
      if (id !== 'inventory') await page.locator(`${panel} [data-block="sell-way"]`).waitFor();
      await checkScreen(page, results, size, `${id}: tuần có chuyện`, PANEL_FRAME);
      await shot(page, `street-${id}-${LOCALE}-${TEXT_SIZE}-${viewport.width}`);
    }
  } finally {
    await monday.context.close();
  }
  const less = await resumeSave(browser, viewport, saves.highLess, 'nav.dock');
  try {
    const { page } = less;
    if (!(await page.locator(`${panel} [data-block="street"]`).isVisible())) await openPanel(page, 'tasks');
    await page.locator(`${panel} [data-line="high-less"]`).waitFor();
    await checkScreen(page, results, size, 'Việc: ba cách bán, Giá cao +50%', PANEL_FRAME);
    await lines(page, 'Việc: Giá cao +50%, mỗi thứ một dòng', `${panel} [data-block="street"]`, 8);
    await shot(page, `street-less-${LOCALE}-${TEXT_SIZE}-${viewport.width}`);
  } finally {
    await less.context.close();
  }
  const end = await resumeSave(browser, viewport, saves.end, '.rpt-layer:not([hidden]) [data-action="week-end"]');
  try {
    const { page } = end;
    await page.locator('.rpt-layer:not([hidden]) [data-action="week-end"]').click();
    const layer = '[data-screen="weekEnd"]:not([hidden])';
    await page.locator(`${layer} [data-block="street"]`).waitFor();
    await checkScreen(page, results, size, 'Tổng kết tuần có chuyện', { frame: `${layer} .rpt-dialog`, scrollers: [`${layer} .rpt-dialog`, `${layer} .rpt-body`] });
    await lines(page, 'Tổng kết tuần: mỗi chuyện một dòng', layer, 3);
    await page.locator(`${layer} [data-block="street"]`).scrollIntoViewIfNeeded();
    await shot(page, `street-week-${LOCALE}-${TEXT_SIZE}-${viewport.width}`);
  } finally {
    await end.context.close();
  }
}

/**
 * #109 in phone landscape: the Daily Report of day 7, then Tổng kết tuần.
 * On each the shown .rpt-body is at least half the viewport height, the
 * dialog does not overflow sideways (measure) and every button in it is at
 * least --size-target.
 */
async function checkLandscapeReport(browser, viewport, save, results) {
  const size = `${viewport.width}×${viewport.height}`;
  const min = Math.ceil(viewport.height / 2);
  const { context, page } = await resumeSave(browser, viewport, save, '.rpt-layer:not([hidden]) [data-action="week-end"]');
  try {
    const screens = [
      ['report', 'Ngang: Báo cáo ngày', null],
      ['weekEnd', 'Ngang: Tổng kết tuần', async () => {
        await page.locator('.rpt-layer:not([hidden]) [data-action="week-end"]').click();
        await page.locator('[data-screen="weekEnd"]:not([hidden]) [data-block="score"]').waitFor();
      }],
    ];
    for (const [id, screen, go] of screens) {
      await go?.();
      await settle(page);
      const layer = `.rpt-layer[data-screen="${id}"]:not([hidden])`;
      const body = await page.evaluate(
        (sel) => {
          const b = [...document.querySelectorAll(`${sel} .rpt-body`)].find((el) => !el.hidden);
          const d = document.querySelector(`${sel} .rpt-dialog`).getBoundingClientRect();
          return b ? { client: b.clientHeight, scroll: b.scrollHeight, dialog: Math.round(d.height) } : null;
        },
        layer,
      );
      await shot(page, `landscape-${id}-${size}`);
      const over = await page.evaluate(measure, { frame: `${layer} .rpt-dialog`, scrollers: [`${layer} .rpt-body`], eps: EPS });
      const target = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--size-target')) || 44);
      const small = await page.evaluate(smallButtons, { root: layer, target, eps: EPS });
      const text = await page.evaluate(textFaults, { root: `${layer} .rpt-dialog`, eps: TEXT_EPS });
      const fails = [...(over.error ? [over.error] : [...over.wide, ...over.outside]), ...small.out, ...text.out];
      if (!body) fails.push('no shown .rpt-body');
      if (id === 'weekEnd' && !(await page.locator(`${layer} [data-block="score"] [data-action="share"]`).isVisible())) fails.push('no visible "Chia sẻ" in the score block');
      else if (!viewport.portrait && body.client < min) fails.push(`.rpt-body ${body.client} px tall, at least ${min} (half of ${viewport.height})`);
      results.push({ viewport: size, screen, pass: fails.length === 0, detail: body ? `thân ${body.client} / ${body.scroll} px (≥ ${min}), thẻ cao ${body.dialog} px; ${small.count} nút ≥ ${target} px` : '—', fails });
    }
  } finally {
    await context.close();
  }
}

function printTable(title, rows) {
  console.log(`\n### ${title} (Cỡ chữ ${TEXT_SIZE_LABEL}, ${LOCALE})\n\n| Khổ | Màn | Kết quả | Chi tiết |\n| --- | --- | --- | --- |`);
  for (const r of rows) console.log(`| ${r.viewport} | ${r.screen} | ${r.pass ? 'PASS' : 'FAIL'} | ${r.detail} |`);
  for (const r of rows.filter((x) => !x.pass || x.notes?.length)) {
    console.log(`\n${r.pass ? '' : 'FAIL '}${r.viewport} ${r.screen}:`);
    for (const f of r.fails.slice(0, SHOW)) console.log(`- ${f}`);
    if (r.fails.length > SHOW) console.log(`- … ${r.fails.length - SHOW} more`);
    for (const n of r.notes ?? []) console.log(`  - ${n}`);
  }
}

const job = (name, run) => ({ name, run });

/** LAYOUT_ONLY: the parts, or single jobs ("menu:load"), to run; undefined = all. */
const ONLY = process.env.LAYOUT_ONLY ? process.env.LAYOUT_ONLY.split(',') : CHANGED_FILES ? partsFor(CHANGED_FILES) : undefined;
/** LAYOUT_JOBS: how many of JOBS run at the same time (#192); a `--changed` run is short and takes 3. */
const LIMIT = jobLimit(process.env.LAYOUT_JOBS ?? (CHANGED_FILES ? '3' : undefined));
/** LAYOUT_DAY_WIDTHS=390 narrows the day runs. */
const DAY_WIDTHS = process.env.LAYOUT_DAY_WIDTHS?.split(',').map(Number);

/**
 * Every check, in the order the tables list them. A job is named after its
 * LAYOUT_ONLY part ("menu"), or "part:piece" when the part is several jobs.
 * Jobs share the browser and nothing else: each opens its own contexts,
 * builds its own saves and pushes to its own `overflow` and `shift`, so up to
 * LAYOUT_JOBS of them can run at the same time.
 */
const JOBS = [
  job('day', async ({ browser, report, overflow, shift, out }) => {
    for (const viewport of VIEWPORTS.filter((v) => !DAY_WIDTHS || DAY_WIDTHS.includes(v.width))) {
      const size = `${viewport.width}×${viewport.height}`;
      const t0 = Date.now();
      try {
        await runViewport(browser, viewport, overflow, shift, report);
        out.log(`${size} done in ${Math.round((Date.now() - t0) / 1000)} s`);
      } catch (err) {
        // The screens measured so far keep their rows; the run still fails.
        out.error(`${size}: ${err.stack ?? err}`);
        overflow.push({ viewport: size, screen: 'chạy kịch bản', pass: false, detail: 'dừng giữa chừng', fails: [String(err.message ?? err).split('\n')[0]] });
      }
    }
  }),
  job('hud', async ({ browser, overflow, out }) => {
    for (const viewport of HUD_ONLY) {
      const size = `${viewport.width}×${viewport.height}`;
      try {
        await runHudOnly(browser, viewport, overflow);
      } catch (err) {
        out.error(`${size}: ${err.stack ?? err}`);
        overflow.push({ viewport: size, screen: 'HUD', pass: false, detail: 'dừng giữa chừng', fails: [String(err.message ?? err).split('\n')[0]] });
      }
    }
  }),
  job('event:hud', async ({ browser, mods, overflow, out }) => {
    const eventSaves = { start: eventDaySave(mods, false), late: eventDaySave(mods, true) };
    for (const viewport of EVENT_DAY) {
      const size = `${viewport.width}×${viewport.height}`;
      try {
        await runEventDay(browser, viewport, overflow, viewport.late ? eventSaves.late : eventSaves.start);
      } catch (err) {
        out.error(`${size}: ${err.stack ?? err}`);
        overflow.push({ viewport: size, screen: 'HUD (ngày sự kiện)', pass: false, detail: 'dừng giữa chừng', fails: [String(err.message ?? err).split('\n')[0]] });
      }
    }
  }),
  job('event:rush', async ({ browser, mods, overflow, out }) => {
    const save = rushSave(mods);
    for (const viewport of HUD_WORDS_VIEWPORTS) {
      const size = `${viewport.width}×${viewport.height}`;
      try {
        await checkHudWords(browser, viewport, save, overflow);
      } catch (err) {
        out.error(`${size}: ${err.stack ?? err}`);
        overflow.push({ viewport: size, screen: 'HUD: cao điểm, đủ chữ', pass: false, detail: 'dừng giữa chừng', fails: [String(err.message ?? err).split('\n')[0]] });
      }
    }
  }),
  job('event:decision', async ({ browser, mods, overflow, out }) => {
    const decisionSave = eventDaySave(mods, false, DECISION_EVENT);
    for (const viewport of DECISION_DAY) {
      const size = `${viewport.width}×${viewport.height}`;
      try {
        await runDecisionDay(browser, viewport, overflow, decisionSave);
      } catch (err) {
        out.error(`${size}: ${err.stack ?? err}`);
        overflow.push({ viewport: size, screen: 'Việc (sự kiện chọn)', pass: false, detail: 'dừng giữa chừng', fails: [String(err.message ?? err).split('\n')[0]] });
      }
    }
  }),
  job('p25', async ({ browser, overflow, out }) => {
    const p25 = await p25Saves();
    for (const viewport of P25_VIEWPORTS) {
      const size = `${viewport.width}×${viewport.height}`;
      try {
        await checkMenuCompact(browser, viewport, p25.morning, overflow);
        await checkLevelUpReport(browser, viewport, p25.levelUp, p25.levelUpDay, overflow);
        await checkLevelUpReport(browser, viewport, levelUpGuestsSave(p25.levelUp, p25.levelUpDay), p25.levelUpDay, overflow, ', 2 khách có tên');
        if (viewport.width === 390) await checkLevelUpReport(browser, { width: 360, height: 640 }, p25.levelUp, p25.levelUpDay, overflow);
      } catch (err) {
        out.error(`${size}: ${err.stack ?? err}`);
        overflow.push({ viewport: size, screen: 'P25: Menu gọn, thẻ lên cấp', pass: false, detail: 'dừng giữa chừng', fails: [String(err.message ?? err).split('\n')[0]] });
      }
    }
  }),
  job('p27', async ({ browser, overflow, out }) => {
    const p27 = await p27Saves();
    for (const viewport of P25_VIEWPORTS) {
      const size = `${viewport.width}×${viewport.height}`;
      try {
        await checkP27Panels(browser, viewport, p27, overflow);
        if (viewport.width === 768) await checkPrepWords(browser, 'Chuẩn bị ngày (P27, có khách quen)', { ...p27.morning, shot: 'p27' }, overflow);
      } catch (err) {
        out.error(`${size}: ${err.stack ?? err}`);
        overflow.push({ viewport: size, screen: 'P27: Việc, Nhân viên, Nâng cấp', pass: false, detail: 'dừng giữa chừng', fails: [String(err.message ?? err).split('\n')[0]] });
      }
    }
  }),
  job('prep', async ({ browser, mods, overflow, out }) => {
    const prep = prepSave(mods);
    for (const viewport of PREP_VIEWPORTS) {
      const size = `${viewport.width}×${viewport.height}`;
      try {
        await checkPrepSheet(browser, viewport, prep, overflow);
      } catch (err) {
        out.error(`${size}: ${err.stack ?? err}`);
        overflow.push({ viewport: size, screen: 'Việc: Chuẩn bị ngày 1', pass: false, detail: 'dừng giữa chừng', fails: [String(err.message ?? err).split('\n')[0]] });
      }
    }
    for (const [name, save] of [['Chuẩn bị ngày 1', { ...prep, shot: 'day1' }], ['Chuẩn bị ngày 2', { ...prepDay2Save(mods), shot: 'day2' }], ['Bạn của quán', { ...prepFriendsSave(mods), shot: 'friends' }]]) {
      try {
        await checkPrepWords(browser, name, save, overflow);
      } catch (err) {
        out.error(`${name}: ${err.stack ?? err}`);
        overflow.push({ viewport: '768×1024', screen: `Việc: ${name}`, pass: false, detail: 'dừng giữa chừng', fails: [String(err.message ?? err).split('\n')[0]] });
      }
    }
    for (const [state, stage] of [['chưa nhập', 'open'], ['đã nhập', 'bought'], ['thiếu tiền', 'short']]) {
      try {
        await checkKhoCampaign(browser, state, stage, prepCampaignSave(mods, stage), overflow);
      } catch (err) {
        out.error(`Kho, chiến dịch, ${state}: ${err.stack ?? err}`);
        overflow.push({ viewport: '390×844', screen: `Kho: chiến dịch, ${state}`, pass: false, detail: 'dừng giữa chừng', fails: [String(err.message ?? err).split('\n')[0]] });
      }
    }
    for (const [day, save] of [[2, prepDay2Save(mods)], [3, prepDay3Save(mods)]]) {
      for (const viewport of OFFER_VIEWPORTS) {
        const size = `${viewport.width}×${viewport.height}`;
        try {
          await checkNewItemOffer(browser, viewport, day, save, overflow);
        } catch (err) {
          out.error(`${size}: ${err.stack ?? err}`);
          overflow.push({ viewport: size, screen: `Việc: ngày ${day}, mời Bán thử`, pass: false, detail: 'dừng giữa chừng', fails: [String(err.message ?? err).split('\n')[0]] });
        }
      }
    }
  }),
  job('styles', async ({ browser, mods, overflow, out }) => {
    const styles = stylesSave(mods);
    const seasonStyles = seasonSave(mods);
    const variantStyles = variantSave(mods);
    for (const viewport of P25_VIEWPORTS) {
      const size = `${viewport.width}×${viewport.height}`;
      try {
        await checkStylesPanel(browser, viewport, styles, overflow);
        await checkSeasonBlock(browser, viewport, seasonStyles, overflow);
        await checkSeasonVariants(browser, viewport, variantStyles, overflow);
      } catch (err) {
        out.error(`${size}: ${err.stack ?? err}`);
        overflow.push({ viewport: size, screen: 'Phong cách quán', pass: false, detail: 'dừng giữa chừng', fails: [String(err.message ?? err).split('\n')[0]] });
      }
    }
    try {
      await checkSlotTabSweep(browser, styles, overflow);
    } catch (err) {
      out.error(`slot tab sweep: ${err.stack ?? err}`);
      overflow.push({ viewport: '320–1440 px', screen: 'Phong cách quán: tab ô quét bề ngang', pass: false, detail: 'dừng giữa chừng', fails: [String(err.message ?? err).split('\n')[0]] });
    }
  }),
  job('challenge', async ({ browser, mods, overflow, out }) => {
    const challenge = challengeSave(mods);
    for (const viewport of P25_VIEWPORTS) {
      const size = `${viewport.width}×${viewport.height}`;
      try {
        await checkChallengeBar(browser, viewport, challenge, overflow);
      } catch (err) {
        out.error(`${size}: ${err.stack ?? err}`);
        overflow.push({ viewport: size, screen: 'Việc: thử thách tuần', pass: false, detail: 'dừng giữa chừng', fails: [String(err.message ?? err).split('\n')[0]] });
      }
    }
  }),
  job('street', async ({ browser, mods, overflow, out }) => {
    const saves = streetSaves(mods);
    for (const viewport of STREET_VIEWPORTS) {
      const size = `${viewport.width}×${viewport.height}`;
      try {
        await checkStreet(browser, viewport, saves, overflow);
      } catch (err) {
        out.error(`${size}: ${err.stack ?? err}`);
        overflow.push({ viewport: size, screen: 'Tuần có chuyện của phố', pass: false, detail: 'dừng giữa chừng', fails: [String(err.message ?? err).split('\n')[0]] });
      }
    }
  }),
  job('menu:main', async ({ browser, mods, overflow, out }) => {
    const menu = menuSave(mods);
    for (const viewport of [{ width: 568, height: 320 }, { width: 320, height: 568 }, { width: 390, height: 844 }]) {
      try {
        await checkLanguageFailed(browser, viewport, overflow);
      } catch (err) {
        out.error(`${viewport.width}×${viewport.height}: ${err.stack ?? err}`);
        overflow.push({ viewport: `${viewport.width}×${viewport.height}`, screen: 'Lỗi tải tiếng Anh', pass: false, detail: 'dừng giữa chừng', fails: [String(err.message ?? err).split('\n')[0]] });
      }
    }
    try {
      await checkBulbs(browser, menu, overflow);
    } catch (err) {
      out.error(`bulbs: ${err.stack ?? err}`);
      overflow.push({ viewport: '320–412 dọc', screen: 'Màn hình chính: thẻ không che bóng đèn', pass: false, detail: 'dừng giữa chừng', fails: [String(err.message ?? err).split('\n')[0]] });
    }
    try {
      await checkMenuStatus(browser, menu, overflow);
    } catch (err) {
      out.error(`menu status: ${err.stack ?? err}`);
      overflow.push({ viewport: '1000–1920 ngang', screen: 'Màn hình chính: đọc được dòng hàng mới, cảnh lỗi', pass: false, detail: 'dừng giữa chừng', fails: [String(err.message ?? err).split('\n')[0]] });
    }
    for (const viewport of MENU_VIEWPORTS) {
      const size = `${viewport.width}×${viewport.height}`;
      try {
        await checkMainMenu(browser, viewport, menu, overflow);
        await checkOverwriteAsk(browser, viewport, menu, overflow);
      } catch (err) {
        out.error(`${size}: ${err.stack ?? err}`);
        overflow.push({ viewport: size, screen: 'Màn hình chính', pass: false, detail: 'dừng giữa chừng', fails: [String(err.message ?? err).split('\n')[0]] });
      }
    }
  }),
  job('menu:new-game', async ({ browser, mods, overflow, out }) => {
    const sandbox = sandboxSave(mods);
    for (const viewport of LOAD_VIEWPORTS) {
      const size = `${viewport.width}×${viewport.height}`;
      try {
        await checkNewGameCustom(browser, viewport, overflow);
        await checkSandboxPause(browser, viewport, sandbox, overflow);
      } catch (err) {
        out.error(`${size}: ${err.stack ?? err}`);
        overflow.push({ viewport: size, screen: 'Ván mới: Tuỳ chỉnh / Tạm dừng: Chơi tự do', pass: false, detail: 'dừng giữa chừng', fails: [String(err.message ?? err).split('\n')[0]] });
      }
    }
  }),
  job('menu:load', async ({ browser, mods, overflow, out }) => {
    const menu = menuSave(mods);
    for (const viewport of LOAD_VIEWPORTS) {
      const size = `${viewport.width}×${viewport.height}`;
      try {
        await checkA11ySettings(browser, viewport, menu, overflow);
      } catch (err) {
        out.error(`${size}: ${err.stack ?? err}`);
        overflow.push({ viewport: size, screen: 'Cài đặt: Trợ năng', pass: false, detail: 'dừng giữa chừng', fails: [String(err.message ?? err).split('\n')[0]] });
      }
      try {
        await checkLoadScreen(browser, viewport, menu, overflow);
      } catch (err) {
        out.error(`${size}: ${err.stack ?? err}`);
        overflow.push({ viewport: size, screen: 'Tải game', pass: false, detail: 'dừng giữa chừng', fails: [String(err.message ?? err).split('\n')[0]] });
      }
    }
    for (const viewport of LINK_VIEWPORTS) {
      const size = `${viewport.width}×${viewport.height}`;
      try {
        await checkLinkFirstOpen(browser, viewport, menu, overflow);
      } catch (err) {
        out.error(`${size}: ${err.stack ?? err}`);
        overflow.push({ viewport: size, screen: 'Tải game: link #save= trên máy chưa có save', pass: false, detail: 'dừng giữa chừng', fails: [String(err.message ?? err).split('\n')[0]] });
      }
    }
    for (const viewport of WAITING_VIEWPORTS) {
      const size = `${viewport.width}×${viewport.height}`;
      try {
        await checkContinueWaiting(browser, viewport, menu, overflow);
      } catch (err) {
        out.error(`${size}: ${err.stack ?? err}`);
        overflow.push({ viewport: size, screen: 'Màn hình chính: Tiếp tục lúc đang tải 3D', pass: false, detail: 'dừng giữa chừng', fails: [String(err.message ?? err).split('\n')[0]] });
      }
    }
  }),
  job('lost', async ({ browser, mods, overflow, out }) => {
    const lostSave = menuSave(mods);
    for (const viewport of LOAD_VIEWPORTS) {
      const size = `${viewport.width}×${viewport.height}`;
      try {
        await checkSceneLost(browser, viewport, lostSave, overflow);
      } catch (err) {
        out.error(`${size}: ${err.stack ?? err}`);
        overflow.push({ viewport: size, screen: '#205: cảnh 3D đã dừng', pass: false, detail: 'dừng giữa chừng', fails: [String(err.message ?? err).split('\n')[0]] });
      }
    }
  }),
  job('update:small', async ({ browser, mods, overflow, out }) => runDelivery(browser, DELIVERY_VIEWPORTS.small, mods, overflow, out)),
  job('update:phone', async ({ browser, mods, overflow, out }) => runDelivery(browser, DELIVERY_VIEWPORTS.phone, mods, overflow, out)),
  job('update:landscape', async ({ browser, mods, overflow, out }) => runDelivery(browser, DELIVERY_VIEWPORTS.landscape, mods, overflow, out)),
  job('update:wide', async ({ browser, mods, overflow, out }) => runDelivery(browser, DELIVERY_VIEWPORTS.wide, mods, overflow, out)),
  job('hire:upright', async ({ browser, mods, overflow, out }) => runDayOneHire(browser, HIRE_VIEWPORTS.upright, mods, overflow, out)),
  job('hire:landscape', async ({ browser, mods, overflow, out }) => runDayOneHire(browser, HIRE_VIEWPORTS.landscape, mods, overflow, out)),
  job('hire:wide', async ({ browser, mods, overflow, out }) => runDayOneHire(browser, HIRE_VIEWPORTS.wide, mods, overflow, out)),
  job('reset', async ({ browser, mods, overflow, out }) => {
    const resetSave = highExpirySave(mods);
    for (const viewport of MENU_VIEWPORTS) {
      const size = `${viewport.width}×${viewport.height}`;
      try {
        await checkResetButtons(browser, viewport, resetSave, overflow);
      } catch (err) {
        out.error(`${size}: ${err.stack ?? err}`);
        overflow.push({ viewport: size, screen: 'Toast hết Cao', pass: false, detail: 'dừng giữa chừng', fails: [String(err.message ?? err).split('\n')[0]] });
      }
    }
  }),
  job('consent:strip', async ({ browser, report, overflow, out }) => {
    for (const viewport of CONSENT_VIEWPORTS) {
      const size = `${viewport.width}×${viewport.height}`;
      try {
        await checkConsentStrip(browser, viewport, report, overflow);
      } catch (err) {
        out.error(`${size}: ${err.stack ?? err}`);
        overflow.push({ viewport: size, screen: 'Dải hỏi số liệu ẩn danh', pass: false, detail: 'dừng giữa chừng', fails: [String(err.message ?? err).split('\n')[0]] });
      }
    }
  }),
  job('report', async ({ browser, mods, report, overflow, out }) => {
    const hireTip = secondBaristaSave(mods);
    for (const viewport of HIRE_TIP_VIEWPORTS) {
      const size = `${viewport.width}×${viewport.height}`;
      try {
        await checkHireTip(browser, viewport, hireTip, overflow);
      } catch (err) {
        out.error(`${size}: ${err.stack ?? err}`);
        overflow.push({ viewport: size, screen: 'Gợi ý Pha chế thứ hai', pass: false, detail: 'dừng giữa chừng', fails: [String(err.message ?? err).split('\n')[0]] });
      }
    }
    for (const viewport of PHONE_REPORT_VIEWPORTS) {
      const size = `${viewport.width}×${viewport.height}`;
      try {
        await checkPhoneReport(browser, viewport, report, overflow);
      } catch (err) {
        out.error(`${size}: ${err.stack ?? err}`);
        overflow.push({ viewport: size, screen: 'Báo cáo ngày trên điện thoại', pass: false, detail: 'dừng giữa chừng', fails: [String(err.message ?? err).split('\n')[0]] });
      }
    }
    for (const viewport of SAVE_LINE_VIEWPORTS) {
      const size = `${viewport.width}×${viewport.height}`;
      try {
        await checkSaveLine(browser, viewport, report, overflow);
      } catch (err) {
        out.error(`${size}: ${err.stack ?? err}`);
        overflow.push({ viewport: size, screen: 'Báo cáo: dòng lưu', pass: false, detail: 'dừng giữa chừng', fails: [String(err.message ?? err).split('\n')[0]] });
      }
    }
  }),
  job('guests:phone', async ({ browser, mods, overflow, out }) => runGuests(browser, GUEST_VIEWPORTS[0], mods, overflow, out)),
  job('guests:landscape', async ({ browser, mods, overflow, out }) => runGuests(browser, GUEST_VIEWPORTS[1], mods, overflow, out)),
  job('guests:wide', async ({ browser, mods, overflow, out }) => runGuests(browser, GUEST_VIEWPORTS[2], mods, overflow, out)),
  job('guests:gift', async ({ browser, mods, overflow, out }) => {
    // The longest line, and the longest toast in Vietnamese.
    const gifts = ['luan', 'thinh'].map((guest) => [guest, guestGiftSave(mods, guest)]);
    for (const viewport of GIFT_VIEWPORTS) {
      const size = `${viewport.width}×${viewport.height}`;
      try {
        for (const [guest, save] of gifts) await checkGuestGift(browser, viewport, guest, save, overflow);
      } catch (err) {
        out.error(`${size}: ${err.stack ?? err}`);
        overflow.push({ viewport: size, screen: 'Khách tặng đồ', pass: false, detail: 'dừng giữa chừng', fails: [String(err.message ?? err).split('\n')[0]] });
      }
    }
  }),
  job('guests:report', async ({ browser, report, overflow, out }) => {
    const longWait = guestWaitSave(report);
    const giftDay = guestGiftReportSave(report);
    for (const viewport of GUEST_REPORT_VIEWPORTS) {
      const size = `${viewport.width}×${viewport.height}`;
      try {
        await checkGuestReport(browser, viewport, 'mai quay lại', report, overflow);
        await checkGuestReport(browser, viewport, 'chờ lâu', longWait, overflow);
        await checkGuestReport(browser, viewport, 'tặng đồ', giftDay, overflow);
      } catch (err) {
        out.error(`${size}: ${err.stack ?? err}`);
        overflow.push({ viewport: size, screen: 'Báo cáo ngày 1: khách có tên', pass: false, detail: 'dừng giữa chừng', fails: [String(err.message ?? err).split('\n')[0]] });
      }
    }
  }),
  job('consent:dock', async ({ browser, report, overflow, out }) => {
    for (const viewport of DOCK_MODAL_VIEWPORTS) {
      const size = `${viewport.width}×${viewport.height}`;
      try {
        await checkDockVsModal(browser, viewport, report, overflow);
      } catch (err) {
        out.error(`${size}: ${err.stack ?? err}`);
        overflow.push({ viewport: size, screen: 'Dock dưới Cài đặt đang mở', pass: false, detail: 'dừng giữa chừng', fails: [String(err.message ?? err).split('\n')[0]] });
      }
    }
  }),
  job('rail', async ({ browser, overflow, out }) => {
    for (const viewport of RAIL_VIEWPORTS) {
      const size = `${viewport.width}×${viewport.height}`;
      try {
        await checkRail(browser, viewport, overflow);
      } catch (err) {
        out.error(`${size}: ${err.stack ?? err}`);
        overflow.push({ viewport: size, screen: 'Rail điện thoại dọc', pass: false, detail: 'dừng giữa chừng', fails: [String(err.message ?? err).split('\n')[0]] });
      }
    }
    try {
      await checkWalkoutHint(browser, overflow);
    } catch (err) {
      out.error(`walkout hint: ${err.stack ?? err}`);
      overflow.push({ viewport: '390×844', screen: '#160: serve hint và số khách bỏ đi', pass: false, detail: 'dừng giữa chừng', fails: [String(err.message ?? err).split('\n')[0]] });
    }
  }),
  job('small:panels', async ({ browser, overflow, out }) => {
    for (const viewport of LANDSCAPE) {
      const size = `${viewport.width}×${viewport.height}`;
      try {
        await checkLandscapePanels(browser, viewport, overflow);
      } catch (err) {
        out.error(`${size}: ${err.stack ?? err}`);
        overflow.push({ viewport: size, screen: 'Ngang: bảng', pass: false, detail: 'dừng giữa chừng', fails: [String(err.message ?? err).split('\n')[0]] });
      }
    }
    for (const viewport of NARROW) {
      const size = `${viewport.width}×${viewport.height}`;
      try {
        await checkNarrow(browser, viewport, overflow);
      } catch (err) {
        out.error(`${size}: ${err.stack ?? err}`);
        overflow.push({ viewport: size, screen: 'HUD hẹp', pass: false, detail: 'dừng giữa chừng', fails: [String(err.message ?? err).split('\n')[0]] });
      }
    }
  }),
  job('landscape:hud', async ({ browser, mods, overflow, out }) => {
    try {
      await runHudSweep(browser, eventDaySave(mods, true), overflow);
    } catch (err) {
      out.error(`HUD sweep: ${err.stack ?? err}`);
      overflow.push({ viewport: '320–1440 px', screen: 'HUD quét bề ngang', pass: false, detail: 'dừng giữa chừng', fails: [String(err.message ?? err).split('\n')[0]] });
    }
  }),
  job('landscape:dock', async ({ browser, overflow, out }) => {
    for (const viewport of LANDSCAPE) {
      const size = `${viewport.width}×${viewport.height}`;
      try {
        await checkLandscapeDock(browser, viewport, overflow);
      } catch (err) {
        out.error(`${size}: ${err.stack ?? err}`);
        overflow.push({ viewport: size, screen: 'Ngang: dock', pass: false, detail: 'dừng giữa chừng', fails: [String(err.message ?? err).split('\n')[0]] });
      }
    }
  }),
  job('landscape:report', async ({ browser, mods, overflow, out }) => {
    let weekEnd = null;
    try {
      weekEnd = weekEndSave(mods);
    } catch (err) {
      out.error(`week-end save: ${err.stack ?? err}`);
      overflow.push({ viewport: '—', screen: 'Ngang: save cuối tuần', pass: false, detail: 'không dựng được', fails: [String(err.message ?? err).split('\n')[0]] });
    }
    for (const viewport of weekEnd ? LANDSCAPE_REPORT : []) {
      const size = `${viewport.width}×${viewport.height}`;
      try {
        await checkLandscapeReport(browser, viewport, weekEnd, overflow);
      } catch (err) {
        out.error(`${size}: ${err.stack ?? err}`);
        overflow.push({ viewport: size, screen: 'Ngang: báo cáo', pass: false, detail: 'dừng giữa chừng', fails: [String(err.message ?? err).split('\n')[0]] });
      }
    }
  }),
  job('small:touch', async ({ browser, overflow, out }) => {
    for (const viewport of KEY_HINT_SCREENS) {
      const size = `${viewport.width}×${viewport.height}`;
      try {
        await checkKeyHints(browser, viewport, overflow);
      } catch (err) {
        out.error(`key hints ${size}: ${err.stack ?? err}`);
        overflow.push({ viewport: size, screen: '#202: gợi ý phím', pass: false, detail: 'dừng giữa chừng', fails: [String(err.message ?? err).split('\n')[0]] });
      }
    }
    try {
      await checkPinch(browser, overflow);
    } catch (err) {
      out.error(`pinch: ${err.stack ?? err}`);
      overflow.push({ viewport: '390×844', screen: 'Kẹp hai ngón', pass: false, detail: 'dừng giữa chừng', fails: [String(err.message ?? err).split('\n')[0]] });
    }
  }),
];

async function main() {
  const jobs = pickJobs(JOBS, ONLY);
  if (CHANGED_FILES && jobs.length === 0) {
    console.log('Không file giao diện nào khác origin/main: không có phần nào để đo.');
    return;
  }
  if (CHANGED_FILES) console.log(`Phần đo theo file đã đổi: ${ONLY?.join(', ') ?? 'tất cả'}`);
  if (TEXTS.both && !ASKED_LOCALE) console.log('!! Chữ vi và en cùng đổi, lượt này chỉ đo vi. Chạy thêm: npm run layout -- --changed --locale en');
  // One Chrome on the GPU at a time: wait for a running measurement, and keep one from starting while this runs.
  const lock = await acquirePerfLock(ROOT, { label: `check-layout${ONLY ? ` LAYOUT_ONLY=${ONLY.join(',')}` : ''}` });
  console.log(`Cỡ chữ: ${TEXT_SIZE_LABEL} (LAYOUT_TEXT_SIZE)`);
  console.log(`Ngôn ngữ: ${LOCALE} (LAYOUT_LOCALE hoặc --locale)`);
  console.log(`Số phần chạy cùng lúc: ${LIMIT} (LAYOUT_JOBS)`);
  i18n = await loadCatalogue(ROOT);
  console.log(`Bề rộng chữ: ${FONTS === 'linux' ? 'như CI (Linux)' : 'của máy này'} (LAYOUT_FONTS)`);
  if (LETTER_SPACING) console.log(`Giãn chữ: ${LETTER_SPACING} (LAYOUT_LETTER_SPACING)`);
  const open = async () => {
    const browser = OFFLINE ? offlineBrowser() : await launchBrowser({ headless: process.env.LAYOUT_HEADED !== '1' });
    if (LETTER_SPACING) spaceLetters(browser, LETTER_SPACING);
    if (!DRAW) skipDrawing(browser);
    return browser;
  };
  const rows = await withPreview(startPreview, open, async (browser) => {
    const has = (...parts) => jobs.some((j) => parts.includes(partOf(j.name)));
    const mods = has('day', 'event', 'prep', 'styles', 'challenge', 'consent', 'report', 'menu', 'reset', 'landscape', 'lost', 'update', 'guests', 'hire', 'street') ? await loadTree() : null;
    const report = has('day', 'consent', 'report', 'guests') ? firstDaySave(mods) : null;
    return runJobs(jobs, { limit: LIMIT, ctx: { browser, mods, report } });
  }).finally(lock.release);
  const { overflow, shift } = rows;
  printTable('Tràn ngang', overflow);
  printTable('CLS bảng Kho', shift);
  const failed = [...overflow, ...shift].filter((r) => !r.pass).length;
  console.log(`\n${failed === 0 ? 'PASS' : `FAIL: ${failed}`} / ${overflow.length + shift.length} checks · Cỡ chữ ${TEXT_SIZE_LABEL}`);
  if (failed > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
