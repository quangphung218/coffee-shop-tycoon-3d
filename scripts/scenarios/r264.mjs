// #264 slice 1 boards (people with elbows and knees): the base commit on the
// left, the working tree on the right, each build on its own save of the same
// day. Run through `npm run media -- --scenario r264 --out <dir>`; --only
// shop,near,dusk narrows the run, R264_SAVES_ONLY=1 plays the saves and stops.
// Files (JPEG, docs/media/r264): shop-<w>-before-after-r264.jpg (noon, whole
// shop), dusk-<w>-before-after-r264.jpg (19:30) and
// near-1440-before-after-r264.jpg (noon, close to the tables and the counter),
// at 390×844 and 1440×900. See docs/media.md.
import { PHONE } from '../lib/capture.mjs';
import { SEED, sceneSavesOf } from '../lib/saves.mjs';

const BASE = process.env.R264_BASE ?? 'f5a903a';
const seed = Number(process.env.R264_SEED ?? SEED);
const WIDE = { width: 1440, height: 900 };
const VIEWS = [PHONE, WIDE];
const TIMES = [
  { tag: 'shop', id: 'noon', weather: 'sunny', minute: 12 * 60, name: '12:00, nắng' },
  { tag: 'dusk', id: 'dusk', weather: 'sunny', minute: 19 * 60 + 30, name: '19:30, nắng' },
];
/** Close views, CSS px per metre and the points in metres: the tables, then the queue and the counter. */
const PPM = 170;
const NEAR = [
  { id: 'tables', focus: { x: 0, y: 0.7, z: 1.6 }, name: 'Bàn' },
  { id: 'counter', focus: { x: 0.4, y: 0.8, z: -1.6 }, name: 'Quầy' },
];
const BUILDS = ['base', 'cur'];
const whole = (v) => ({ x: 0, y: 0, w: v.width, h: v.height });
const who = (build) => (build === 'base' ? 'Trước · {base}' : 'Sau · {head}');

const timeSteps = TIMES.flatMap((t) =>
  VIEWS.flatMap((v) => [
    ...BUILDS.map((build) => ({ kind: 'shot', id: `${t.tag}-${build}-${v.width}`, build, shot: 'scene', save: t.id, viewport: v, dpr: v === PHONE ? 2 : 1, tags: [t.tag], opts: { settleMs: 6000 } })),
    {
      kind: 'board',
      tags: [t.tag],
      file: `${t.tag}-${v.width}-before-after-r264.jpg`,
      width: v === PHONE ? 1000 : 1900,
      rows: ({ results }) => [
        {
          crop: whole(v),
          dpr: v === PHONE ? 2 : 1,
          panels: BUILDS.map((build) => ({ png: results[`${t.tag}-${build}-${v.width}`].png, title: `${who(build)} · ${v.width}×${v.height}`, caption: `${t.name}, HUD ${results[`${t.tag}-${build}-${v.width}`].clock}` })),
        },
      ],
    },
  ]),
);

const nearSteps = [
  ...NEAR.flatMap((n) => BUILDS.map((build) => ({ kind: 'shot', id: `near-${n.id}-${build}`, build, shot: 'close', save: 'noon', viewport: WIDE, dpr: 1, tags: ['near'], opts: { settleMs: 6000, focus: n.focus, ppm: PPM } }))),
  {
    kind: 'board',
    tags: ['near'],
    file: 'near-1440-before-after-r264.jpg',
    width: 1900,
    rows: ({ results }) =>
      NEAR.map((n) => ({
        crop: whole(WIDE),
        dpr: 1,
        panels: BUILDS.map((build) => ({ png: results[`near-${n.id}-${build}`].png, title: `${who(build)} · ${n.name}`, caption: `12:00, nắng, ${PPM} px mỗi mét, HUD ${results[`near-${n.id}-${build}`].clock}` })),
      })),
  },
];

export default {
  id: 'r264',
  out: 'docs/media/r264',
  base: BASE,
  tags: ['shop', 'dusk', 'near'],
  savesOnlyEnv: 'R264_SAVES_ONLY',
  saves(mods) {
    const saves = sceneSavesOf(mods, TIMES.map(({ id, weather, minute }) => ({ id, weather, minute })), { seed });
    return { saves, info: Object.entries(saves).map(([id, s]) => `${id}: ${s.info}`).join('; ') };
  },
  steps: [...timeSteps, ...nearSteps],
};
