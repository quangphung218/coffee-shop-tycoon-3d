import { defaultStorage, isPersistentStorage, type StorageLike } from './storage';

export const SETTINGS_KEY = 'cst3d:settings';

export type Quality = 'low' | 'medium' | 'high';
export type GameSpeed = 1 | 2 | 4 | 8;
/**
 * 'qe-wasd': Q/E rotate, WASD or arrows pan.
 * 'qa-arrows': Q/A rotate, arrows pan (WASD panning off).
 */
export type CameraKeys = 'qe-wasd' | 'qa-arrows';
/** How fast drag and the rotate keys turn the camera. */
export type CameraRotateSpeed = 'slow' | 'normal' | 'fast';
/**
 * 'system': follow the OS prefers-reduced-motion setting (default).
 * 'reduce': always cut animations down, whatever the OS says.
 */
export type ReducedMotion = 'system' | 'reduce';
/** "Cỡ chữ" (#137): every UI text token is scaled by TEXT_SCALES[textSize]. */
export type TextSize = 'small' | 'medium' | 'large';

/** Nhỏ 100 %, Vừa 115 %, Lớn 130 %: the --font-scale set on <html>. */
export const TEXT_SCALES: Readonly<Record<TextSize, number>> = { small: 1, medium: 1.15, large: 1.3 };

export interface Settings {
  /** 0..1 */
  musicVolume: number;
  /** 0..1 */
  sfxVolume: number;
  quality: Quality;
  gameSpeed: GameSpeed;
  cameraKeys: CameraKeys;
  cameraRotateSpeed: CameraRotateSpeed;
  reducedMotion: ReducedMotion;
  textSize: TextSize;
}

export const DEFAULT_SETTINGS: Readonly<Settings> = {
  musicVolume: 0.5,
  sfxVolume: 0.8,
  quality: 'medium',
  gameSpeed: 1,
  cameraKeys: 'qe-wasd',
  cameraRotateSpeed: 'normal',
  reducedMotion: 'system',
  textSize: 'small',
};

const QUALITIES: readonly Quality[] = ['low', 'medium', 'high'];
const SPEEDS: readonly GameSpeed[] = [1, 2, 4, 8];
const CAMERA_KEYS: readonly CameraKeys[] = ['qe-wasd', 'qa-arrows'];
const ROTATE_SPEEDS: readonly CameraRotateSpeed[] = ['slow', 'normal', 'fast'];
const REDUCED_MOTIONS: readonly ReducedMotion[] = ['system', 'reduce'];
const TEXT_SIZES: readonly TextSize[] = ['small', 'medium', 'large'];

function volume(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback;
}

function oneOf<T>(v: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(v as T) ? (v as T) : fallback;
}

/** Fills missing or invalid fields with defaults. */
export function sanitizeSettings(raw: unknown): Settings {
  const r = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  return {
    musicVolume: volume(r.musicVolume, DEFAULT_SETTINGS.musicVolume),
    sfxVolume: volume(r.sfxVolume, DEFAULT_SETTINGS.sfxVolume),
    quality: oneOf(r.quality, QUALITIES, DEFAULT_SETTINGS.quality),
    gameSpeed: oneOf(r.gameSpeed, SPEEDS, DEFAULT_SETTINGS.gameSpeed),
    cameraKeys: oneOf(r.cameraKeys, CAMERA_KEYS, DEFAULT_SETTINGS.cameraKeys),
    cameraRotateSpeed: oneOf(r.cameraRotateSpeed, ROTATE_SPEEDS, DEFAULT_SETTINGS.cameraRotateSpeed),
    reducedMotion: oneOf(r.reducedMotion, REDUCED_MOTIONS, DEFAULT_SETTINGS.reducedMotion),
    textSize: oneOf(r.textSize, TEXT_SIZES, DEFAULT_SETTINGS.textSize),
  };
}

/** Never throws; broken or missing data yields defaults. */
export function loadSettings(storage: StorageLike = defaultStorage()): Settings {
  try {
    const text = storage.getItem(SETTINGS_KEY);
    return sanitizeSettings(text === null ? null : JSON.parse(text));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

/**
 * Returns false when storage is unavailable or full, or when it does not last
 * past this tab (the in-memory fallback): the settings then apply only now.
 */
export function saveSettings(settings: Settings, storage: StorageLike = defaultStorage()): boolean {
  try {
    storage.setItem(SETTINGS_KEY, JSON.stringify(sanitizeSettings(settings)));
    return isPersistentStorage(storage);
  } catch {
    return false;
  }
}
