// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { dispatch as simDispatch } from '../../src/sim';
import { INGREDIENTS } from '../../src/sim/data/ingredients';
import { MENU } from '../../src/sim/data/menu';
import { SEASON_SETS, seasonalVariantsFor } from '../../src/sim/data/seasons';
import { STAFF_TRAITS } from '../../src/sim/data/staffTraits';
import { ALL_STYLES } from '../../src/sim/data/styles';
import { UNIFORMS } from '../../src/sim/data/uniforms';
import { UPGRADES } from '../../src/sim/data/upgrades';
import { createNewGame } from '../../src/sim/state';
import type { GameState } from '../../src/sim/types';
import { setLocale } from '../../src/ui/core/i18n';
import type { PanelContext, PanelRender } from '../../src/ui/hud/panels';
import { renderInventoryPanel } from '../../src/ui/panels/inventory';
import { highPriceEndedText, renderMenuPanel } from '../../src/ui/panels/menu';
import { highWageEndedText, renderStaffPanel } from '../../src/ui/panels/staff';
import { renderStylesPanel, SLOT_LABELS, styleBuyReason, styleConfirmText } from '../../src/ui/panels/styles';
import { renderUpgradesPanel, UPGRADE_GROUPS } from '../../src/ui/panels/upgrades';
import { viName } from '../../src/sim/messageNames';
import { viText } from '../../src/sim/messageNames';

/** Every staff role (StaffRole). */
const ROLES = ['barista', 'server', 'cleaner', 'marketer', 'none'] as const;

// #134, panels area (Menu, Kho, Nhân viên, Phong cách, Nâng cấp): with the
// locale set to English, these panels show no Vietnamese and no raw catalogue
// key. Names from the sim data tables (items, ingredients and their units,
// upgrades, roles, traits, styles, seasons, uniforms, staff names) and the
// player's shop name are taken out first: the data area moves them.

// node:fs through a dynamically named import: the project has no Node types.
const FS_MODULE = 'node:fs';
const fs = (await import(/* @vite-ignore */ FS_MODULE)) as { readFileSync(path: string, encoding: 'utf8'): string };

const VIETNAMESE = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
/** Vietnamese words of the area without tone marks, which VIETNAMESE alone misses. */
const PLAIN_WORDS = /\b(Tem|Kho|Mua|Giá|Cao|Chuẩn|Thấp|Bán|Không|Bật|Tắt|Tuyển|Sàn|Hết|Mới|gói|ly)\b/;
const SHOP = 'Quán Thử Nghiệm';

/** Visible text plus the names screen readers and tooltips read. */
function allText(root: Element): string {
  const attrs = [...root.querySelectorAll('[aria-label],[title],[aria-valuetext]')].flatMap((el) =>
    ['aria-label', 'title', 'aria-valuetext'].map((a) => el.getAttribute(a) ?? ''),
  );
  return [root.textContent ?? '', ...attrs].join('\n');
}

function dataNames(state: GameState): string[] {
  return [
    SHOP,
    ...MENU.map((m) => viName('menu', m.id)),
    ...INGREDIENTS.flatMap((i) => [viName('ingredient', i.id), viName('unit', i.id)]),
    ...UPGRADES.map((u) => viName('upgrade', u.id)),
    ...ROLES.map((r) => viName('role', r)),
    ...Object.values(STAFF_TRAITS).flatMap((tr) => [viText(`data.trait.${tr.id}.name`)!, viText(`data.trait.${tr.id}.desc`)!]),
    ...ALL_STYLES.map((s) => viName('style', s.id)),
    ...seasonalVariantsFor(state.week?.index ?? 1).map((s) => viName('style', s.id)),
    ...SEASON_SETS.map((s) => viText(`data.season.${s.id}.name`)!),
    ...UNIFORMS.map((u) => viName('uniform', u.id)),
    ...state.staff.map((m) => m.name),
    ...state.candidates.map((c) => c.name),
  ];
}

/** The text with the data-table names removed, longest first so a short name never splits a long one. */
function strip(text: string, foreign: readonly string[]): string {
  return [...foreign].sort((a, b) => b.length - a.length).reduce((s, f) => (f ? s.split(f).join(' ') : s), text);
}

function expectEnglish(text: string, state: GameState): void {
  const rest = strip(text, dataNames(state));
  const bad = rest.split('\n').filter((l) => VIETNAMESE.test(l) || PLAIN_WORDS.test(l) || /\bpanels\.\w/.test(l));
  expect(bad).toEqual([]);
}

function game(): GameState {
  return createNewGame(SHOP, 'normal', 5);
}

function mount(render: PanelRender, state: GameState): HTMLElement {
  const body = document.createElement('div');
  document.body.append(body);
  const ctx: PanelContext = { dispatch: (cmd) => simDispatch(state, cmd), getState: () => state, close: () => {} };
  const handle = render(body, ctx);
  handle?.update?.(state);
  return body;
}

beforeEach(() => setLocale('en'));
afterEach(() => {
  setLocale('vi');
  document.body.replaceChildren();
});

describe('#134 panels area (shop group) in English', () => {
  it('Menu: High price running, an item short of stock, a tool missing, an item opening later', () => {
    const state = game();
    simDispatch(state, { type: 'set_policy', policy: 'price', level: 'high' });
    state.inventory = [];
    const body = mount(renderMenuPanel, state);
    expect(body.textContent).toContain('Price level');
    expect(body.textContent).toMatch(/Out of /);
    expectEnglish(allText(body), state);
    expectEnglish(highPriceEndedText(), state);
  });

  it('Menu while open: the locked price choices and the item prices', () => {
    const state = game();
    state.phase = 'peak';
    const body = mount(renderMenuPanel, state);
    expect(body.textContent).toContain('Change prices while preparing tomorrow.');
    expectEnglish(allText(body), state);
  });

  it('Stock: the badges, Auto-restock and the foot hints', () => {
    const state = game();
    const body = mount(renderInventoryPanel, state);
    expect(body.textContent).toContain('Pick the packs to buy');
    body.querySelector<HTMLElement>('[data-action="suggest"]')!.click();
    expectEnglish(allText(body), state);
    state.money = 0;
    body.querySelector<HTMLElement>('[data-action="suggest"]')!.click();
    expectEnglish(allText(body), state);
  });

  it('Staff: no staff, then staff with roles, training and the fire question', () => {
    const state = game();
    const empty = { ...state, staff: [] };
    expectEnglish(allText(mount(renderStaffPanel, empty)), empty);
    document.body.replaceChildren();
    simDispatch(state, { type: 'hire_staff', candidateId: state.candidates[0]!.id, role: 'barista' });
    simDispatch(state, { type: 'set_policy', policy: 'wage', level: 'high' });
    const body = mount(renderStaffPanel, state);
    expect(body.textContent).toContain('Wage level');
    body.querySelector<HTMLElement>('[data-action="fire"]')!.click();
    expect(body.textContent).toContain('Let ');
    expectEnglish(allText(body), state);
    expectEnglish(highWageEndedText(), state);
  });

  it('Styles: tabs, a preview with its buy reason, and the confirm', () => {
    const state = game();
    const body = mount(renderStylesPanel, state);
    expect(Object.values(SLOT_LABELS)).toEqual(['Wall', 'Floor', 'Sign', 'Awning']);
    body.querySelectorAll<HTMLElement>('[data-action="preview"]')[1]!.click();
    expectEnglish(allText(body), state);
    for (const style of ALL_STYLES) {
      expectEnglish(styleBuyReason(state, style) ?? '', state);
      expectEnglish(styleConfirmText({ ...state, money: 1e9 }, style), state);
    }
  });

  it('Styles in a season week, with Stamps short', () => {
    const state = game();
    state.week = { ...state.week!, index: 30 };
    const body = mount(renderStylesPanel, state);
    expect(body.textContent).toContain('This season');
    expectEnglish(allText(body), state);
  });

  it('Upgrades: groups, locked rows, the later and maxed groups, the confirm', () => {
    const state = game();
    state.money = 1e9;
    expect(UPGRADE_GROUPS.map((g) => g.title)).toEqual(['Equipment', 'Space', 'Decor']);
    const body = mount(renderUpgradesPanel, state);
    body.querySelector<HTMLElement>('[data-upgrade] [data-action="buy"]:not([aria-disabled="true"])')?.click();
    expectEnglish(allText(body), state);
    state.shopLevel = 10;
    for (const u of UPGRADES) state.upgrades[u.id] = 99;
    document.body.replaceChildren();
    const maxed = mount(renderUpgradesPanel, state);
    expect(maxed.textContent).toContain('Maxed');
    expectEnglish(allText(maxed), state);
  });
});

describe('#134 panels area (shop group): no Vietnamese left in the code', () => {
  const FILES = ['menu', 'inventory', 'staff', 'styles', 'upgrades'].map((f) => `src/ui/panels/${f}.ts`);

  /** Lines that keep Vietnamese on purpose, each with why. None yet. */
  const ALLOWED: Record<string, string> = {};

  /** Code lines (comments removed) holding a Vietnamese letter, as "file:line text". */
  function vietnameseLines(file: string, src: string): string[] {
    const code = src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
    return code.split('\n').flatMap((raw) => {
      const line = raw.replace(/(^|[^:'"`])\/\/.*$/, '$1').trim();
      return VIETNAMESE.test(line) ? [`${file}:${line}`] : [];
    });
  }

  it('every player-facing string of the five panels comes from the catalogue', () => {
    const found = FILES.flatMap((f) => vietnameseLines(f, fs.readFileSync(f, 'utf8'))).filter((l) => !(l in ALLOWED));
    expect(found).toEqual([]);
  });

  it.each([
    ["h('span', { text: 'Đắt' })", 1],
    ['const x = `Giá ${p}`;', 1],
    ["  label: 'Rẻ', // cheap", 1],
    ['// Giá từng món', 0],
    ['/* Mức giá\n Mức lương */', 0],
  ])('finds %s', (src, n) => {
    expect(vietnameseLines('x.ts', src)).toHaveLength(n);
  });
});
