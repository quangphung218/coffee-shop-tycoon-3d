import type { GameState, Phase } from '../sim/types';
import { defaultStorage, type StorageLike } from './storage';

export const SAVE_VERSION = 10;
export const SAVE_KEY_PREFIX = 'cst3d:save:';
/** Slots the player saves into by hand (Tạm dừng › Lưu vào Ô N); nothing else ever writes them. */
export const MANUAL_SLOTS = ['1', '2', '3'] as const;
export type ManualSlot = (typeof MANUAL_SLOTS)[number];
/**
 * A line's own autosave (#120): every start of a run (Ván mới, Chơi lại, a
 * load, Tiếp tục) is a line with a new id, and only the tab playing it writes
 * `cst3d:save:line:<id>`.
 */
export type LineSlot = `line:${string}`;
/**
 * The autosave every run shared before lines. Read, listed and deleted like a
 * line until migrateLayout (lines.ts) has moved it; never written.
 */
export const LEGACY_AUTO = 'auto';
export type SaveSlot = ManualSlot | LineSlot | typeof LEGACY_AUTO;
/** Slots a save is written to. */
export type WritableSlot = ManualSlot | LineSlot;
export const LINE_PREFIX = 'line:';

export type SaveErrorKind = 'not_found' | 'corrupt' | 'invalid' | 'version_unsupported' | 'storage' | 'quota';

export interface SlotInfo {
  slot: SaveSlot;
  empty: boolean;
  shopName?: string;
  day?: number;
  money?: number;
  savedAt?: number;
  /** 'YYYY-MM-DD' of the last daily gift claimed (retention.login.lastDate); absent when never claimed or in an older save. */
  giftLastDate?: string;
  /** Daily gift streak day last claimed (retention.login.streak). */
  giftStreak?: number;
  /** Set when the slot holds data that cannot be loaded. */
  error?: SaveErrorKind;
  /** Set when the slot holds a Chơi tự do game (#136), so Tải game can tell it from a normal one. */
  sandbox?: true;
}

export function saveKey(slot: SaveSlot): string {
  return SAVE_KEY_PREFIX + slot;
}

/** The slot of line `id`. */
export function lineSlot(id: string): LineSlot {
  return `${LINE_PREFIX}${id}`;
}

export function isLineSlot(slot: string): slot is LineSlot {
  return slot.startsWith(LINE_PREFIX) && slot.length > LINE_PREFIX.length;
}

/** An autosave entry of Tải game: a line, or the shared autosave of older builds. */
export function isAutosaveSlot(slot: SaveSlot): slot is LineSlot | typeof LEGACY_AUTO {
  return slot === LEGACY_AUTO || isLineSlot(slot);
}

/**
 * Every line slot in storage, found by walking its keys (Web Storage length
 * and key(i)): no index key to keep in step. Empty when the keys cannot be read.
 */
export function lineSlots(storage: StorageLike): LineSlot[] {
  const prefix = SAVE_KEY_PREFIX + LINE_PREFIX;
  const found: LineSlot[] = [];
  try {
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (key !== null && key.startsWith(prefix) && key.length > prefix.length) found.push(lineSlot(key.slice(prefix.length)));
    }
  } catch {
    return [];
  }
  return found.sort();
}

/** The slots Tải game and Tiếp tục look at: every line, the older builds' autosave while it is there, then Ô 1–3. */
export function saveSlots(storage: StorageLike): SaveSlot[] {
  let legacy = false;
  try {
    legacy = storage.getItem(saveKey(LEGACY_AUTO)) !== null;
  } catch {
    legacy = false;
  }
  const legacySlots: SaveSlot[] = legacy ? [LEGACY_AUTO] : [];
  return [...lineSlots(storage), ...legacySlots, ...MANUAL_SLOTS];
}

/**
 * Autosave entries newest first (saves that do not load last, by key), then
 * Ô 1–3 in order: the order of Tải game.
 */
export function orderSlots<T extends SlotInfo>(infos: readonly T[]): T[] {
  const autos = infos.filter((i) => isAutosaveSlot(i.slot));
  const rank = (i: T): number => (i.error || i.empty ? -1 : (i.savedAt ?? 0));
  autos.sort((a, b) => rank(b) - rank(a));
  return [...autos, ...infos.filter((i) => !isAutosaveSlot(i.slot))];
}

type Raw = Record<string, unknown>;

export function isObject(v: unknown): v is Raw {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

type FieldKind = 'string' | 'number' | 'array' | 'object';

/** Fields a save must hold, once at SAVE_VERSION, to be loaded. */
const REQUIRED_FIELDS: Record<string, FieldKind> = {
  shopName: 'string',
  difficulty: 'string',
  day: 'number',
  minute: 'number',
  phase: 'string',
  money: 'number',
  rating: 'number',
  rngState: 'number',
  seed: 'number',
  shopLevel: 'number',
  xp: 'number',
  nextId: 'number',
  missions: 'array',
  menu: 'array',
  inventory: 'array',
  customers: 'array',
  staff: 'array',
  tables: 'array',
  events: 'array',
  upgrades: 'object',
  today: 'object',
};

/**
 * Required fields that MIGRATIONS in save.ts always sets, keyed by the version
 * the step upgrades from. Keep in step with MIGRATIONS.
 */
const FILLED_BY_MIGRATION: Record<number, readonly string[]> = {
  0: ['events', 'today'],
  1: ['seed', 'shopLevel', 'xp', 'missions'],
  2: [],
  3: [],
  4: [],
  5: [],
  6: [],
  7: [],
  8: [],
  9: [],
};

/**
 * Every phase of a day (sim/types.ts Phase), kept here so the Main Menu reads
 * slots without loading the sim. A save in any other phase has no way to the
 * next one (no Mở cửa, no clock), so it shows as Hỏng instead of loading stuck.
 */
export const PHASES = ['preparation', 'opening', 'peak', 'closing', 'report'] as const satisfies readonly Phase[];
// Fails to compile when Phase gains a value PHASES does not list.
const PHASES_COVER_ALL: Exclude<Phase, (typeof PHASES)[number]> extends never ? true : never = true;
void PHASES_COVER_ALL;

function hasKind(s: Raw, key: string, kind: FieldKind): boolean {
  const v = s[key];
  if (kind === 'array') return Array.isArray(v);
  if (kind === 'object') return isObject(v);
  // JSON has no NaN, but a number too large for a double (1e999) parses to Infinity.
  if (kind === 'number') return typeof v === 'number' && Number.isFinite(v);
  return typeof v === kind;
}

/** Whether `s` holds every required field of a save written at `version`, before migrating. */
function hasRequiredFields(s: Raw, version: number): boolean {
  const filled = new Set<string>();
  for (let v = version; v < SAVE_VERSION; v++) for (const key of FILLED_BY_MIGRATION[v] ?? []) filled.add(key);
  return Object.entries(REQUIRED_FIELDS).every(([key, kind]) => filled.has(key) || hasKind(s, key, kind)) && (PHASES as readonly unknown[]).includes(s.phase);
}

/**
 * Whether `s` can be loaded or written as a save: every required field with
 * the right type, numbers finite, a known phase. Values inside lists, the
 * menu and today are repaired on load (save.ts repairValues), not checked here.
 */
export function isValidState(s: unknown): s is GameState {
  return isObject(s) && hasRequiredFields(s, SAVE_VERSION);
}

function summarize(slot: SaveSlot, storage: StorageLike): SlotInfo {
  let text: string | null;
  try {
    text = storage.getItem(saveKey(slot));
  } catch {
    return { slot, empty: false, error: 'storage' };
  }
  if (text === null) return { slot, empty: true };
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    return { slot, empty: false, error: 'corrupt' };
  }
  if (!isObject(file)) return { slot, empty: false, error: 'invalid' };
  const version = typeof file.version === 'number' ? file.version : 0;
  if (!Number.isInteger(version) || version < 0) return { slot, empty: false, error: 'invalid' };
  if (version > SAVE_VERSION) return { slot, empty: false, error: 'version_unsupported' };
  const state = isObject(file.state) ? file.state : version === 0 ? file : null;
  if (!state || !hasRequiredFields(state, version)) return { slot, empty: false, error: 'invalid' };
  const savedAt = typeof file.savedAt === 'number' ? file.savedAt : 0;
  const info: SlotInfo = { slot, empty: false, shopName: state.shopName as string, day: state.day as number, money: state.money as number, savedAt };
  if (state.mode === 'sandbox') info.sandbox = true;
  const login = isObject(state.retention) ? state.retention.login : undefined;
  if (isObject(login)) {
    if (typeof login.lastDate === 'string') info.giftLastDate = login.lastDate;
    if (typeof login.streak === 'number') info.giftStreak = login.streak;
  }
  return info;
}

/**
 * Phase and clock minute a slot was saved at, read without loading the game
 * code (Main Menu "Tiếp tục", UX-215); null when the slot holds no readable
 * save or lacks either field. Kept off SlotInfo so it stays equal to listSlots.
 */
export function slotMoment(slot: SaveSlot, storage: StorageLike = defaultStorage()): { phase: string; minute: number } | null {
  try {
    const text = storage.getItem(saveKey(slot));
    if (text === null) return null;
    const file: unknown = JSON.parse(text);
    if (!isObject(file)) return null;
    const state = isObject(file.state) ? file.state : file;
    return typeof state.phase === 'string' && typeof state.minute === 'number' ? { phase: state.phase, minute: state.minute } : null;
  } catch {
    return null;
  }
}

/**
 * Slot list for the Main Menu without loading the game code: reads only the
 * name, day, money, save time and the daily gift's last date and streak,
 * never upgrades or writes the save. Checks
 * the same required fields as listSlots, leaving out those migration fills
 * in, so both report the same slots as loadable.
 */
export function listSlotSummaries(storage: StorageLike = defaultStorage()): SlotInfo[] {
  return orderSlots(saveSlots(storage).map((slot) => summarize(slot, storage)));
}
