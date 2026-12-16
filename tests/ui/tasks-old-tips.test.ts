// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { dispatch as simDispatch } from '../../src/sim';
import { migrate } from '../../src/save/save';
import { SAVE_VERSION } from '../../src/save/slots';
import { createNewGame } from '../../src/sim/state';
import type { GameState, SuggestionKind } from '../../src/sim/types';
import { setLocale } from '../../src/ui/core/i18n';
import type { PanelContext } from '../../src/ui/hud/panels';
import { renderTasksPanel } from '../../src/ui/panels/tasks';
import { playDay } from '../integration/helpers';

/**
 * UX-605 in the Việc panel: the Gợi ý fold lists yesterday's report tips with
 * `suggestionText`. A save from before #134 holds each tip as Vietnamese text
 * with no `message`; a player who switched to English must read a line built
 * from the tip's kind there too, as in the Daily Report
 * (tests/save/old-report-tips-compat.test.ts).
 */

const VIETNAMESE = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;

/** The stored Vietnamese text of a tip of each kind, as a build before #134 wrote it. */
const OLD_TIPS: Record<SuggestionKind, string> = {
  restock: 'Nhập thêm nguyên liệu cho: Cà phê sữa, Bạc xỉu',
  hire_barista: '12 khách bỏ về vì chờ lâu: tuyển Pha chế để pha nhanh hơn',
  hire_server: '8 khách bỏ về vì chờ lâu: tuyển thêm phục vụ',
  hire_cleaner: '3 khách không có bàn sạch để ngồi: tuyển nhân viên dọn dẹp',
  marketing: 'Quán vắng khách: chạy marketing để kéo thêm khách',
  upgrade: 'Đủ tiền nâng cấp: Cây xanh',
};

/** A played day saved by a build before #134, then loaded: tips as text alone. */
function oldSaveLoaded(): GameState {
  const s = createNewGame('Cafe Old', 'normal', 7);
  playDay(s);
  const raw = JSON.parse(JSON.stringify(s)) as Record<string, unknown> & { lastReport: { suggestions: unknown[] } };
  raw.lastReport.suggestions = Object.entries(OLD_TIPS).map(([kind, text]) => ({ kind, text }));
  const r = migrate(JSON.parse(JSON.stringify({ version: SAVE_VERSION, savedAt: 1, state: raw })));
  if (!r.ok) throw new Error(r.error.message);
  return r.value.state;
}

/** The text of each row in the Việc panel's Gợi ý fold. */
function tipRows(state: GameState): string[] {
  const body = document.createElement('div');
  document.body.append(body);
  const ctx: PanelContext = { dispatch: (cmd) => simDispatch(state, cmd), getState: () => state, close: () => {} };
  renderTasksPanel(body, ctx);
  const head = body.querySelector<HTMLElement>('[data-fold="tips"]');
  if (!head) throw new Error('missing the Gợi ý fold');
  const list = body.querySelector<HTMLElement>(`#${head.getAttribute('aria-controls')}`);
  if (!list) throw new Error('missing the Gợi ý list');
  return [...list.querySelectorAll<HTMLElement>('.item-title')].map((el) => el.textContent ?? '');
}

afterEach(() => {
  setLocale('vi');
  document.body.replaceChildren();
});

describe('UX-605 Việc panel tips from a save before #134', () => {
  it('English: the Gợi ý fold shows no Vietnamese; each tip reads from its kind', () => {
    const s = oldSaveLoaded();
    for (const tip of s.lastReport!.suggestions) expect(tip.message).toBeUndefined();
    setLocale('en');
    const rows = tipRows(s);
    expect(rows).toHaveLength(Object.keys(OLD_TIPS).length);
    for (const row of rows) {
      expect(row).not.toBe('');
      expect(row).not.toMatch(VIETNAMESE);
    }
    expect(rows).toContain('Restock the ingredients that are running low');
  });

  it('Vietnamese: the Gợi ý fold still shows the stored tip text', () => {
    const rows = tipRows(oldSaveLoaded());
    expect(rows).toEqual(Object.values(OLD_TIPS));
  });
});
