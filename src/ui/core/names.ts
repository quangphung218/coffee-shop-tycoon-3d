import { isSandbox, multText, startMoneyMessage } from '../../sim/custom';
import { WEEK_CHALLENGES } from '../../sim/data/challenges';
import { levelDef } from '../../sim/data/levels';
import { regularById } from '../../sim/data/regulars';
import { SEASON_SETS } from '../../sim/data/seasons';
import { styleById } from '../../sim/data/styles';
import { nameKey, nameParams, reviewTextIdOf, reviewTextKey, type NameTable } from '../../sim/messageNames';
import type {
  AchievementId,
  DayEventId,
  Difficulty,
  GameEvent,
  GameState,
  IngredientId,
  MarketingId,
  MenuItemId,
  PersonaId,
  Review,
  StaffRole,
  StaffTraitId,
  UpgradeId,
  WeekChallenge,
} from '../../sim/types';
import type { Message } from '../../i18n/format';
import { vi, type MessageKey } from '../../i18n/vi';
import { currentLocale, t } from './i18n';
import { personName } from './personName';

/**
 * Names and descriptions of the sim data tables in the current locale (#134),
 * from the `data.*` keys of the catalogue. The tables keep only ids; the sim
 * reads its Vietnamese text from the vi catalogue (src/sim/messageNames.ts)
 * and the UI of every area reads names here. An id the catalogue does not
 * know (a row added without a key, an old save) shows the id, never a raw key.
 */

function isKey(key: string): key is MessageKey {
  return Object.hasOwn(vi, key);
}

/** The catalogue text of `key` in the current locale, else ''. */
function dataText(key: string, params?: Record<string, number | string>): string {
  return isKey(key) ? t(key, params) : '';
}

export function itemName(id: MenuItemId): string {
  return dataText(`data.menu.${id}.name`) || id;
}

export function ingredientName(id: IngredientId): string {
  return dataText(`data.ingredient.${id}.name`) || id;
}

/** "g", "ml", "quả" / "pcs". */
export function ingredientUnit(id: IngredientId): string {
  return dataText(`data.ingredient.${id}.unit`);
}

export function upgradeName(id: UpgradeId): string {
  return dataText(`data.upgrade.${id}.name`) || id;
}

export function upgradeDesc(id: UpgradeId): string {
  return dataText(`data.upgrade.${id}.desc`);
}

/** A shop style, seasonal colour variants ("Tường hoa đào (bản 3)") included. */
export function styleName(id: string): string {
  const def = styleById(id);
  if (def?.baseId !== undefined && def.cycle !== undefined) return t('data.style.variant', { name: styleName(def.baseId), n: String(def.cycle + 1) });
  return dataText(`data.style.${id}.name`) || id;
}

/** A season by its SEASON_SETS id ("spring"). */
export function seasonName(id: string): string {
  return dataText(`data.season.${id}.name`) || id;
}

/** The name of the season set at SEASON_SETS index `set` (Season.set). */
export function seasonSetName(set: number): string {
  const id = SEASON_SETS[set]?.id;
  return id === undefined ? '' : seasonName(id);
}

/** Shop level name: 1 → "Quán nhỏ". */
export function levelName(level: number): string {
  // levelDef clamps to 1..MAX_SHOP_LEVEL, as the UI always read it.
  return dataText(`data.level.${levelDef(level).level}.name`);
}

export function difficultyName(id: Difficulty): string {
  return dataText(`data.difficulty.${id}.name`) || id;
}

export function campaignName(id: MarketingId): string {
  return dataText(`data.campaign.${id}.name`) || id;
}

export function campaignDesc(id: MarketingId): string {
  return dataText(`data.campaign.${id}.desc`);
}

export function uniformName(id: string): string {
  return dataText(`data.uniform.${id}.name`) || id;
}

export function traitName(id: StaffTraitId): string {
  return dataText(`data.trait.${id}.name`) || id;
}

export function traitDesc(id: StaffTraitId): string {
  return dataText(`data.trait.${id}.desc`);
}

export function achievementName(id: AchievementId): string {
  return dataText(`data.achievement.${id}.name`) || id;
}

export function achievementDesc(id: AchievementId): string {
  return dataText(`data.achievement.${id}.desc`);
}

export function personaName(id: PersonaId): string {
  return dataText(`data.persona.${id}.name`) || id;
}

/** A staff role: "Pha chế" / "Barista". */
export function roleName(role: StaffRole): string {
  return dataText(`data.role.${role}`) || role;
}

/** A regular by id; the generated regulars of season 3+ (E-32) keep their built name. */
export function regularName(id: string): string {
  return dataText(`data.regular.${id}.name`) || regularById(id)?.name || id;
}

/** The long name of a day event (DAY_EVENTS); the HUD chip has its own short labels. */
export function dayEventName(id: DayEventId): string {
  return dataText(`data.event.${id}.name`) || id;
}

export function dayEventDesc(id: DayEventId): string {
  return dataText(`data.event.${id}.desc`);
}

/** The effect line of an event that has one, else ''. */
export function dayEventEffect(id: DayEventId): string {
  return dataText(`data.event.${id}.effect`);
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
    name: dataText(`data.challenge.${challenge.id}.name`) || challenge.id,
    description: dataText(`data.challenge.${challenge.id}.desc`, params),
  };
}

/** The difficulty, or Chơi tự do, then Ván tuỳ chỉnh for a custom game: runLabel (src/sim/custom.ts) in the current locale. */
export function runName(state: Pick<GameState, 'difficulty' | 'mode' | 'custom'>): string {
  const parts = [isSandbox(state) ? t('data.run.sandbox') : difficultyName(state.difficulty)];
  if (state.custom) parts.push(t('data.run.custom'));
  // A no-break space before the "·", as runLabel joins them, so a wrapped line never starts with it.
  return parts.join(' · ');
}

/** runName and every value a custom game set: runSetupLabel (src/sim/custom.ts) in the current locale. */
export function runSetupName(state: Pick<GameState, 'difficulty' | 'mode' | 'custom'>): string {
  const custom = state.custom;
  if (!custom) return runName(state);
  const { millions, n } = startMoneyMessage(custom.startMoney);
  const parts = [runName(state), t('custom.startMoney', { money: t(millions ? 'custom.moneyMillion' : 'custom.moneyThousand', { n }) })];
  if (custom.customerMult !== undefined) parts.push(t('custom.customers', { mult: multText(custom.customerMult) }));
  if (custom.patienceMult !== undefined) parts.push(t('custom.patience', { mult: multText(custom.patienceMult) }));
  return parts.join(' · ');
}

/** What Chơi tự do leaves out (SANDBOX_RULES_TEXT in src/sim/custom.ts) in the current locale. */
export function sandboxRulesText(): string {
  return t('custom.sandboxRules');
}

function tableName(table: NameTable, id: string): string | undefined {
  if (table === 'style') {
    const def = styleById(id);
    return def && (def.baseId !== undefined || isKey(`data.style.${id}.name`)) ? styleName(id) : undefined;
  }
  const key = nameKey(table, id);
  return isKey(key) ? t(key) : undefined;
}

/**
 * A message from the sim (notify, tips, advice, reasons) in the current
 * locale, its id params (src/sim/messageNames.ts) shown as names and its
 * `person` param (a staff name as stored) through personName; null when an id
 * is no longer in the catalogue, so the caller shows the Vietnamese text
 * stored with it.
 */
export function localMessage(m: Message): string | null {
  if (!isKey(m.key)) return null;
  const params = nameParams(m.params, tableName);
  if (!params) return null;
  const person = params.person;
  return t(m.key, typeof person === 'string' ? { ...params, person: personName(person) } : params);
}

/** localMessage for a reason that may be null; a message whose id is gone shows its raw values. */
export function messageLine(m: Message | null): string | null {
  if (!m) return null;
  return localMessage(m) ?? (isKey(m.key) ? t(m.key, m.params) : m.key);
}

/** What a 'spend' event bought, in the current locale; the stored Vietnamese `label` for an event without the fields (#134). */
export function spendLabel(e: Extract<GameEvent, { type: 'spend' }>): string {
  if (e.person !== undefined && e.level !== undefined) return t('spend.train', { person: personName(e.person), level: e.level });
  const id = e.id;
  if (id === undefined) return e.label;
  if (e.kind === 'upgrade' && e.level !== undefined && isKey(`data.upgrade.${id}.name`)) return t('spend.upgradeLevel', { upgrade: upgradeName(id as UpgradeId), level: e.level });
  if (e.kind === 'restock' && isKey(`data.ingredient.${id}.name`)) return ingredientName(id as IngredientId);
  if (e.kind === 'campaign' && isKey(`data.campaign.${id}.name`)) return campaignName(id as MarketingId);
  if (e.kind === 'campaign' && isKey(`data.event.${id}.name`)) return dayEventName(id as DayEventId);
  return e.label;
}

/**
 * A review's sentence in the current locale (#134): its `textId`; else, for a
 * review saved before it, the stored text in vi and, in en, the sentence whose
 * Vietnamese text matches, or a neutral one by reason and stars.
 */
export function reviewText(review: Pick<Review, 'text' | 'textId' | 'reason' | 'stars'>): string {
  const id = review.textId ?? (currentLocale() === 'vi' ? undefined : reviewTextIdOf(review.text));
  const key = id === undefined ? '' : reviewTextKey(id);
  if (isKey(key)) return t(key);
  if (currentLocale() === 'vi') return review.text;
  const general = review.reason ? reviewTextKey(`general.${review.reason}.0`) : '';
  if (isKey(general)) return t(general);
  return t(review.stars >= 4 ? 'data.review.neutral.good' : review.stars === 3 ? 'data.review.neutral.mixed' : 'data.review.neutral.bad');
}
