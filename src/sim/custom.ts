import { formatMessage } from '../i18n/format';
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
/** What Chơi tự do leaves out, in Vietnamese (catalogue key custom.sandboxRules); the UI shows t('custom.sandboxRules'). */
export const SANDBOX_RULES_TEXT = formatMessage('vi', 'custom.sandboxRules');
/** What "+1 tr đ" in the pause menu adds, đồng. */
export const SANDBOX_MONEY = 1_000_000;

/** Bounds of each custom value; a save outside them is brought back inside on load. */
export const CUSTOM_LIMITS = {
  startMoney: { min: 200_000, max: 50_000_000 },
  customerMult: { min: 0.5, max: 2 },
  patienceMult: { min: 0.5, max: 2 },
} as const satisfies Record<keyof CustomGame, { min: number; max: number }>;

/** The two multipliers of a custom game; each multiplies the difficulty's own. */
export const CUSTOM_MULTS = ['customerMult', 'patienceMult'] as const;
export type CustomMult = (typeof CUSTOM_MULTS)[number];

/** Choices of "Lượng khách" and "Kiên nhẫn" on the new-game screen; 1 keeps the difficulty's. */
export const MULT_CHOICES: readonly number[] = [0.5, 0.75, 1, 1.25, 1.5, 2];

/** A multiplier is kept to this step, so a hand-edited save cannot hold 1.2345. */
const MULT_STEP = 0.05;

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
 * (money to whole thousands, a multiplier to MULT_STEP). Null when it is not
 * an object or `startMoney` is not a finite number. A multiplier that is not
 * a finite number, or is 1 once rounded, is left out.
 */
export function normalizeCustom(raw: unknown): CustomGame | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  const { startMoney } = rec;
  if (typeof startMoney !== 'number' || !Number.isFinite(startMoney)) return null;
  const custom: CustomGame = { startMoney: Math.round(clamp(startMoney, CUSTOM_LIMITS.startMoney) / 1000) * 1000 };
  for (const key of CUSTOM_MULTS) {
    const v = rec[key];
    if (typeof v !== 'number' || !Number.isFinite(v)) continue;
    const m = Math.round(clamp(v, CUSTOM_LIMITS[key]) / MULT_STEP) * MULT_STEP;
    // 0.05 steps in binary: two decimals keep 1.15 from reading 1.1500000000000001.
    const kept = Number(m.toFixed(2));
    if (kept !== 1) custom[key] = kept;
  }
  return custom;
}

/** What the player picked on the new-game screen; `startMoney` null keeps the difficulty's, a multiplier null or 1 keeps it too. */
export interface CustomChoice {
  startMoney: number | null;
  customerMult?: number | null;
  patienceMult?: number | null;
}

/**
 * The custom values of a new game, or null when every pick equals what the
 * difficulty gives. A custom game always holds its start money, the
 * difficulty's own when only a multiplier changed.
 */
export function customFromChoice(difficulty: Difficulty, choice: CustomChoice): CustomGame | null {
  const own = DIFFICULTIES[difficulty].startMoney;
  const money = choice.startMoney ?? own;
  const mults = CUSTOM_MULTS.filter((k) => (choice[k] ?? 1) !== 1);
  if (money === own && mults.length === 0) return null;
  return normalizeCustom({ startMoney: money, ...Object.fromEntries(mults.map((k) => [k, choice[k]])) });
}

/** The custom multiplier `key` of a game: 1 when it has none. */
export function customMult(state: Pick<GameState, 'custom'>, key: CustomMult): number {
  return state.custom?.[key] ?? 1;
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

/** "×1,5": a multiplier as the new-game screen and runLabel write it. */
export function multText(m: number): string {
  return `×${String(m).replace('.', ',')}`;
}

/**
 * The amount of the start money of a custom game in runSetupLabel:
 * "500 nghìn đ" under a million, else "5 tr đ", "2,5 tr đ" (to 0.01 million).
 */
export function startMoneyMessage(dong: number): { millions: boolean; n: number } {
  if (dong < 1_000_000) return { millions: false, n: Math.round(dong / 1000) };
  return { millions: true, n: Math.round(dong / 10_000) / 100 };
}

/** "5 tr đ", "2,5 tr đ", "500 nghìn đ": startMoneyMessage in Vietnamese. */
export function startMoneyText(dong: number): string {
  const { millions, n } = startMoneyMessage(dong);
  return formatMessage('vi', millions ? 'custom.moneyMillion' : 'custom.moneyThousand', { n });
}

/**
 * "Thường", "Khó · Ván tuỳ chỉnh", "Chơi tự do": how report, week end, the
 * share card and the bankrupt screen name the game. A no-break space goes
 * before the "·", so a wrapped line never starts with it.
 */
export function runLabel(state: Pick<GameState, 'difficulty' | 'mode' | 'custom'>): string {
  const parts = [formatMessage('vi', isSandbox(state) ? 'data.run.sandbox' : `data.difficulty.${state.difficulty}.name`)];
  if (state.custom) parts.push(formatMessage('vi', 'data.run.custom'));
  return parts.join(NBSP_DOT);
}

/**
 * runLabel and, for a custom game, every value it set: "Khó · Ván tuỳ chỉnh ·
 * Vốn 5 tr đ · Khách ×1,5 · Kiên nhẫn ×0,75". The pause menu shows it beside
 * the seed, so a friend given both starts the same game.
 */
export function runSetupLabel(state: Pick<GameState, 'difficulty' | 'mode' | 'custom'>): string {
  const custom = state.custom;
  if (!custom) return runLabel(state);
  const parts = [runLabel(state), formatMessage('vi', 'custom.startMoney', { money: startMoneyText(custom.startMoney) })];
  if (custom.customerMult !== undefined) parts.push(formatMessage('vi', 'custom.customers', { mult: multText(custom.customerMult) }));
  if (custom.patienceMult !== undefined) parts.push(formatMessage('vi', 'custom.patience', { mult: multText(custom.patienceMult) }));
  return parts.join(NBSP_DOT);
}

/** " · " with a no-break space before the dot. */
const NBSP_DOT = '\u00a0· ';
