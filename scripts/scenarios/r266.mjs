// #266: the chair of Blender against the one from code (--base), at Vừa, at
// 12:00 and 18:45, on a phone, a tablet and a desktop: the whole shop, and a
// close view of a table where a guest dressed as a student sits (their backpack must not show). `tiers` has the
// close view at look tiers 2 and 3, `cost` counts the triangles of a frame of
// the noon scene at Thấp, Vừa and Cao, and of a shop with every table. Run through
//   npm run media -- --scenario r266 --base <commit> --out /tmp/blender1-shots
// Files (JPEG): <whole|close|tier2|tier3>-<HHMM>-<w>x<h>-<before|after>.jpg
import { PHONE } from '../lib/capture.mjs';
import { SCENES, SEED, autoPlay, saveText, sceneState } from '../lib/saves.mjs';

const TABLET = { width: 768, height: 1024 };
const DESKTOP = { width: 1440, height: 900 };
const TIMES = [
  { name: '1200', minute: 11 * 60 + 52 },
  { name: '1845', minute: 18 * 60 + 37 },
];
/** Levels of `tables` at which the chairs get look tiers 2 and 3. */
const TIERS = [
  { name: 'tier2', tables: 3 },
  { name: 'tier3', tables: 6 },
];
const BUILDS = [
  ['base', 'before'],
  ['cur', 'after'],
];
/** Most triangles in a frame of the noon scene (#264). */
const FRAME = 150_000;
/** Minutes the guest must stay on the chair from the save on: loading and the wait of the shot take less. */
const STAYS = 8;
const WAIT_MINUTES = 30;
/** Table of the student of each save, from the first build that plays it. */
const seats = {};

const seated = (s, id) => s.customers.find((c) => (id === undefined || c.id === id) && c.tableId !== null && (c.state === 'waiting' || c.state === 'drinking'));

/** Plays on from the scene until a guest has sat down for a while, and gives them the backpack of a student. */
function withStudent(mods, scene) {
  const s = sceneState(mods, scene, SEED);
  const next = (st) => {
    autoPlay(mods, st);
    mods.sim.step(st, 1);
    st.events = [];
  };
  for (let i = 0; i < WAIT_MINUTES; i++, next(s)) {
    for (const c of s.customers) {
      if (!seated(s, c.id)) continue;
      const ahead = structuredClone(s);
      for (let k = 0; k < STAYS; k++) next(ahead);
      if (!seated(ahead, c.id)) continue;
      c.persona = 'student';
      return { s, table: s.tables.find((t) => t.id === c.tableId).pos };
    }
  }
  throw new Error(`r266: nobody sits for ${STAYS} minutes after ${scene.minute}`);
}

const steps = [];
for (const viewport of [PHONE, TABLET, DESKTOP]) {
  const dpr = viewport === DESKTOP ? 1 : 2;
  const size = `${viewport.width}x${viewport.height}`;
  for (const t of TIMES) {
    for (const [build, when] of BUILDS) {
      const step = { kind: 'shot', build, save: t.name, viewport, dpr, quality: 'medium' };
      steps.push({ ...step, id: `whole-${t.name}-${size}-${when}`, tags: ['whole'], shot: 'scene', opts: { file: `whole-${t.name}-${size}-${when}.jpg`, jpegQuality: 88, settleMs: 3000, models: build === 'cur' } });
      steps.push({ ...step, id: `close-${t.name}-${size}-${when}`, tags: ['close'], shot: 'close', opts: () => ({ focus: { ...seats[t.name], y: 0.6 }, ppm: viewport === PHONE ? 130 : 230, file: `close-${t.name}-${size}-${when}.jpg`, settleMs: 3000, models: build === 'cur' }) });
    }
  }
}
for (const t of TIERS) {
  for (const [build, when] of BUILDS) {
    const file = `${t.name}-1200-1440x900-${when}.jpg`;
    steps.push({ kind: 'shot', id: file, build, save: t.name, viewport: DESKTOP, dpr: 1, quality: 'medium', tags: ['tiers'], shot: 'close', opts: () => ({ focus: { ...seats[t.name], y: 0.6 }, ppm: 230, file, settleMs: 3000, models: build === 'cur' }) });
  }
}
for (const [save, quality] of [['cost', 'low'], ['cost', 'medium'], ['cost', 'high'], ['full', 'medium'], ['full', 'high']]) {
  for (const [build, when] of BUILDS) {
    steps.push({
      kind: 'shot',
      id: `${save}-${quality}-${when}`,
      build,
      save,
      viewport: DESKTOP,
      dpr: 1,
      quality,
      tags: ['cost'],
      shot: 'scene',
      opts: { settleMs: 5000, cost: true, models: build === 'cur' && quality !== 'low' },
      log: (r) => `${save} ${quality} ${when}: ${r.cost.triangles} triangles, ${r.cost.calls} draw calls (most in 1 s)`,
      check: (r) => (save === 'cost' && r.cost.triangles > FRAME ? `${quality} ${when}: over ${FRAME} triangles` : null),
    });
  }
}

export default {
  id: 'r266',
  out: 'docs/media/r266',
  base: null,
  tags: ['whole', 'close', 'tiers', 'cost'],
  saves(mods) {
    const saves = { cost: saveText(mods.save, sceneState(mods, { weather: 'sunny', minute: 12 * 60 }, SEED)) };
    const minutes = {};
    // Every table the shop can have, at the highest look tier.
    saves.full = saveText(mods.save, sceneState(mods, SCENES['full-shop'], SEED));
    const add = (name, scene) => {
      const { s, table } = withStudent(mods, scene);
      minutes[name] = s.minute;
      seats[name] ??= { x: table.x, z: table.z };
      saves[name] = saveText(mods.save, s);
    };
    for (const t of TIMES) add(t.name, { weather: 'sunny', minute: t.minute });
    for (const t of TIERS) add(t.name, { weather: 'sunny', minute: 12 * 60, shopLevel: 8, money: 1_000_000_000, tickets: 400, buy: { tables: t.tables } });
    return { saves, info: Object.entries(seats).map(([k, p]) => `${k} at ${p.x}, ${p.z}, minute ${minutes[k]}`).join('; ') };
  },
  steps,
};
