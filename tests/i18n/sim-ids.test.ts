import { transformSync } from 'esbuild';
import { parseAst } from 'rollup/parseAst';
import { afterEach, describe, expect, it } from 'vitest';
import type { Message } from '../../src/i18n/format';
import { MENU } from '../../src/sim/data/menu';
import { INGREDIENTS } from '../../src/sim/data/ingredients';
import { MARKETING } from '../../src/sim/data/marketing';
import { SEASONAL_STYLES, seasonalVariant } from '../../src/sim/data/seasons';
import { ALL_STYLES } from '../../src/sim/data/styles';
import { UNIFORMS } from '../../src/sim/data/uniforms';
import { UPGRADES } from '../../src/sim/data/upgrades';
import { DAY_EVENTS } from '../../src/sim/data/week';
import { dispatch } from '../../src/sim';
import { NAME_PARAMS, namedText, viNameOf, type NameTable } from '../../src/sim/messageNames';
import { msg } from '../../src/sim/notify';
import { skipBlockedMessage } from '../../src/sim/skip';
import { createNewGame } from '../../src/sim/state';
import type { GameEvent, StaffRole } from '../../src/sim/types';
import { setLocale } from '../../src/ui/core/i18n';
import { localMessage, roleName, spendLabel, upgradeName } from '../../src/ui/core/names';

/**
 * #134 stream B: the sim sends ids and catalogue keys, never Vietnamese text.
 * Every id param resolves to a name in vi (the stored `text`) and in en (the
 * UI); spend lines build their label from ids; src/sim holds no Vietnamese
 * string outside the files another change still moves.
 */

const VIETNAMESE = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
const ROLES: readonly StaffRole[] = ['barista', 'server', 'cleaner', 'marketer', 'none'];

/** Every id of each name table. */
const IDS: Record<NameTable, readonly string[]> = {
  menu: MENU.map((m) => m.id),
  ingredient: INGREDIENTS.map((i) => i.id),
  unit: INGREDIENTS.map((i) => i.id),
  upgrade: UPGRADES.map((u) => u.id),
  style: [...ALL_STYLES.map((s) => s.id), seasonalVariant(SEASONAL_STYLES[0]!.id, 2)!.id],
  campaign: MARKETING.map((m) => m.id),
  uniform: UNIFORMS.map((u) => u.id),
  role: ROLES,
  event: Object.keys(DAY_EVENTS),
};

/** One message per id param, each id of its table in turn. */
function messages(): Message[] {
  return [
    ...IDS.menu.map((item) => msg('order.notReady', { item })),
    msg('report.tip.restockItems', { items: IDS.menu.join(',') }),
    ...IDS.ingredient.map((ingredient) => msg('event.bulkLeftover', { ingredient, qty: 3, unit: ingredient })),
    msg('restock.short', { short: 1000, ingredients: IDS.ingredient.join(',') }),
    ...IDS.upgrade.map((upgrade) => msg('upgrade.needsFirst', { need: upgrade, upgrade })),
    ...IDS.style.map((style) => msg('buy.noMoneyStyle', { style })),
    ...IDS.campaign.map((campaign) => msg('campaign.running', { campaign })),
    ...IDS.uniform.map((uniform) => msg('uniform.atLevel', { uniform, level: 3 })),
    msg('skip.missingRoles', { roles: ROLES.join(',') }),
    ...ROLES.map((role) => msg('event.stallAccepted', { person: 'Tuấn', role })),
  ];
}

afterEach(() => setLocale('vi'));

describe('#134 id params', () => {
  it('names every row of every table in Vietnamese', () => {
    for (const table of Object.keys(IDS) as NameTable[]) {
      for (const id of IDS[table]) expect(viNameOf(table, id), `${table}:${id}`).toBeTruthy();
    }
    expect(viNameOf('menu', 'matcha_latte')).toBeUndefined();
    expect(new Set(Object.values(NAME_PARAMS))).toEqual(new Set(Object.keys(IDS)));
  });

  it('writes the same text in vi from the sim (namedText) and the UI (localMessage)', () => {
    for (const m of messages()) {
      const text = namedText(m);
      expect(text, m.key).not.toMatch(/[{}]|\b[a-z]+_[a-z_]+\b/);
      expect(localMessage(m), m.key).toBe(text);
    }
    expect(namedText(msg('skip.missingRoles', { roles: 'barista,cleaner' }))).toBe('Thiếu Pha chế, Dọn dẹp: cần người cho mọi vai mới tua được');
  });

  it('writes every message in en with English names and the person without tone marks', () => {
    setLocale('en');
    for (const m of messages()) {
      const text = localMessage(m)!;
      expect(text, m.key).not.toMatch(VIETNAMESE);
      expect(text, m.key).not.toMatch(/[{}]/);
    }
    expect(localMessage(msg('event.stallAccepted', { person: 'Tuấn', role: 'server' }))).toBe('Tuan (Server) works the fair stall all day');
    expect(localMessage(msg('upgrade.needsFirst', { need: 'expand_area', upgrade: 'sofa_corner' }))).toBe(`Needs ${upgradeName('expand_area')} before ${upgradeName('sofa_corner')}`);
    expect(roleName('barista')).toBe('Barista');
  });

  it('shows the skip refusal in the current locale', () => {
    const s = createNewGame('Quán Tua', 'normal', 3);
    const m = skipBlockedMessage(s)!;
    expect(m.key).toBe('skip.notOpen');
    expect(localMessage(m)).toBe('Chỉ tua được khi quán đang mở cửa');
    setLocale('en');
    expect(localMessage(m)).toBe('You can skip only while the shop is open');
  });
});

describe('#134 spend lines', () => {
  type Spend = Extract<GameEvent, { type: 'spend' }>;

  it('build their label from the ids: the stored Vietnamese label in vi, English in en', () => {
    const s = createNewGame('Quán Chi', 'normal', 5);
    s.money = 1_000_000_000;
    dispatch(s, { type: 'buy_ingredient', ingredientId: 'milk', packs: 1 });
    dispatch(s, { type: 'buy_upgrade', upgradeId: 'tables' });
    dispatch(s, { type: 'start_campaign', campaignId: 'flyers' });
    const spends = s.events.filter((e): e is Spend => e.type === 'spend');
    expect(spends.map((e) => e.id)).toEqual(['milk', 'tables', 'flyers']);
    expect(spends.map(spendLabel)).toEqual(spends.map((e) => e.label));
    expect(spends.map((e) => e.label)).toEqual(['Sữa tươi', 'Thêm bàn ghế lên cấp 1', 'Phát tờ rơi']);
    setLocale('en');
    for (const e of spends) expect(spendLabel(e)).not.toMatch(VIETNAMESE);
    expect(spendLabel(spends[1]!)).toMatch(/ to level 1$/);
  });

  it('name a training and the festival stall, and keep the stored label without the fields (old events)', () => {
    const train: Spend = { type: 'spend', kind: 'upgrade', label: 'Đào tạo Tuấn lên cấp 2', amount: 1, moneyLeft: 0, person: 'Tuấn', level: 2 };
    const stall: Spend = { type: 'spend', kind: 'campaign', label: 'Quầy lễ hội', amount: 1, moneyLeft: 0, id: 'street_festival_stall' };
    const old: Spend = { type: 'spend', kind: 'restock', label: 'Sữa tươi', amount: 1, moneyLeft: 0 };
    expect([train, stall, old].map(spendLabel)).toEqual(['Đào tạo Tuấn lên cấp 2', 'Quầy lễ hội', 'Sữa tươi']);
    setLocale('en');
    expect(spendLabel(train)).toBe('Train Tuan to level 2');
    expect(spendLabel(stall)).not.toMatch(VIETNAMESE);
    expect(spendLabel(old)).toBe('Sữa tươi');
  });
});

/** Every src/sim source, keyed by repo-relative path. */
const SOURCES: Record<string, string> = Object.fromEntries(
  Object.entries(import.meta.glob<string>('../../src/sim/**/*.ts', { query: '?raw', import: 'default', eager: true })).map(([path, src]) => [
    path.replace(/^(\.\.\/)+/, ''),
    src,
  ]),
);

/** Files of src/sim that may still hold Vietnamese strings, each with its reason. */
const VIETNAMESE_ALLOWED: Record<string, string> = {
  'src/sim/data/regularChain.ts': 'regular stories: moved by the regulars change of #134',
  'src/sim/data/regularMilestones.ts': 'regular milestone stories: moved by the regulars change of #134',
  'src/sim/data/regulars.ts': 'regular names and dishes: moved by the regulars change of #134',
  'src/sim/data/staffNames.ts': 'made-up person names, shown through personName',
};

interface Node {
  type: string;
  value?: unknown;
  [k: string]: unknown;
}

/** The Vietnamese strings, templates and regexes of a source (comments are gone after esbuild). */
function vietnameseStrings(src: string): string[] {
  const js = transformSync(src, { loader: 'ts', format: 'esm', target: 'esnext' }).code;
  const out: string[] = [];
  const walk = (n: unknown): void => {
    if (Array.isArray(n)) return n.forEach(walk);
    if (typeof n !== 'object' || n === null) return;
    const node = n as Node;
    if (node.type === 'Literal') {
      const regex = (node as { regex?: { pattern: string } }).regex;
      const text = regex ? regex.pattern : typeof node.value === 'string' ? node.value : '';
      if (VIETNAMESE.test(text)) out.push(text);
    } else if (node.type === 'TemplateElement') {
      const text = (node.value as { cooked?: string }).cooked ?? '';
      if (VIETNAMESE.test(text)) out.push(text);
    }
    for (const [k, v] of Object.entries(node)) if (k !== 'parent') walk(v);
  };
  walk(parseAst(js));
  return out;
}

describe('#134 src/sim writes no Vietnamese', () => {
  it('holds no Vietnamese string, template or regex outside the allowed files', () => {
    const found = Object.entries(SOURCES)
      .filter(([file]) => !(file in VIETNAMESE_ALLOWED))
      .flatMap(([file, src]) => vietnameseStrings(src).map((s) => `${file}: ${s.slice(0, 60)}`));
    expect(found).toEqual([]);
  });

  it('catches a string, a template and a regex', () => {
    expect(vietnameseStrings("const a = 'Sữa';\nconst b = `Cà ${x}`;\nconst c = /Mở /;\n// 'chú thích'")).toEqual(['Sữa', 'Cà ', 'Mở ']);
  });

  it('still needs every allowed file (the list stays current)', () => {
    for (const file of Object.keys(VIETNAMESE_ALLOWED)) expect(vietnameseStrings(SOURCES[file] ?? ''), file).not.toEqual([]);
  });
});
