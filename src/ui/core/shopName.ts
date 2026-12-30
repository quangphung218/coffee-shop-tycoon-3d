import { t } from './i18n';

/** The shop name's rules, shared by the Main Menu and Ván mới. No sim here: the menu loads without it. */
export const SHOP_NAME_MIN = 1;
export const SHOP_NAME_MAX = 24;

export const nameError = (): string => t('screens.newGame.nameError', { min: SHOP_NAME_MIN, max: SHOP_NAME_MAX });

/** Returns the error message for a shop name, or null when it is fine. Spaces at the ends do not count. */
export function validateShopName(name: string): string | null {
  const length = [...name.trim()].length;
  return length < SHOP_NAME_MIN || length > SHOP_NAME_MAX ? nameError() : null;
}

/** Letters that fit the sign of the picture at its full text size. */
const SIGN_CHARS = 14;

/** Writes `name` on the sign of the street picture (#street-name in index.html), while there is no 3D sign yet. */
export function showOnSign(name: string, doc: Document = document): void {
  const sign = doc.getElementById('street-name');
  if (!sign || sign.textContent === name) return;
  sign.textContent = name;
  // By length, not measured: a measured one would lay the page out before the menu shows.
  sign.style.setProperty('--fit', String(Math.min(1, SIGN_CHARS / [...name].length)));
}
