import { afterEach, describe, expect, it } from 'vitest';
import { enData } from '../../src/i18n/en/data';
import { viData } from '../../src/i18n/vi/data';
import { describeChallenge } from '../../src/sim/challenges';
import { runLabel } from '../../src/sim/custom';
import { WEEK_CHALLENGES } from '../../src/sim/data/challenges';
import { DIFFICULTIES } from '../../src/sim/data/difficulty';
import { INGREDIENTS } from '../../src/sim/data/ingredients';
import { LEVELS } from '../../src/sim/data/levels';
import { MARKETING } from '../../src/sim/data/marketing';
import { MENU } from '../../src/sim/data/menu';
import { PERSONAS } from '../../src/sim/data/personas';
import { NEW_REGULARS, REGULARS, generatedRegular } from '../../src/sim/data/regulars';
import { ACHIEVEMENTS } from '../../src/sim/data/retention';
import { SEASONAL_STYLES, SEASON_SETS, seasonalVariant } from '../../src/sim/data/seasons';
import { STAFF_TRAITS } from '../../src/sim/data/staffTraits';
import { STYLES } from '../../src/sim/data/styles';
import { UNIFORMS } from '../../src/sim/data/uniforms';
import { UPGRADES } from '../../src/sim/data/upgrades';
import { DAY_EVENTS } from '../../src/sim/data/week';
import type { GameState, MenuItemId, WeekChallenge, WeekChallengeId } from '../../src/sim/types';
import { setLocale } from '../../src/ui/core/i18n';
import * as names from '../../src/ui/core/names';

// #134, data area: every row of the sim data tables has its catalogue keys,
// the Vietnamese key reads exactly as the table's own text (the sim and the
// areas not moved yet still read the table), and names.ts gives the English
// one with setLocale('en').

const VIETNAMESE = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;

/** Every [key, table text] pair the catalogue must hold, read from the tables themselves. */
function tableTexts(): [string, string | undefined][] {
  return [
    ...MENU.map((m): [string, string] => [`data.menu.${m.id}.name`, m.name]),
    ...INGREDIENTS.flatMap((i): [string, string][] => [
      [`data.ingredient.${i.id}.name`, i.name],
      [`data.ingredient.${i.id}.unit`, i.unit],
    ]),
    ...UPGRADES.flatMap((u): [string, string][] => [
      [`data.upgrade.${u.id}.name`, u.name],
      [`data.upgrade.${u.id}.desc`, u.description],
    ]),
    ...[...STYLES, ...SEASONAL_STYLES].map((s): [string, string] => [`data.style.${s.id}.name`, s.name]),
    ...SEASON_SETS.map((s): [string, string] => [`data.season.${s.id}.name`, s.name]),
    ...LEVELS.map((l): [string, string] => [`data.level.${l.level}.name`, l.name]),
    ...Object.values(DIFFICULTIES).map((d): [string, string] => [`data.difficulty.${d.id}.name`, d.name]),
    ...MARKETING.flatMap((m): [string, string][] => [
      [`data.campaign.${m.id}.name`, m.name],
      [`data.campaign.${m.id}.desc`, m.description],
    ]),
    ...UNIFORMS.map((u): [string, string] => [`data.uniform.${u.id}.name`, u.name]),
    ...Object.values(STAFF_TRAITS).flatMap((t): [string, string][] => [
      [`data.trait.${t.id}.name`, t.name],
      [`data.trait.${t.id}.desc`, t.description],
    ]),
    ...Object.values(ACHIEVEMENTS).flatMap((a): [string, string][] => [
      [`data.achievement.${a.id}.name`, a.name],
      [`data.achievement.${a.id}.desc`, a.description],
    ]),
    ...Object.values(PERSONAS).map((p): [string, string] => [`data.persona.${p.id}.name`, p.name]),
    ...[...REGULARS, ...NEW_REGULARS].map((r): [string, string] => [`data.regular.${r.id}.name`, r.name]),
    ...Object.values(DAY_EVENTS).flatMap((e): [string, string | undefined][] => [
      [`data.event.${e.id}.name`, e.name],
      [`data.event.${e.id}.desc`, e.description],
      ...(e.effect !== undefined ? [[`data.event.${e.id}.effect`, e.effect] as [string, string]] : []),
    ]),
    ...Object.values(WEEK_CHALLENGES).flatMap((c): [string, string][] => [
      [`data.challenge.${c.id}.name`, c.name],
      [`data.challenge.${c.id}.desc`, c.description],
    ]),
  ];
}

const VI = viData as Readonly<Record<string, string>>;

afterEach(() => setLocale('vi'));

describe('#134 data area: the catalogue and the tables', () => {
  it('has a key for every table row, with the table text in Vietnamese', () => {
    const wrong = tableTexts().filter(([key, text]) => VI[key] !== text);
    expect(wrong).toEqual([]);
  });

  it('holds no key for a row the tables do not have', () => {
    const known = new Set([...tableTexts().map(([k]) => k), 'data.style.variant', 'data.run.sandbox', 'data.run.custom']);
    expect(Object.keys(viData).filter((k) => !known.has(k))).toEqual([]);
  });

  it('writes no Vietnamese in English and leaves no English text empty', () => {
    for (const [key, text] of Object.entries(enData)) {
      expect(text, key).not.toMatch(VIETNAMESE);
      expect(text.trim(), key).not.toBe('');
    }
  });
});

describe('#134 names.ts', () => {
  it('reads the table text in Vietnamese', () => {
    for (const m of MENU) expect(names.itemName(m.id)).toBe(m.name);
    for (const i of INGREDIENTS) expect([names.ingredientName(i.id), names.ingredientUnit(i.id)]).toEqual([i.name, i.unit]);
    for (const u of UPGRADES) expect([names.upgradeName(u.id), names.upgradeDesc(u.id)]).toEqual([u.name, u.description]);
    for (const s of [...STYLES, ...SEASONAL_STYLES]) expect(names.styleName(s.id)).toBe(s.name);
    for (const s of SEASON_SETS) expect(names.seasonName(s.id)).toBe(s.name);
    for (const l of LEVELS) expect(names.levelName(l.level)).toBe(l.name);
    for (const d of Object.values(DIFFICULTIES)) expect(names.difficultyName(d.id)).toBe(d.name);
    for (const m of MARKETING) expect([names.campaignName(m.id), names.campaignDesc(m.id)]).toEqual([m.name, m.description]);
    for (const u of UNIFORMS) expect(names.uniformName(u.id)).toBe(u.name);
    for (const t of Object.values(STAFF_TRAITS)) expect([names.traitName(t.id), names.traitDesc(t.id)]).toEqual([t.name, t.description]);
    for (const a of Object.values(ACHIEVEMENTS)) expect([names.achievementName(a.id), names.achievementDesc(a.id)]).toEqual([a.name, a.description]);
    for (const p of Object.values(PERSONAS)) expect(names.personaName(p.id)).toBe(p.name);
    for (const r of [...REGULARS, ...NEW_REGULARS]) expect(names.regularName(r.id)).toBe(r.name);
    for (const e of Object.values(DAY_EVENTS)) {
      expect([names.dayEventName(e.id), names.dayEventDesc(e.id), names.dayEventEffect(e.id)]).toEqual([e.name, e.description, e.effect ?? '']);
    }
  });

  it('writes the colour variant of a seasonal style as the table does', () => {
    const v = seasonalVariant(SEASONAL_STYLES[0]!.id, 2)!;
    expect(names.styleName(v.id)).toBe(v.name);
    setLocale('en');
    expect(names.styleName(v.id)).toBe('Peach blossom wall (edition 3)');
  });

  it('describes every challenge as describeChallenge does, in Vietnamese', () => {
    const samples: WeekChallenge[] = (Object.keys(WEEK_CHALLENGES) as WeekChallengeId[]).map((id) => ({
      id,
      target: 1250,
      itemId: id === 'sell_item' ? ('cold_brew' as MenuItemId) : undefined,
      minServed: id === 'calm_day' ? 35 : undefined,
      reward: { tickets: 5 },
    })) as unknown as WeekChallenge[];
    for (const c of samples) expect(names.challengeText(c), c.id).toEqual(describeChallenge(c));
    setLocale('en');
    const sell = samples.find((c) => c.id === 'sell_item')!;
    expect(names.challengeText(sell).description).toBe('Sell 1250 Cold brew this week.');
    const stars = samples.find((c) => c.id === 'stars_week')!;
    expect(names.challengeText(stars).description).toMatch(/^End all 7 days of the week at \d(\.\d)? stars or more\.$/);
  });

  it('names the run as runLabel does', () => {
    const states: Pick<GameState, 'difficulty' | 'mode' | 'custom'>[] = [
      { difficulty: 'hard' },
      { difficulty: 'easy', mode: 'sandbox' },
      { difficulty: 'normal', custom: { startMoney: 5_000_000 } as GameState['custom'] },
    ];
    for (const s of states) expect(names.runName(s)).toBe(runLabel(s));
    setLocale('en');
    expect(states.map(names.runName)).toEqual(['Hard', 'Sandbox', 'Normal · Custom game']);
  });

  it('gives English names with no Vietnamese and no raw key', () => {
    setLocale('en');
    const all = [
      ...MENU.map((m) => names.itemName(m.id)),
      ...INGREDIENTS.map((i) => names.ingredientName(i.id)),
      ...UPGRADES.flatMap((u) => [names.upgradeName(u.id), names.upgradeDesc(u.id)]),
      ...[...STYLES, ...SEASONAL_STYLES].map((s) => names.styleName(s.id)),
      ...LEVELS.map((l) => names.levelName(l.level)),
      ...[...REGULARS, ...NEW_REGULARS].map((r) => names.regularName(r.id)),
      ...Object.values(DAY_EVENTS).flatMap((e) => [names.dayEventName(e.id), names.dayEventDesc(e.id)]),
    ];
    expect(all.filter((s) => VIETNAMESE.test(s) || /\bdata\.\w/.test(s) || s === '')).toEqual([]);
    expect(names.itemName('latte')).toBe('Latte');
    expect(names.upgradeName('ice_maker')).toBe('Ice maker');
  });

  it('falls back to the table text, then the id, for a row without a key', () => {
    // A generated season 3+ regular (E-32) has no key: its built name shows.
    const generated = generatedRegular(0);
    expect(names.regularName(generated.id)).toBe(generated.name);
    // Ids the tables no longer have (an old save) show as themselves, never a raw key or a throw.
    expect(names.itemName('matcha_latte' as MenuItemId)).toBe('matcha_latte');
    expect(names.upgradeName('jukebox' as never)).toBe('jukebox');
    expect(names.ingredientUnit('saffron' as never)).toBe('');
    // Levels past the top read as the top level, as levelDef clamps them.
    expect(names.levelName(99)).toBe(LEVELS[LEVELS.length - 1]!.name);
  });
});
