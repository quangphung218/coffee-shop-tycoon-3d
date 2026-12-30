// #264 slices 2 and 3: the light and the shadows of the shop, before (--base)
// and after, at noon, 18:45, 21:00 and on a rainy afternoon, on a phone and a
// desktop, at Vừa and Thấp (Cao with --only high): the whole shop and a close
// view of the tables and the counter. Run through
//   npm run media -- --scenario light --base <commit> --out /tmp/light-shots
// Files (JPEG): <whole|close>-<HHMM>-<weather>-<quality>-<w>x<h>-<before|after>.jpg
import { PHONE } from '../lib/capture.mjs';
import { SEED, saveText, sceneState } from '../lib/saves.mjs';

const DESKTOP = { width: 1440, height: 900 };
/** `at` is the HUD time of the picture; the save starts LEAD minutes before it. */
const LEAD = 6;
const TIMES = [
  { at: 12 * 60, name: '1200', weather: 'sunny' },
  { at: 18 * 60 + 45, name: '1845', weather: 'sunny' },
  { at: 21 * 60, name: '2100', weather: 'sunny' },
  { at: 17 * 60, name: '1700', weather: 'rainy' },
  // The street lamps glow all day in the rain (lightingAt): noon must not look like the evening.
  { at: 12 * 60, name: '1200r', weather: 'rainy' },
];
/** Last minute the played shop is still full. */
const LAST_FULL = 19 * 60 + 30;
const QUALITIES = ['medium', 'low', 'high'];
/** A grown shop: every kind of piece that stands on the floor or the counter. */
const SHOP = {
  shopLevel: 8,
  money: 1_000_000_000,
  tickets: 400,
  gifts: 2,
  buy: { big_counter: 1, paintings: 1, plants: 3, fast_machine: 1, grinder: 1, bookshelf: 1, lights: 1, tables: 2 },
};
const FOCUS = { x: 0.4, y: 0.6, z: 0.2 };

const id = (t) => `${t.name}-${t.weather}`;
const steps = [];
for (const quality of QUALITIES) {
  for (const t of TIMES) {
    for (const viewport of [PHONE, DESKTOP]) {
      for (const [build, when] of [['base', 'before'], ['cur', 'after']]) {
        const phone = viewport === PHONE;
        const file = (view) => `${view}-${id(t)}-${quality}-${viewport.width}x${viewport.height}-${when}.jpg`;
        const step = { kind: 'shot', build, save: id(t), viewport, dpr: phone ? 2 : 1, quality, tags: [quality, when, t.name] };
        steps.push({ ...step, id: file('whole'), tags: [...step.tags, 'whole'], shot: 'scene', opts: { file: file('whole'), jpegQuality: 85 } });
        steps.push({ ...step, id: file('close'), tags: [...step.tags, 'close'], shot: 'close', opts: { focus: FOCUS, ppm: phone ? 105 : 170, file: file('close') } });
      }
    }
  }
}

export default {
  id: 'light',
  out: 'docs/media/light',
  base: null,
  tags: [...QUALITIES, 'before', 'after', 'whole', 'close', ...TIMES.map((t) => t.name)],
  saves(mods) {
    const saves = {};
    for (const t of TIMES) {
      const minute = t.at - LEAD;
      // The played shop is empty and closed before 21:00: take it with its guests and move the clock.
      const s = sceneState(mods, { ...SHOP, weather: t.weather, minute: Math.min(minute, LAST_FULL) }, SEED);
      s.minute = minute;
      saves[id(t)] = saveText(mods.save, s);
    }
    return { saves, info: Object.keys(saves).join(', ') };
  },
  steps,
};
