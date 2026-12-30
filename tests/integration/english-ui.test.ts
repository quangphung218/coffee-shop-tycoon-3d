// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { en } from '../../src/i18n/en';
import { DEFAULT_SETTINGS } from '../../src/save/settings';
import { createMemoryStorage } from '../../src/save/storage';
import { dispatch } from '../../src/sim';
import { setLocale } from '../../src/ui/core/i18n';
import { listPanels } from '../../src/ui/hud/panels';
import { registerPrepPanels } from '../../src/ui/panels';
import { registerReviewsPanel } from '../../src/ui/report';
import { createShell, type Shell } from '../../src/ui/screens/shell';
import { runOpenDay } from './helpers';

/**
 * #134 acceptance: in English no screen shows Vietnamese (the player's shop
 * name aside) and none shows a raw catalogue key. A whole game runs in the
 * real shell: menu, new game, a few played days with staff, every dock panel,
 * the Daily Report's tabs, Pause, Settings and the week end.
 */

const VIETNAMESE = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
const RAW_KEY = /\b(screens|hud|panels|report|data|regulars|simNames|sim)\.[a-z]\w*\.[\w.]+/;
const SHOP = 'Quán Thử Tiếng Anh';
/** Named in itself on the language picker (tests/i18n/catalogue.test.ts OWN_LANGUAGE_KEYS). */
const ALLOWED = [SHOP, en['screens.settings.language'], en['screens.settings.languageVi']];

const shells: Shell[] = [];
const offs: (() => void)[] = [];
afterEach(() => {
  for (const s of shells.splice(0)) s.dispose();
  for (const off of offs.splice(0)) off();
  document.body.replaceChildren();
  setLocale('vi');
});

/** Text a player sees or hears: text of shown elements, labels, titles, placeholders, alt texts. */
function seen(root: HTMLElement): string[] {
  const out: string[] = [];
  const walk = (el: Element): void => {
    if ((el as HTMLElement).hidden) return;
    for (const a of ['aria-label', 'title', 'placeholder', 'alt', 'aria-valuetext', 'data-tip']) {
      const v = el.getAttribute(a);
      if (v) out.push(v);
    }
    for (const n of el.childNodes) if (n.nodeType === 3 && n.textContent!.trim()) out.push(n.textContent!.trim());
    for (const c of el.children) walk(c);
  };
  walk(root);
  return out;
}

function problems(root: HTMLElement, where: string): string[] {
  return seen(root)
    .map((text) => ALLOWED.reduce((t, a) => t.split(a).join(''), text))
    .filter((text) => VIETNAMESE.test(text) || RAW_KEY.test(text))
    .map((text) => `${where}: ${text.slice(0, 120)}`);
}

function clickText(root: ParentNode, text: string): void {
  const b = [...root.querySelectorAll<HTMLButtonElement>('button')].find((x) => x.textContent?.includes(text));
  if (!b) throw new Error(`no button "${text}"`);
  b.click();
}

const visible = (root: HTMLElement): HTMLElement => root.querySelector<HTMLElement>('.ui-screen:not([hidden]):not([data-screen="report"])')!;

describe('#134 the English game shows no Vietnamese and no raw key', () => {
  it('menu, new game, played days, every panel, report tabs, pause, settings and the week end', () => {
    if (!listPanels().some((p) => p.id === 'tasks')) offs.push(registerPrepPanels(), registerReviewsPanel());
    const root = document.createElement('div');
    document.body.append(root);
    const storage = createMemoryStorage();
    const shell = createShell({ root, storage, settings: { ...DEFAULT_SETTINGS, language: 'en' }, seed: () => 11 });
    shells.push(shell);
    const found: string[] = [...problems(root, 'main menu')];

    clickText(visible(root), en['screens.menu.difficulty']);
    found.push(...problems(root, 'new game'));
    const input = visible(root).querySelector<HTMLInputElement>('input[type="text"]')!;
    input.value = SHOP;
    visible(root).querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    const state = shell.state!;
    found.push(...problems(root, 'HUD, preparation'));

    // A week of auto-played days, so staff, regulars, reviews, events and the week end have content.
    for (let day = 0; day < 7 && !state.week?.result; day++) {
      if (day > 0) dispatch(state, { type: 'next_day' });
      expect(dispatch(state, { type: 'start_day' })).toBe(true);
      // Every minute's events through the shell, as the frame loop does: toasts and autosaves.
      runOpenDay(state, { onMinute: (s) => shell.handleEvents(s.events) });
      shell.update();
      found.push(...problems(root, `day ${state.day} toasts`));
      found.push(...problems(root, `day ${state.day} report, summary`));
      for (const tab of ['insights', 'reviews'] as const) {
        shell.report.showTab(tab);
        found.push(...problems(root, `day ${state.day} report, ${tab}`));
      }
      shell.report.showTab('summary');
    }

    // Every dock panel, the toasts the week left on screen included.
    for (const p of listPanels()) {
      shell.hud.openPanel(p.id);
      shell.update();
      found.push(...problems(root, `panel ${p.id}`));
      shell.hud.closePanel();
    }

    if (state.week?.result) {
      shell.report.el.querySelector<HTMLButtonElement>('[data-action="week-end"]')?.click();
      shell.update();
      found.push(...problems(root, 'week end'));
    }

    shell.openPause();
    found.push(...problems(root, 'pause'));
    clickText(visible(root), en['screens.menu.settings']);
    found.push(...problems(root, 'settings'));

    expect(state.day).toBeGreaterThanOrEqual(5);
    expect(found).toEqual([]);
  });
});
