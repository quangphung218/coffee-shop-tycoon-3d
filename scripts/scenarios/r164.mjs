// #164 / #161 board: the Daily Report on a phone (390×664, iPhone 13 with
// the browser bars) as it comes up at the end of day 1, the base commit on
// the left, the working tree on the right. Run through
// `npm run media -- --scenario r164` (= scripts/capture.mjs r164);
// R164_SAVES_ONLY=1 (or --saves-only) plays the saves and stops. File (JPEG,
// docs/media/r164): report-390-before-after-r164.jpg. See docs/media.md.
//
// The save is #161's: day 1 at 18:30 with 104 g of coffee beans, so the
// stock runs low, then out, before closing: its warning and error toasts do
// not close by themselves. The day ends about 90 game minutes later, at game
// speed 4.
import { grow } from '../lib/board.mjs';
import { SEED, clockOf, newGame, playDay, saveText } from '../lib/saves.mjs';

const BASE = process.env.R164_BASE ?? '1768559';
const seed = Number(process.env.R164_SEED ?? SEED);
/** iPhone 13 in Chrome with its bars, as #164 and #161 measured it. */
const VIEW = { width: 390, height: 664 };
const SHOT_DPR = 2;
/** Game minute of the save, and the beans left: just above the low-stock level (100 g, src/sim/data/ingredients.ts). */
const MINUTE = 18 * 60 + 30;
const BEANS = 104;
/** Game speed of the save (the top of SPEEDS in src/save/settings.ts): the day ends in about 15 s. */
const FAST = 4;

/** Day 1 of a new game, played by the sim to MINUTE, the beans set to BEANS. */
function lateDay(mods) {
  const s = newGame(mods, seed);
  playDay(mods, s, { until: (st) => st.minute >= MINUTE });
  if (s.phase === 'report' || s.minute < MINUTE) throw new Error(`r164: day 1 stopped at ${clockOf(s.minute)} (${s.phase})`);
  const beans = s.inventory.find((i) => i.id === 'coffee_beans');
  if (!beans) throw new Error('r164: no coffee_beans in stock');
  beans.qty = BEANS;
  s.speed = FAST;
  s.events = [];
  return s;
}

const shotOf = (build) => ({
  kind: 'shot',
  id: `report-${build}`,
  build,
  shot: 'report',
  save: 'late',
  viewport: VIEW,
  dpr: SHOT_DPR,
  speed: FAST,
  opts: {},
  log: (r) => `${build}: report after ${(r.shownAfterMs / 1000).toFixed(1)} s; body ${r.body?.client}/${r.body?.scroll} px; first screen: ${Object.entries(r.boxes).map(([k, v]) => `${k} ${v?.seen ? 'yes' : 'no'}`).join(', ')}; ${r.toasts.length} toast(s) over the body${r.toasts.length ? `: ${r.toasts.map((t) => `"${t.text.slice(0, 40)}"`).join(', ')}` : ''}`,
  check: (r) =>
    build === 'cur'
      ? [...Object.entries(r.boxes).filter(([, v]) => !v?.seen).map(([k]) => `r164: ${k} is not on the first screen`), ...r.toasts.map((t) => `r164: toast "${t.text.slice(0, 40)}" over the report`)]
      : [],
});

const ring = (b) => (b ? [grow({ x: b.x, y: b.y, w: b.w, h: b.h }, 2)] : []);
const seenText = (r) => `kết quả ${r.boxes.result?.seen ? 'có' : 'không'}, gợi ý ${r.boxes.tomorrow?.seen ? 'có' : 'không'}, nút chính ${r.boxes.next?.seen ? 'có' : 'không'}`;

export default {
  id: 'r164',
  out: 'docs/media/r164',
  base: BASE,
  tags: [],
  savesOnlyEnv: 'R164_SAVES_ONLY',
  saves(mods) {
    const s = lateDay(mods);
    return { saves: { late: saveText(mods.save, s) }, info: `day 1 ${clockOf(s.minute)}, ${s.staff.length} staff, coffee beans ${BEANS} g, speed ${FAST}` };
  },
  steps: [
    shotOf('cur'),
    shotOf('base'),
    {
      kind: 'board',
      file: 'report-390-before-after-r164.jpg',
      width: 1000,
      rows: ({ results }) => {
        const a = results['report-cur'];
        const b = results['report-base'];
        if (!a?.png || !b?.png) return [];
        return [
          {
            crop: { x: 0, y: 0, w: VIEW.width, h: VIEW.height },
            dpr: SHOT_DPR,
            panels: [
              {
                png: b.png,
                boxes: [...b.toasts.flatMap(ring), ...ring(b.boxes.tomorrow)],
                title: `Trước · ${BASE} · 390×664`,
                caption: `Màn đầu: ${seenText(b)}; ${b.toasts.length} toast đè thân báo cáo; thân ${b.body?.client}/${b.body?.scroll} px`,
              },
              {
                png: a.png,
                boxes: [...ring(a.boxes.result), ...ring(a.boxes.tomorrow)],
                title: 'Sau · {head} · 390×664',
                caption: `Màn đầu: ${seenText(a)}; ${a.toasts.length} toast đè; thân ${a.body?.client}/${a.body?.scroll} px`,
              },
            ],
          },
        ];
      },
      notes: [`Save ngày 1 lúc ${clockOf(MINUTE)} do sim mỗi bản chơi ra (cùng seed), còn ${BEANS} g cà phê hạt, tốc độ ${FAST}x: hàng sắp hết rồi hết trước giờ đóng cửa (toast cảnh báo, lỗi không tự tắt), ngày hết sau khoảng 90 phút game. Chụp khi báo cáo vừa hiện, chưa cuộn.`],
    },
  ],
};
