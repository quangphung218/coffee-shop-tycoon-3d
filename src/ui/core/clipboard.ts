import { t } from './i18n';

/**
 * Copies `text` to the clipboard; false when the browser has no clipboard API
 * or refuses (no permission, page not focused, insecure origin). Never throws.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    const clipboard = globalThis.navigator?.clipboard;
    if (!clipboard || typeof clipboard.writeText !== 'function') return false;
    await clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** The line shown after "Chép" for a seed: the seed stays readable when copying failed. */
export function seedCopyText(seed: number, copied: boolean): string {
  return t(copied ? 'screens.seed.copied' : 'screens.seed.copyFailed', { seed: String(seed) });
}
