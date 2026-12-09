import { DIFFICULTIES } from './data/difficulty';
import type { CustomGame, Difficulty, GameState } from './types';

/*
 * Chơi tự do and custom games (#136). A sandbox game (`state.mode`) plays the
 * Normal numbers with everything open and no pressure; a custom game
 * (`state.custom`) starts from values the player picked. Both are fixed when
 * the game starts and saved with it.
 */

/** The difficulty a sandbox game plays: its prices, rent and debt limit. */
export const SANDBOX_DIFFICULTY: Difficulty = 'normal';
/** What Chơi tự do leaves out, said where those would show (Việc, Tổng kết tuần). */
export const SANDBOX_RULES_TEXT =
  'Chơi tự do: không có mục tiêu tuần, cúp, thử thách, thành tích, Tem hay quà hằng ngày. Món, nâng cấp, dụng cụ mở hết; nợ không làm phá sản.';
/** What "+1 tr đ" in the pause menu adds, đồng. */
export const SANDBOX_MONEY = 1_000_000;

/** Bounds of each custom value; a save outside them is brought back inside on load. */
export const CUSTOM_LIMITS = {
  startMoney: { min: 200_000, max: 50_000_000 },
} as const satisfies Record<keyof CustomGame, { min: number; max: number }>;

/** Start money choices of the new-game screen, đồng; the screen also offers the difficulty's own. */
export const START_MONEY_CHOICES: readonly number[] = [500_000, 1_000_000, 2_000_000, 3_000_000, 5_000_000, 10_000_000, 50_000_000];

/** Largest seed: the sim keeps seeds as unsigned 32-bit integers (normalizeSeed). */
export const SEED_MAX = 0xffffffff;

export function isSandbox(state: Pick<GameState, 'mode'>): boolean {
  return state.mode === 'sandbox';
}

function clamp(v: number, { min, max }: { min: number; max: number }): number {
  return Math.min(max, Math.max(min, v));
}

/**
 * A custom game read from a save: each value brought within CUSTOM_LIMITS
 * (money to whole thousands). Null when it is not an object or a value is
 * not a finite number.
 */
export function normalizeCustom(raw: unknown): CustomGame | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const { startMoney } = raw as Record<string, unknown>;
  if (typeof startMoney !== 'number' || !Number.isFinite(startMoney)) return null;
  return { startMoney: Math.round(clamp(startMoney, CUSTOM_LIMITS.startMoney) / 1000) * 1000 };
}

/** What the player picked on the new-game screen; `startMoney` null keeps the difficulty's. */
export interface CustomChoice {
  startMoney: number | null;
}

/** The custom values of a new game, or null when every pick equals what the difficulty gives. */
export function customFromChoice(difficulty: Difficulty, choice: CustomChoice): CustomGame | null {
  if (choice.startMoney === null || choice.startMoney === DIFFICULTIES[difficulty].startMoney) return null;
  return normalizeCustom({ startMoney: choice.startMoney });
}

/** Money a new game starts with. */
export function startMoneyOf(difficulty: Difficulty, custom: CustomGame | null | undefined): number {
  return custom?.startMoney ?? DIFFICULTIES[difficulty].startMoney;
}

/** Tem a price asks in this game: none in Chơi tự do, which earns no Tem. */
export function ticketPrice(state: Pick<GameState, 'mode'>, tickets: number): number {
  return isSandbox(state) ? 0 : tickets;
}

/** A seed typed by the player: digits only, 0…SEED_MAX; null otherwise. */
export function parseSeed(text: string): number | null {
  const t = text.trim();
  if (!/^\d{1,10}$/.test(t)) return null;
  const n = Number(t);
  return n <= SEED_MAX ? n : null;
}

/**
 * "Thường", "Khó · Ván tuỳ chỉnh", "Chơi tự do": how report, week end and
 * pause name the game. A no-break space goes before the "·", so a wrapped
 * line never starts with it.
 */
export function runLabel(state: Pick<GameState, 'difficulty' | 'mode' | 'custom'>): string {
  const parts = [isSandbox(state) ? 'Chơi tự do' : DIFFICULTIES[state.difficulty].name];
  if (state.custom) parts.push('Ván tuỳ chỉnh');
  return parts.join('\u00a0· ');
}
