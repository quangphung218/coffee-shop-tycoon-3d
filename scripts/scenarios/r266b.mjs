// #266, slices 2 and 3: the hair and the espresso machine of Blender against
// the ones from code (--base), at Vừa, at 12:00 and 18:45, in four sizes.
// `whole` has the shop as people play it, `hair` guests with the four styles
// from near, `machine` the machine while it makes a hot drink, `levels` an
// empty shop with each level of the machine, `others` the fast machine next
// to it, at Vừa and at Thấp. Run through
//   npm run media -- --scenario r266b --base <commit> --out /tmp/blender2-shots
// Files (JPEG): <tag>-<HHMM or level>-<w>x<h>-<before|after>.jpg
// The triangles of a frame are in r266.mjs (`--only cost`).
import { PHONE } from '../lib/capture.mjs';
import { SEED, autoPlay, saveText, sceneState } from '../lib/saves.mjs';

const SMALL = { width: 360, height: 800 };
const TABLET = { width: 768, height: 1024 };
const DESKTOP = { width: 1440, height: 900 };
const TIMES = [
  { name: '1200', minute: 11 * 60 + 52 },
  { name: '1845', minute: 18 * 60 + 37 },
];
const LEVELS = [0, 1, 2, 3];
const BUILDS = [
  ['base', 'before'],
  ['cur', 'after'],
];
/** Minutes the guests of `hair` must stay where they sit, and the drink of `machine` on the machine, from the save on. */
const STAYS = 7;
const WAIT_MINUTES = 60;
/** Where the camera looks, per save; from the first build that plays it. */
const spots = {};

const next = (mods, s) => {
  autoPlay(mods, s);
  mods.sim.step(s, 1);
  s.events = [];
};
const seated = (s) => s.customers.filter((c) => c.tableId !== null && (c.state === 'waiting' || c.state === 'drinking'));

/** Plays on until four guests sit for a while, and gives everyone one of the four styles: no beanie, and each style at the tables. */
function withStyles(mods, scene) {
  const s = sceneState(mods, scene, SEED);
  for (let i = 0; i < WAIT_MINUTES; i++, next(mods, s)) {
    const ahead = structuredClone(s);
    for (let k = 0; k < STAYS; k++) next(mods, ahead);
    const stay = seated(s).filter((c) => seated(ahead).some((a) => a.id === c.id));
    if (stay.length < 4) continue;
    const order = [...stay, ...s.customers.filter((c) => !stay.includes(c))];
    order.forEach((c, n) => {
      c.look = [0, 1, 2, 3, 5, 6, 7, 8][n % 8];
      c.persona = ['office', 'student', 'connoisseur', 'family'][n % 4];
    });
    const at = stay.slice(0, 4).map((c) => s.tables.find((t) => t.id === c.tableId).pos);
    return { s, spot: { x: at.reduce((a, p) => a + p.x, 0) / 4, y: 0.8, z: at.reduce((a, p) => a + p.z, 0) / 4 } };
  }
  throw new Error(`r266b: no four guests sit for ${STAYS} minutes after ${scene.minute}`);
}

/** Plays on until a drink has just gone on the machine. */
function brewing(mods, scene) {
  const s = sceneState(mods, scene, SEED);
  for (let i = 0; i < WAIT_MINUTES; i++, next(mods, s)) if (s.orders.some((o) => o.status === 'brewing')) return s;
  throw new Error(`r266b: nothing on the machine after ${scene.minute}`);
}

const steps = [];
const add = (tag, name, viewport, save, shot, opts, quality = 'medium') => {
  for (const [build, when] of BUILDS) {
    const file = `${tag}-${name}-${viewport.width}x${viewport.height}-${when}.jpg`;
    const models = build === 'cur' && quality !== 'low';
    steps.push({ kind: 'shot', id: file, build, save, viewport, dpr: viewport === DESKTOP ? 1 : 2, quality, tags: [tag], shot, opts: () => ({ file, models, settleMs: 1500, ...opts() }) });
  }
};
const near = (viewport) => (viewport.width < 500 ? 130 : 230);
for (const viewport of [SMALL, PHONE, TABLET, DESKTOP]) {
  for (const t of TIMES) {
    add('whole', t.name, viewport, t.name, 'scene', () => ({ jpegQuality: 88 }));
    add('hair', t.name, viewport, t.name, 'close', () => ({ focus: spots[t.name], ppm: near(viewport) }));
    add('machine', t.name, viewport, `brew-${t.name}`, 'close', () => ({ focus: spots.machine, ppm: near(viewport) * 1.3 }));
  }
}
for (const level of LEVELS) for (const viewport of [PHONE, DESKTOP]) add('levels', `level${level}`, viewport, `level${level}`, 'close', () => ({ focus: spots.machine, ppm: near(viewport) * 1.6 }));
// The fast machine has the red of level 1 too, and at Thấp every shape is from code.
for (const quality of ['medium', 'low']) add('others', quality, DESKTOP, 'fast', 'close', () => ({ focus: spots.machine, ppm: 200 }), quality);

export default {
  id: 'r266b',
  out: 'docs/media/r266b',
  base: null,
  tags: ['whole', 'hair', 'machine', 'levels', 'others'],
  saves(mods) {
    const saves = {};
    spots.machine = { x: -1, y: 1.25, z: -3.3 };
    for (const t of TIMES) {
      const { s, spot } = withStyles(mods, { weather: 'sunny', minute: t.minute });
      spots[t.name] ??= spot;
      saves[t.name] = saveText(mods.save, s);
      saves[`brew-${t.name}`] = saveText(mods.save, brewing(mods, { weather: 'sunny', minute: t.minute, shopLevel: 8, money: 1_000_000_000, tickets: 400, buy: { better_machine: 1 } }));
    }
    const empty = (buy) => {
      const s = sceneState(mods, { weather: 'sunny', minute: 12 * 60, shopLevel: 8, money: 1_000_000_000, tickets: 400, buy }, SEED);
      // Nobody in front of it.
      Object.assign(s, { customers: [], orders: [], staff: [], playerTasks: [] });
      return saveText(mods.save, s);
    };
    for (const level of LEVELS) saves[`level${level}`] = empty({ better_machine: level });
    saves.fast = empty({ better_machine: 1, fast_machine: 1 });
    return { saves, info: Object.entries(spots).map(([k, p]) => `${k} at ${p.x.toFixed(2)}, ${p.z.toFixed(2)}`).join('; ') };
  },
  steps,
};
