import { isSandbox } from '../../sim/custom';
import { WEEK_CHALLENGES } from '../../sim/data/challenges';
import { DIFFICULTIES } from '../../sim/data/difficulty';
import { getIngredient } from '../../sim/data/ingredients';
import { levelDef } from '../../sim/data/levels';
import { getCampaign } from '../../sim/data/marketing';
import { getMenuItem } from '../../sim/data/menu';
import { PERSONAS } from '../../sim/data/personas';
import { regularById } from '../../sim/data/regulars';
import { ACHIEVEMENTS } from '../../sim/data/retention';
import { SEASON_SETS } from '../../sim/data/seasons';
import { STAFF_TRAITS } from '../../sim/data/staffTraits';
import { styleById } from '../../sim/data/styles';
import { uniformById } from '../../sim/data/uniforms';
import { getUpgrade } from '../../sim/data/upgrades';
import { DAY_EVENTS } from '../../sim/data/week';
import { nameParams, type NameTable } from '../../sim/messageNames';
import type {
  AchievementId,
  DayEventId,
  Difficulty,
  GameState,
  IngredientId,
  MarketingId,
  MenuItemId,
  PersonaId,
  StaffTraitId,
  UpgradeId,
  WeekChallenge,
} from '../../sim/types';
import type { Message } from '../../i18n/format';
import { vi, type MessageKey } from '../../i18n/vi';
import { t } from './i18n';

/**
 * Names and descriptions of the sim data tables in the current locale (#134),
 * from the `data.*` keys of the catalogue. The tables keep their ids and their
 * Vietnamese `name` for the sim; the UI of every area reads names here. An id
 * the catalogue does not know (a row added without a key, an old save) shows
 * the table's own text, else the id, never a raw key.
 */

function isKey(key: string): key is MessageKey {
  return Object.hasOwn(vi, key);
}

/** The catalogue text of `key`, else `fallback()`: the table's own text; a lookup that throws (unknown id) reads as ''. */
function dataText(key: string, fallback: () => string | undefined, params?: Record<string, number | string>): string {
  if (isKey(key)) return t(key, params);
  try {
    return fallback() ?? '';
  } catch {
    return '';
  }
}

export function itemName(id: MenuItemId): string {
  return dataText(`data.menu.${id}.name`, () => getMenuItem(id).name) || id;
}

export function ingredientName(id: IngredientId): string {
  return dataText(`data.ingredient.${id}.name`, () => getIngredient(id).name) || id;
}

/** "g", "ml", "quả" / "pcs". */
export function ingredientUnit(id: IngredientId): string {
  return dataText(`data.ingredient.${id}.unit`, () => getIngredient(id).unit);
}

export function upgradeName(id: UpgradeId): string {
  return dataText(`data.upgrade.${id}.name`, () => getUpgrade(id).name) || id;
}

export function upgradeDesc(id: UpgradeId): string {
  return dataText(`data.upgrade.${id}.desc`, () => getUpgrade(id).description);
}

/** A shop style, seasonal colour variants ("Tường hoa đào (bản 3)") included. */
export function styleName(id: string): string {
  const def = styleById(id);
  if (def?.baseId !== undefined && def.cycle !== undefined) return t('data.style.variant', { name: styleName(def.baseId), n: String(def.cycle + 1) });
  return dataText(`data.style.${id}.name`, () => def?.name) || id;
}

/** A season by its SEASON_SETS id ("spring"). */
export function seasonName(id: string): string {
  return dataText(`data.season.${id}.name`, () => SEASON_SETS.find((s) => s.id === id)?.name) || id;
}

/** Shop level name: 1 → "Quán nhỏ". */
export function levelName(level: number): string {
  // levelDef clamps to 1..MAX_SHOP_LEVEL, as the UI always read it.
  const def = levelDef(level);
  return dataText(`data.level.${def.level}.name`, () => def.name);
}

export function difficultyName(id: Difficulty): string {
  return dataText(`data.difficulty.${id}.name`, () => DIFFICULTIES[id]?.name) || id;
}

export function campaignName(id: MarketingId): string {
  return dataText(`data.campaign.${id}.name`, () => getCampaign(id).name) || id;
}

export function campaignDesc(id: MarketingId): string {
  return dataText(`data.campaign.${id}.desc`, () => getCampaign(id).description);
}

export function uniformName(id: string): string {
  return dataText(`data.uniform.${id}.name`, () => uniformById(id)?.name) || id;
}

export function traitName(id: StaffTraitId): string {
  return dataText(`data.trait.${id}.name`, () => STAFF_TRAITS[id]?.name) || id;
}

export function traitDesc(id: StaffTraitId): string {
  return dataText(`data.trait.${id}.desc`, () => STAFF_TRAITS[id]?.description);
}

export function achievementName(id: AchievementId): string {
  return dataText(`data.achievement.${id}.name`, () => ACHIEVEMENTS[id]?.name) || id;
}

export function achievementDesc(id: AchievementId): string {
  return dataText(`data.achievement.${id}.desc`, () => ACHIEVEMENTS[id]?.description);
}

export function personaName(id: PersonaId): string {
  return dataText(`data.persona.${id}.name`, () => PERSONAS[id]?.name) || id;
}

/** A regular by id; the generated regulars of season 3+ (E-32) keep their built name. */
export function regularName(id: string): string {
  return dataText(`data.regular.${id}.name`, () => regularById(id)?.name) || id;
}

/** The long name of a day event (DAY_EVENTS); the HUD chip has its own short labels. */
export function dayEventName(id: DayEventId): string {
  return dataText(`data.event.${id}.name`, () => DAY_EVENTS[id]?.name) || id;
}

export function dayEventDesc(id: DayEventId): string {
  return dataText(`data.event.${id}.desc`, () => DAY_EVENTS[id]?.description);
}

/** The effect line of an event that has one, else ''. */
export function dayEventEffect(id: DayEventId): string {
  return dataText(`data.event.${id}.effect`, () => DAY_EVENTS[id]?.effect);
}

/**
 * describeChallenge (src/sim/challenges.ts) in the current locale: the name
 * and the description with the week's numbers and item filled in.
 */
export function challengeText(challenge: WeekChallenge): { name: string; description: string } {
  const def = WEEK_CHALLENGES[challenge.id];
  const params = {
    n: challenge.target,
    item: challenge.itemId ? itemName(challenge.itemId) : '',
    stars: def?.minStars ?? 0,
    min: challenge.minServed ?? def?.minServed ?? 0,
  };
  return {
    name: dataText(`data.challenge.${challenge.id}.name`, () => def?.name) || challenge.id,
    description: dataText(`data.challenge.${challenge.id}.desc`, () => def?.description, params),
  };
}

/** The difficulty, or Chơi tự do, then Ván tuỳ chỉnh for a custom game: runLabel (src/sim/custom.ts) in the current locale. */
export function runName(state: Pick<GameState, 'difficulty' | 'mode' | 'custom'>): string {
  const parts = [isSandbox(state) ? t('data.run.sandbox') : difficultyName(state.difficulty)];
  if (state.custom) parts.push(t('data.run.custom'));
  // A no-break space before the "·", as runLabel joins them, so a wrapped line never starts with it.
  return parts.join('\u00a0· ');
}

function tableName(table: NameTable, id: string): string | undefined {
  if (!isKey(`data.${table}.${id}.name`)) return undefined;
  if (table === 'menu') return itemName(id as MenuItemId);
  if (table === 'ingredient') return ingredientName(id as IngredientId);
  return upgradeName(id as UpgradeId);
}

/**
 * A message from the sim (tips, advice) in the current locale, its id params
 * (src/sim/messageNames.ts) shown as names; null when an id is no longer in
 * the catalogue, so the caller shows the Vietnamese text stored with it.
 */
export function localMessage(m: Message): string | null {
  if (!isKey(m.key)) return null;
  const params = nameParams(m.params, tableName);
  return params ? t(m.key, params) : null;
}
