/**
 * The week result as a 1080×1350 PNG card (#135), for "Chia sẻ" on the week
 * end. Drawn on a 2D canvas from WeekCardData, which weekEnd.ts builds with
 * the same formatting as the screen, so the card and the screen show the
 * same figures. weekEnd.ts loads this module with import() on the first
 * click: it is its own chunk, never in game-*.js.
 *
 * The text waits for Nunito (both weights, every glyph on the card, so the
 * vietnamese subset too) before the first fillText. Colours and the font
 * family come from the tokens on :root (tokens.css), with the token values
 * as fallbacks. Cups, stars and weather are cells of the 3D icon atlas; when
 * the atlas does not arrive within ATLAS_WAIT_MS the card is drawn without
 * icons.
 */
import type { Weather } from '../../sim/types';
import { WEATHER_ICONS } from '../core/iconMap';
import { t as tr } from '../core/i18n';
import { drawIcon, loadIconAtlas, type IconCellId } from '../core/icons';

/** Marker the dist check looks for: in the weekCard chunk, never in game-*.js (scripts/check-dist.mjs). */
export const WEEK_CARD_MARK = 'cst3d-week-card';

export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1350;

/** How long the card waits for the icon atlas before it draws without icons, ms. */
export const ATLAS_WAIT_MS = 3000;

/** One goal row: revenue or profit against its target, as the week end shows it. */
export interface WeekCardGoal {
  id: 'revenue' | 'profit';
  label: string;
  /** "12.500.000đ" (profit with "−" for a loss). */
  value: string;
  /** "10.000.000đ". */
  target: string;
  /** Whole percent of the target, as "92% mục tiêu". */
  pct: number;
  reached: boolean;
}

/** One week day column. */
export interface WeekCardDay {
  /** Day of the run (Ngày 8–14 in week 2). */
  day: number;
  revenue: number;
  /** Column label: "2,4tr", "850k". */
  short: string;
  weather: Weather;
  best: boolean;
}

/** Everything the card shows, already formatted (weekCardData in src/ui/screens/weekEnd.ts). */
export interface WeekCardData {
  shopName: string;
  /** Week number, as the title "Tổng kết tuần N". */
  week: number;
  difficulty: string;
  /** "Cấp 3 · Quán nhỏ". */
  level: string;
  /** "Ngày 8–14", or null when the week start is unknown. */
  dayRange: string | null;
  score: number;
  cups: number;
  maxCups: number;
  /** "+500.000đ", or null when the cups paid nothing. */
  reward: string | null;
  /** Revenue, then profit when the week counted it. */
  goals: WeekCardGoal[];
  stars: { value: number; text: string; target: string; reached: boolean };
  days: WeekCardDay[];
  /** The game's address without "https://". */
  url: string;
  /** `tuan-<N>-<shop>.png`. */
  fileName: string;
  /** Text handed to the share sheet with the image. */
  shareText: string;
}

/** What the card reads from the page; tests pass their own. */
export interface WeekCardEnv {
  doc: Document;
  /** Font Loading API; undefined draws with what is there. */
  fonts?: FontFaceSet;
  /** The icon atlas, or null to draw without icons. */
  atlas(): Promise<ImageBitmap | null>;
}

/** The atlas, or null after ATLAS_WAIT_MS or a failed load. */
function atlasWithin(ms: number): Promise<ImageBitmap | null> {
  return Promise.race([loadIconAtlas().catch(() => null), new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))]);
}

function defaultEnv(): WeekCardEnv {
  return {
    doc: document,
    fonts: document.fonts,
    atlas: () => atlasWithin(ATLAS_WAIT_MS),
  };
}

/** Token values from tokens.css; used when :root does not have them. */
const FALLBACK = {
  '--surface-app': '#f6e7d2',
  '--surface-panel-solid': '#fffaf2',
  '--surface-selected': '#fff0c7',
  '--surface-sunken': '#f6e7d2',
  '--text-primary': '#3a2216',
  '--text-muted': '#6e4f3c',
  '--text-ok': '#17663a',
  '--text-warning': '#7a4a00',
  '--border-outline': '#3a2216',
  '--data-bar': '#ffc145',
  '--accent-mint': '#5fd3a8',
  '--icon-fill-latte': '#d9a877',
  '--rating-empty': '#ecd3b2',
  '--font-family-base': "'Nunito', ui-rounded, system-ui, sans-serif",
} as const;

type Token = keyof typeof FALLBACK;

function readTokens(doc: Document): Record<Token, string> {
  const style = doc.defaultView?.getComputedStyle(doc.documentElement);
  const out = { ...FALLBACK } as Record<Token, string>;
  for (const key of Object.keys(FALLBACK) as Token[]) {
    const v = style?.getPropertyValue(key).trim();
    if (v) out[key] = v;
  }
  return out;
}

/** Every string the card draws, so the font load covers each glyph. */
export function cardText(d: WeekCardData): string {
  return [
    d.shopName,
    subLine(d),
    d.dayRange ?? '',
    tr('report.card.score'),
    `${d.score}/100`,
    d.reward ? `${tr('report.card.reward')}${d.reward}` : '',
    ...d.goals.flatMap((g) => [g.label, g.value, `/ ${g.target}`, tr('report.card.ofGoal', { pct: g.pct }), goalWord(g.reached)]),
    tr('report.card.stars'),
    d.stars.text,
    tr('report.card.starsTarget', { stars: d.stars.target }),
    goalWord(d.stars.reached),
    tr('report.card.days'),
    ...d.days.flatMap((x) => [x.short, tr('report.card.day', { n: x.day })]),
    'Coffee Shop Tycoon 3D',
    d.url,
  ].join(' ');
}

function subLine(d: WeekCardData): string {
  return `${tr('report.card.week', { n: d.week })} · ${d.difficulty} · ${d.level}`;
}

function goalWord(reached: boolean): string {
  return reached ? tr('report.wk.reached') : tr('report.wk.notReached');
}

/**
 * Waits for Nunito 400 and 700 with every glyph of `text`. A face that
 * fails to load is not an error: the card then uses the next family of the
 * token stack, which has the Vietnamese letters too.
 */
export async function waitForFonts(fonts: FontFaceSet | undefined, text: string): Promise<void> {
  if (!fonts) return;
  try {
    await Promise.all([fonts.load(`400 40px 'Nunito Canvas'`, text), fonts.load(`700 40px 'Nunito Canvas'`, text)]);
  } catch {
    // Drawn with the fallback family.
  }
}

/** canvas.toBlob as a promise; rejects on null (the browser could not encode). */
function toPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('week card: toBlob gave no image'))), 'image/png');
  });
}

/** Draws the card and encodes it as PNG. Rejects when there is no 2D context or no image. */
export async function renderWeekCard(data: WeekCardData, env: WeekCardEnv = defaultEnv()): Promise<Blob> {
  const canvas = env.doc.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  canvas.dataset.mark = WEEK_CARD_MARK;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('week card: no 2D context');
  const [atlas] = await Promise.all([env.atlas().catch(() => null), waitForFonts(env.fonts, cardText(data))]);
  drawCard(ctx, data, readTokens(env.doc), atlas);
  return toPng(canvas);
}

// ── Drawing ────────────────────────────────────────────────────────────────

const PAD = 64;
const INNER = CARD_WIDTH - PAD * 2;

interface Pen {
  ctx: CanvasRenderingContext2D;
  t: Record<Token, string>;
  atlas: ImageBitmap | null;
}

function font(p: Pen, weight: 400 | 700, size: number): void {
  p.ctx.font = `${weight} ${size}px 'Nunito Canvas', ${p.t['--font-family-base']}`;
}

/** Text at (x, y) on its alphabetic baseline, shrunk to fit `max` px wide. */
function text(
  p: Pen,
  s: string,
  x: number,
  y: number,
  o: {
    size: number;
    weight?: 400 | 700;
    color?: string;
    align?: CanvasTextAlign;
    max?: number;
  },
): number {
  const { ctx } = p;
  let size = o.size;
  font(p, o.weight ?? 400, size);
  if (o.max) {
    while (size > 12 && ctx.measureText(s).width > o.max) {
      size -= 2;
      font(p, o.weight ?? 400, size);
    }
  }
  ctx.fillStyle = o.color ?? p.t['--text-primary'];
  ctx.textAlign = o.align ?? 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(s, x, y);
  return ctx.measureText(s).width;
}

function roundRect(p: Pen, x: number, y: number, w: number, h: number, r: number, fill: string, stroke = 0): void {
  const { ctx } = p;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke > 0) {
    ctx.lineWidth = stroke;
    ctx.strokeStyle = p.t['--border-outline'];
    ctx.stroke();
  }
}

function iconAt(p: Pen, id: IconCellId, x: number, y: number, size: number, alpha = 1): void {
  if (!p.atlas) return;
  p.ctx.save();
  p.ctx.globalAlpha = alpha;
  drawIcon(p.ctx, p.atlas, id, x, y, size);
  p.ctx.restore();
}

function drawCard(ctx: CanvasRenderingContext2D, d: WeekCardData, t: Record<Token, string>, atlas: ImageBitmap | null): void {
  const p: Pen = { ctx, t, atlas };
  const cx = CARD_WIDTH / 2;
  const muted = t['--text-muted'];
  ctx.fillStyle = t['--surface-app'];
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
  roundRect(p, 24, 24, CARD_WIDTH - 48, CARD_HEIGHT - 48, 40, t['--surface-panel-solid'], 6);

  // Shop, week, difficulty and level.
  text(p, d.shopName, cx, 122, { size: 64, weight: 700, align: 'center', max: INNER });
  text(p, subLine(d), cx, 174, { size: 34, color: muted, align: 'center', max: INNER });
  if (d.dayRange) text(p, d.dayRange, cx, 214, { size: 30, color: muted, align: 'center', max: INNER });

  // Score, cups and reward.
  const boxY = 240;
  const boxH = d.reward ? 316 : 262;
  roundRect(p, PAD, boxY, INNER, boxH, 32, t['--surface-selected'], 5);
  text(p, tr('report.card.score'), cx, boxY + 50, { size: 34, weight: 700, align: 'center' });
  text(p, `${d.score}/100`, cx, boxY + 150, { size: 104, weight: 700, align: 'center' });
  const cup = 84;
  const cupGap = 24;
  const cupsW = d.maxCups * cup + (d.maxCups - 1) * cupGap;
  for (let i = 0; i < d.maxCups; i++) iconAt(p, 'i-trophy', cx - cupsW / 2 + i * (cup + cupGap), boxY + 166, cup, i < d.cups ? 1 : 0.25);
  if (d.reward) {
    const label = tr('report.card.reward');
    font(p, 400, 34);
    const labelW = ctx.measureText(label).width;
    font(p, 700, 34);
    const valueW = ctx.measureText(d.reward).width;
    const x0 = cx - (labelW + valueW) / 2;
    text(p, label, x0, boxY + boxH - 26, { size: 34 });
    text(p, d.reward, x0 + labelW, boxY + boxH - 26, { size: 34, weight: 700, color: t['--text-ok'] });
  }

  // Goals: revenue, profit, stars.
  let y = boxY + boxH + 40;
  for (const g of d.goals) {
    goalRow(p, g, y);
    y += 140;
  }
  starsRow(p, d.stars, y);
  y += 104;

  // Seven day columns, down to above the footer.
  daysChart(p, d.days, y, CARD_HEIGHT - 80);

  // Footer.
  text(p, `Coffee Shop Tycoon 3D · ${d.url}`, cx, CARD_HEIGHT - 50, { size: 26, color: muted, align: 'center', max: INNER });
}

/** Label and value over target, the bar, then the share in percent and whether the goal was reached; 120 px tall. */
function goalRow(p: Pen, g: WeekCardGoal, y: number): void {
  const right = PAD + INNER;
  text(p, g.label, PAD, y + 36, { size: 34, weight: 700 });
  const targetW = text(p, ` / ${g.target}`, right, y + 36, { size: 30, color: p.t['--text-muted'], align: 'right' });
  text(p, g.value, right - targetW, y + 36, { size: 36, weight: 700, align: 'right' });
  // Bar: the share of the target, full at 100%.
  const barY = y + 54;
  roundRect(p, PAD, barY, INNER, 28, 14, p.t['--surface-sunken'], 4);
  const fill = Math.max(0, Math.min(100, g.pct)) / 100;
  if (fill > 0) roundRect(p, PAD, barY, Math.max(28, INNER * fill), 28, 14, g.reached ? p.t['--accent-mint'] : p.t['--data-bar'], 4);
  text(p, tr('report.card.ofGoal', { pct: g.pct }), PAD, y + 118, { size: 28, color: p.t['--text-muted'] });
  text(p, goalWord(g.reached), right, y + 118, { size: 28, weight: 700, color: g.reached ? p.t['--text-ok'] : p.t['--text-warning'], align: 'right' });
}

/** Label, five stars, the rating over its target and whether it was reached; 84 px tall. */
function starsRow(p: Pen, s: WeekCardData['stars'], y: number): void {
  const right = PAD + INNER;
  text(p, tr('report.card.stars'), PAD, y + 40, { size: 34, weight: 700 });
  const size = 44;
  const x0 = PAD + 190;
  const full = Math.max(0, Math.min(5, Math.round(s.value)));
  for (let i = 0; i < 5; i++) iconAt(p, i < full ? 'i-star' : 'i-star-empty', x0 + i * (size + 4), y + 4, size);
  const targetW = text(p, tr('report.card.starsTarget', { stars: s.target }), right, y + 40, { size: 30, color: p.t['--text-muted'], align: 'right' });
  text(p, s.text, right - targetW, y + 40, { size: 36, weight: 700, align: 'right' });
  text(p, goalWord(s.reached), right, y + 82, { size: 28, weight: 700, color: s.reached ? p.t['--text-ok'] : p.t['--text-warning'], align: 'right' });
}

/** Title, then one column per day from `top` to `bottom`: revenue label, bar (the best day in honey), weather icon, day. */
function daysChart(p: Pen, days: WeekCardDay[], top: number, bottom: number): void {
  text(p, tr('report.card.days'), PAD, top + 34, { size: 34, weight: 700 });
  if (days.length === 0) return;
  const max = Math.max(0, ...days.map((x) => x.revenue));
  const gap = 20;
  const colW = (INNER - gap * (days.length - 1)) / days.length;
  const valueY = top + 82;
  const trackTop = valueY + 12;
  const trackH = Math.max(40, bottom - 90 - trackTop);
  const iconY = trackTop + trackH + 8;
  days.forEach((x, i) => {
    const left = PAD + i * (colW + gap);
    const mid = left + colW / 2;
    text(p, x.short, mid, valueY, { size: 28, weight: x.best ? 700 : 400, align: 'center', max: colW + gap - 4 });
    roundRect(p, left, trackTop, colW, trackH, 12, p.t['--surface-sunken']);
    const h = max > 0 ? Math.max(12, Math.round((x.revenue / max) * trackH)) : 12;
    roundRect(p, left, trackTop + trackH - h, colW, h, 12, x.best ? p.t['--data-bar'] : p.t['--icon-fill-latte'], 4);
    iconAt(p, WEATHER_ICONS[x.weather], mid - 20, iconY, 40);
    text(p, tr('report.card.day', { n: x.day }), mid, iconY + 72, { size: 24, color: p.t['--text-muted'], align: 'center', max: colW + gap - 4 });
  });
}
