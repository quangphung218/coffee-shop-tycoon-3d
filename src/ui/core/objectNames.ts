import type { ShopObject } from '../../sim/data/shopObjects';
import type { NamedGuestId } from '../../sim/types';
import { t } from './i18n';

/** Texts of the objects guests gave the shop (#257), by who gave them. */

/** "Chậu trầu bà", as it stands alone in a row; chị Hoa's daisies become a vase. */
export function objectName({ id, stage }: Pick<ShopObject, 'id' | 'stage'>): string {
  return id === 'chi_hoa' && stage === 2 ? t('data.object.chi_hoa.name2') : t(`data.object.${id}.name`);
}

/** The same inside a sentence: "chậu trầu bà", "a pothos plant". */
export function objectInText(id: NamedGuestId): string {
  return t(`data.object.${id}.inText`);
}

/** Where the object comes from; only the named guests' have one here, a regular's is in the Sổ khách quen. */
export function objectStory(id: NamedGuestId): string {
  return t(`data.object.${id}.story`);
}

/** "Cất đi" or "Bày ra". */
export function objectAction(away: boolean): string {
  return t(away ? 'panels.tasks.objectPutOut' : 'panels.tasks.objectPutAway');
}

