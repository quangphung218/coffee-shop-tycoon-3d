// #257 shots: the objects guests gave the shop, at each counter width (3, 4.5
// and 6 m), at noon and in the evening, on a phone held upright and on its
// side, plus the counter and the back wall close up. Run through
// `npm run media -- --scenario gifts --out <dir>` (= scripts/capture.mjs
// gifts); --saves-only plays the saves and stops; --only w3,w45,w6,close,long
// narrows the run. Files (JPEG):
//   gifts-<width>-<stage>-<HHMM>-<viewport>.jpg   the shop as the player sees it
//   gifts-close-<width>-<stage>-<HHMM>.jpg        the counter and the back wall
//   gifts-long-name-*.jpg                         a shop name of 24 letters
import { PHONE } from '../lib/capture.mjs';
import { SEED, hhmm, saveText, sceneState } from '../lib/saves.mjs';

const seed = Number(process.env.GIFTS_SEED ?? SEED);
const NAME = 'Quán Mây';
/** 24 letters with stacked marks, the longest name the New Game form takes. */
const LONG_NAME = 'Tiệm Cà Phê Nguyễn Huệ Ẫ';
const LANDSCAPE = { width: 844, height: 390 };
const NOON = 12 * 60;
const EVENING = 19 * 60;
const TOOLS = { better_machine: 3, fast_machine: 2, pastry_case: 1, grinder: 1, blender: 1 };
/** Upgrades per counter width: the first days, the second week, the full shop of day 30. */
const WIDTHS = {
  w3: { buy: {} },
  w45: { buy: { big_counter: 1, paintings: 1, plants: 1, fast_machine: 1 } },
  w6: { buy: { big_counter: 2, paintings: 2, plants: 2, bookshelf: 2, expand_area: 2, ice_maker: 1, dishwasher: 1, oven: 1, ...TOOLS } },
};
/** Camera point and zoom of the close shots: the counter, with the back wall above it. */
const FOCUS = { x: 0.2, y: 1.4, z: -2.6 };
const CLOSE_VIEW = { width: 1216, height: 752 };

const saveId = (w, stage, minute) => `${w}-${stage}-${hhmm(minute)}`;

/** The shop with every object at `stage`. */
function giftState(mods, w, stage, minute, name = NAME) {
  const s = sceneState(mods, { weather: 'sunny', minute, shopLevel: 8, money: 1_000_000_000, tickets: 400, buy: WIDTHS[w].buy, gifts: stage }, seed);
  s.shopName = name;
  return s;
}

const TIMES = [[1, NOON], [2, NOON], [2, EVENING]];
const steps = [];
for (const w of Object.keys(WIDTHS)) {
  for (const [stage, minute] of TIMES) {
    const save = saveId(w, stage, minute);
    steps.push({ kind: 'shot', id: `close-${save}`, tags: [w, 'close'], shot: 'close', save, viewport: CLOSE_VIEW, opts: { focus: FOCUS, ppm: 128, file: `gifts-close-${save}.jpg` } });
    if (stage === 1) continue;
    for (const [name, viewport] of [['390x844', PHONE], ['844x390', LANDSCAPE]]) {
      steps.push({ kind: 'shot', id: `${save}-${name}`, tags: [w, 'page'], shot: 'scene', save, viewport, dpr: 2, opts: { file: `gifts-${save}-${name}.jpg` } });
    }
  }
}
steps.push(
  { kind: 'shot', id: 'long', tags: ['long'], shot: 'scene', save: 'long', viewport: PHONE, dpr: 2, opts: { file: 'gifts-long-name-390x844.jpg' } },
  { kind: 'shot', id: 'long-close', tags: ['long'], shot: 'close', save: 'long', viewport: CLOSE_VIEW, opts: { focus: { x: 0, y: 2.6, z: -4.6 }, ppm: 128, file: 'gifts-long-name-close.jpg' } },
);

export default {
  id: 'gifts',
  out: 'docs/media/gifts',
  base: null,
  tags: [...Object.keys(WIDTHS), 'page', 'close', 'long'],
  saves(mods, { only } = {}) {
    const saves = {};
    const wants = (w) => !only || only.some((t) => t === w || t === 'page' || t === 'close');
    for (const w of Object.keys(WIDTHS)) {
      if (wants(w)) for (const [stage, minute] of TIMES) saves[saveId(w, stage, minute)] = saveText(mods.save, giftState(mods, w, stage, minute));
    }
    if (!only || only.includes('long')) saves.long = saveText(mods.save, giftState(mods, 'w6', 2, NOON, LONG_NAME));
    return { saves, info: Object.keys(saves).join(', ') };
  },
  steps,
};
