#!/usr/bin/env node
// Measures what the player hears, from the real audio code, in one command:
//
//   npm run audio [-- --base <git-ref>] [--wav <folder>] [--only <scene,scene>] [--seed <n>]
//
// The sim of this checkout plays each scene of SCENES and its events are kept
// frame by frame, at 60 frames a second and the scene's game speed, with the
// shop of that frame (shopNow() in src/game.ts). The page
// then runs createAudio() of src/audio on an OfflineAudioContext that stops at
// each of those frames, as main.ts does live, so the result does not depend on
// how fast this machine is. --base also renders the src/audio of <git-ref> with the same
// events. No speaker is used and no time is measured, so the perf lock is not
// taken.
//
// Per scene: sounds a second (one event that makes a sound counts as one), the
// most in any one second, the share that repeats the same sound within 1 s,
// loudness (integrated LUFS, ITU-R BS.1770-4) and true peak (4x oversampled).
// The music and the room are in the levels, not in the number of sounds.
// --wav writes each render as a 16-bit WAV file to listen to.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { launchBrowser } from './lib/browser.mjs';
import { autoPlay, loadSim, newGame, playDay, playToReport } from './lib/saves.mjs';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
/** Frames a second, and game minutes a real second at 1x (GAME_MINUTES_PER_SECOND in src/main.ts). */
const FPS = 60;
const MINUTES_PER_SECOND = 2;
const RATE = 48000;
/** Default sliders (DEFAULT_SETTINGS in src/save/settings.ts). */
const VOLUMES = { music: 0.5, sfx: 0.8 };
/** Measured after the last frame of a scene that ends with the day, for the sounds that still ring, s. */
const TAIL_S = 4;
/**
 * Played before a scene that starts mid-day and left out of every number, s:
 * longer than the longest gap between two of a sound. Without it a short scene
 * starts with every sound free to play, which no moment of a real day does.
 */
const LEAD_S = 6;
/** Scenes rendered at the same time. */
const PAGES = 3;
/** Day 21: a shop that three weeks of play have filled. */
const BUSY_DAY = 21;
const BUSY_TEAM = ['cleaner', 'barista'];

/** `from`, `to`: game minutes of day 21 to hear; `to` null: until the report. `skip`: Tua from `from`. `cups`: the week summary opens 3 s after the report, with that many. `levelUp`: that day also levels up. */
const SCENES = {
  'day-8x': { title: 'Day 21, 8x', speed: 8, from: 420, to: null },
  'rush-8x': { title: 'Rush, 8x', speed: 8, from: 660, to: 780 },
  'day-2x': { title: 'Day 21, 2x', speed: 2, from: 420, to: null },
  'day-1x': { title: 'Day 21, 1x', speed: 1, from: 420, to: null },
  'morning-1x': { title: 'Morning, 1x', speed: 1, from: 420, to: 480 },
  'evening-2x': { title: 'Rainy evening, 2x', speed: 2, from: 1110, to: 1200, weather: 'rainy' },
  'end-1x': { title: 'End of the day, 1x', speed: 1, from: 1200, to: null },
  'levelup-1x': { title: 'Level up, 1x', speed: 1, from: 1200, to: null, levelUp: true },
  'week-1x': { title: 'End of the week, 3 cups', speed: 1, from: 1200, to: null, cups: 3 },
  skip: { title: 'Skip to the end', speed: 1, from: 720, to: null, skip: true },
  'skip-levelup': { title: 'Skip, level up', speed: 1, from: 720, to: null, skip: true, levelUp: true },
};

/** The shop is told again at least this often, frames: its music follows the hour. */
const TELL_EVERY = 15;

/** The morning of day 21 in preparation: four staff, 20 days played. */
function busyMorning(mods, seed) {
  const s = newGame(mods, seed);
  playDay(mods, s, {});
  playToReport(mods, s, BUSY_DAY - 1);
  s.money = Math.max(s.money, 20_000_000);
  s.shopLevel = Math.max(s.shopLevel, 8);
  s.events = [];
  if (!mods.sim.dispatch(s, { type: 'next_day' })) throw new Error('next_day refused');
  for (const role of BUSY_TEAM) {
    const c = s.candidates[0];
    if (c) mods.sim.dispatch(s, { type: 'hire_staff', candidateId: c.id, role });
  }
  mods.sim.dispatch(s, { type: 'apply_restock' });
  return s;
}

/** One entry per frame with an event or another number of guests: `{ at, events, shop }`, `at` in real seconds; `{ at, cups }` opens the week summary. */
function playScene(mods, morning, scene) {
  const s = structuredClone(morning);
  if (scene.weather) s.weather = scene.weather;
  s.events = [];
  const frames = [];
  let frame = 0;
  let guests = -1;
  const take = () => {
    const shop = mods.game.shopNow(s, scene.skip === true);
    if (s.events.length > 0 || shop.guests !== guests || frame % TELL_EVERY === 0) frames.push({ at: frame / FPS, events: s.events, shop });
    guests = shop.guests;
    s.events = [];
    frame += 1;
  };
  if (!mods.sim.dispatch(s, { type: 'start_day' })) throw new Error('start_day refused');
  const lead = scene.skip || scene.from <= 420 ? 0 : LEAD_S;
  while (s.minute < scene.from - lead * MINUTES_PER_SECOND * scene.speed) {
    s.events = [];
    autoPlay(mods, s);
    mods.sim.step(s, 1);
  }
  if (scene.levelUp) s.xp += 1_000_000;
  else s.xp = 0;
  while (s.phase !== 'report' && (scene.to === null || s.minute < scene.to)) {
    if (!scene.skip) autoPlay(mods, s);
    mods.sim.step(s, scene.skip ? 4 : (MINUTES_PER_SECOND * scene.speed) / FPS);
    take();
  }
  take();
  if (scene.cups !== undefined) {
    frame += 3 * FPS;
    frames.push({ at: frame / FPS, cups: scene.cups });
  }
  return { frames, lead, seconds: frame / FPS, tail: scene.to === null ? TAIL_S : 0 };
}

/** src/audio of `root` as one script that sets window.audioCode. */
async function bundleAudio(root) {
  const out = await build({
    stdin: { contents: `export * from ${JSON.stringify(join(root, 'src/audio/index.ts'))};`, resolveDir: root, loader: 'ts' },
    bundle: true,
    write: false,
    format: 'iife',
    globalName: 'audioCode',
    target: 'es2022',
  });
  return out.outputFiles[0].text;
}

/** src/ of `ref` in a temp folder. */
function exportRef(ref) {
  const dir = mkdtempSync(join(tmpdir(), 'cst3d-audio-'));
  const tar = spawnSync('git', ['archive', '--format=tar', ref, 'src'], { cwd: ROOT, maxBuffer: 1 << 30 });
  if (tar.status !== 0) throw new Error(`git archive ${ref} failed: ${tar.stderr}`);
  const x = spawnSync('tar', ['-xf', '-', '-C', dir], { input: tar.stdout });
  if (x.status !== 0) throw new Error(`tar failed: ${x.stderr}`);
  return dir;
}

/** In the page: plays `frames` through createAudio() and returns the sounds heard and the levels. */
async function renderInPage({ frames, lead, seconds, volumes, rate, tail, wav }) {
  const length = Math.ceil((seconds + tail) * rate);
  const offline = new OfflineAudioContext(2, length, rate);
  // The offline context says 'suspended' while it waits for a frame; to the game it runs.
  Object.defineProperty(offline, 'state', { get: () => 'running' });
  // The sources each call starts, to tell which events made a sound. A loop is the room.
  let started = 0;
  for (const make of ['createOscillator', 'createBufferSource']) {
    const real = offline[make].bind(offline);
    offline[make] = () => {
      const node = real();
      const start = node.start.bind(node);
      node.start = (...a) => {
        if (!node.loop) started += 1;
        start(...a);
      };
      return node;
    };
  }
  // The same variation in every run.
  let seed = 1;
  Math.random = () => {
    seed = (Math.imul(seed, 48271) >>> 0) % 2147483647;
    return seed / 2147483647;
  };
  window.AudioContext = function () {
    return offline;
  };
  const timers = [];
  window.setInterval = (fn) => timers.push(fn);
  // Idle work is done before the first frame.
  window.setTimeout = (fn) => (fn(), 0);

  const audio = window.audioCode.createAudio(volumes);
  audio.setMusic(true);
  audio.unlock();
  const sounds = [];
  const { soundForEvent, soundsForEvents } = window.audioCode;
  /** Hands `events` to the audio; when that starts anything, `names` were heard. */
  const give = (events, names, at, shop) => {
    const before = started;
    audio.handleEvents(events, shop);
    if (started > before) for (const name of names) sounds.push({ name, at });
  };
  const jobs = frames.map((f) => ({
    at: f.at,
    run() {
      if (f.cups !== undefined) {
        // The audio of a base before #276 has no such sound.
        const before = started;
        try {
          audio.play('week', f.cups);
        } catch {}
        if (started > before) sounds.push({ name: 'week', at: f.at });
        return;
      }
      const { shop } = f;
      // Alone, each event tells which sound it made. The end of a day decides on its notices and its level-up together.
      const last = f.events.some((e) => e.type === 'dayEnded');
      const end = f.events.filter((e) => last && ['level_up', 'dayEnded', 'notify', 'low_stock'].includes(e.type));
      for (const e of f.events) if (!end.includes(e)) give([e], [soundForEvent(e)], f.at, shop);
      if (end.length > 0) give(end, new Set(soundsForEvents(end, shop.skipping)), f.at, shop);
      // The room and the music follow the shop in a frame with no event too.
      if (f.events.length === 0) audio.handleEvents([], shop);
    },
  }));
  for (let t = 0.25; t < seconds + tail; t += 0.25) jobs.push({ at: t, run: () => timers.forEach((fn) => fn()) });
  jobs.sort((a, b) => a.at - b.at);
  // One stop for each block of 128 samples that has work.
  const stops = new Map();
  for (const j of jobs) {
    const block = Math.floor((j.at * rate) / 128);
    if (!stops.has(block)) stops.set(block, []);
    stops.get(block).push(j);
  }
  for (const [block, due] of stops) {
    void offline.suspend((block * 128) / rate).then(() => {
      for (const j of due) j.run();
      return offline.resume();
    });
  }
  const buffer = await offline.startRendering();
  const channels = [0, 1].map((c) => buffer.getChannelData(c).subarray(lead * rate));
  return { sounds: sounds.filter((s) => s.at >= lead), lufs: loudness(channels, rate), peakDb: truePeak(channels), wav: wav ? toWav(channels, rate) : null };

  /** Integrated loudness, ITU-R BS.1770-4: K-weighting, 400 ms blocks every 100 ms, gates at -70 LUFS and 10 LU under the mean. */
  function loudness(chs, fs) {
    const filter = (x, [b0, b1, b2, a1, a2]) => {
      const y = new Float64Array(x.length);
      let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
      for (let i = 0; i < x.length; i++) {
        const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
        x2 = x1; x1 = x[i]; y2 = y1; y1 = v;
        y[i] = v;
      }
      return y;
    };
    // Coefficients of the standard, for 48 kHz.
    if (fs !== 48000) throw new Error('loudness() needs 48 kHz');
    const k = chs.map((c) => filter(filter(c, [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585]), [1, -2, 1, -1.99004745483398, 0.99007225036621]));
    const size = 0.4 * fs;
    const powers = [];
    for (let from = 0; from + size <= k[0].length; from += 0.1 * fs) {
      let sum = 0;
      for (const c of k) for (let i = from; i < from + size; i++) sum += c[i] * c[i];
      powers.push(sum / size);
    }
    const lufs = (p) => -0.691 + 10 * Math.log10(p);
    const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
    const loud = powers.filter((p) => lufs(p) > -70);
    if (loud.length === 0) return -Infinity;
    const gate = lufs(mean(loud)) - 10;
    return lufs(mean(loud.filter((p) => lufs(p) > gate)));
  }

  /** Highest level between the samples too, dB: 4x oversampling with a 24-tap windowed sinc. */
  function truePeak(chs) {
    const TAPS = 12;
    const phases = [1, 2, 3].map((p) => {
      const h = [];
      for (let n = -TAPS + 1; n <= TAPS; n++) {
        const x = n - p / 4;
        h.push((Math.sin(Math.PI * x) / (Math.PI * x)) * (0.5 + 0.5 * Math.cos((Math.PI * x) / TAPS)));
      }
      return h;
    });
    let peak = 0;
    for (const c of chs) {
      for (let i = 0; i < c.length; i++) {
        const a = Math.abs(c[i]);
        if (a > peak) peak = a;
        // Only near a high sample can the curve between samples be the highest.
        if (a < peak * 0.7) continue;
        for (const h of phases) {
          let v = 0;
          for (let n = 0; n < h.length; n++) v += h[n] * (c[i + n - TAPS + 1] ?? 0);
          if (Math.abs(v) > peak) peak = Math.abs(v);
        }
      }
    }
    return 20 * Math.log10(peak);
  }

  function toWav(chs, fs) {
    const n = chs[0].length;
    const bytes = new DataView(new ArrayBuffer(44 + n * 4));
    const text = (at, s) => [...s].forEach((c, i) => bytes.setUint8(at + i, c.charCodeAt(0)));
    text(0, 'RIFF'); bytes.setUint32(4, 36 + n * 4, true); text(8, 'WAVEfmt ');
    bytes.setUint32(16, 16, true); bytes.setUint16(20, 1, true); bytes.setUint16(22, 2, true);
    bytes.setUint32(24, fs, true); bytes.setUint32(28, fs * 4, true); bytes.setUint16(32, 4, true); bytes.setUint16(34, 16, true);
    text(36, 'data'); bytes.setUint32(40, n * 4, true);
    for (let i = 0; i < n; i++) for (let c = 0; c < 2; c++) bytes.setInt16(44 + i * 4 + c * 2, Math.max(-1, Math.min(1, chs[c][i])) * 32767, true);
    let s = '';
    const u8 = new Uint8Array(bytes.buffer);
    for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode(...u8.subarray(i, i + 32768));
    return btoa(s);
  }
}

/** Sounds a second, the most in any one second and the share that repeats the same sound within 1 s. */
export function countSounds(sounds, seconds) {
  let most = 0;
  let repeats = 0;
  const last = new Map();
  sounds.forEach((s, i) => {
    most = Math.max(most, sounds.slice(i).filter((x) => x.at < s.at + 1).length);
    if (s.at - (last.get(s.name) ?? -Infinity) < 1) repeats += 1;
    last.set(s.name, s.at);
  });
  return { count: sounds.length, perSecond: sounds.length / seconds, most, repeated: sounds.length ? repeats / sounds.length : 0 };
}

async function main(argv) {
  const arg = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : null);
  const base = arg('--base');
  const wavDir = arg('--wav');
  const only = arg('--only')?.split(',');
  for (const id of only ?? []) if (!SCENES[id]) throw new Error(`no scene ${id}; pick from ${Object.keys(SCENES).join(', ')}`);
  if (wavDir) mkdirSync(wavDir, { recursive: true });

  const mods = await loadSim(ROOT, { game: '/src/game.ts' });
  const morning = busyMorning(mods, arg('--seed') === null ? undefined : Number(arg('--seed')));
  const builds = [];
  if (base) {
    const dir = exportRef(base);
    builds.push({ name: base, code: await bundleAudio(dir) });
    rmSync(dir, { recursive: true });
  }
  builds.push({ name: 'this checkout', code: await bundleAudio(ROOT) });

  const browser = await launchBrowser();
  try {
    console.log('| Scene | Audio of | Sounds | Each second | Most in 1 s | Repeated in 1 s | LUFS | True peak |');
    console.log('| --- | --- | --- | --- | --- | --- | --- | --- |');
    const jobs = Object.entries(SCENES)
      .filter(([id]) => !only || only.includes(id))
      .flatMap(([id, scene]) => builds.map((b) => ({ id, scene, b })));
    const rows = [];
    let next = 0;
    // The numbers come from offline renders, so pages at the same time do not change them.
    const worker = async () => {
      while (next < jobs.length) {
        const i = next++;
        const { id, scene, b } = jobs[i];
        const { frames, lead, seconds, tail } = playScene(mods, morning, scene);
        const page = await browser.newPage();
        await page.addScriptTag({ content: b.code });
        const r = await page.evaluate(renderInPage, { frames, lead, seconds, volumes: VOLUMES, rate: RATE, tail, wav: wavDir !== null });
        await page.close();
        const n = countSounds(r.sounds, seconds - lead);
        rows[i] = `| ${scene.title} | ${b.name} | ${n.count} | ${n.perSecond.toFixed(2)} | ${n.most} | ${(n.repeated * 100).toFixed(1)}% | ${r.lufs.toFixed(1)} | ${r.peakDb.toFixed(1)} dB |`;
        if (r.wav) writeFileSync(join(wavDir, `${id}-${b.name.replace(/\W+/g, '-')}.wav`), Buffer.from(r.wav, 'base64'));
      }
    };
    await Promise.all(Array.from({ length: PAGES }, worker));
    for (const row of rows) console.log(row);
  } finally {
    await browser.close();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
