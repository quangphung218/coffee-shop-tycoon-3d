// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { migrate } from '../../src/save/save';
import { SAVE_VERSION } from '../../src/save/slots';
import { createNewGame } from '../../src/sim/state';
import type { GameState, SuggestionKind } from '../../src/sim/types';
import { setLocale } from '../../src/ui/core/i18n';
import { createDailyReport, type ReportTab } from '../../src/ui/report/report';
import { suggestionText } from '../../src/ui/report/savedText';
import { playDay } from '../integration/helpers';

/**
 * UX-605: a save from before #134 holds the report's tips (`suggestions[].text`)
 * and the metrics' advice (`advice`) as Vietnamese text, with no `message` /
 * `adviceMessage`. A player who switched to English must not read that text in
 * the report: it shows a line built from the tip's kind or the metric's id.
 * In Vietnamese the stored text still shows, as before.
 */

type Raw = Record<string, unknown>;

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

/** A played day saved as a build before #134: tips and advice as text alone. */
function oldSave(): Raw {
  const s = createNewGame('Cafe Old', 'normal', 7);
  playDay(s);
  expect(s.lastReport).toBeTruthy();
  const raw = JSON.parse(JSON.stringify(s)) as Raw & { lastReport: { suggestions: Raw[]; insights?: { metrics: Raw[] } } };
  raw.lastReport.suggestions = Object.entries(OLD_TIPS).map(([kind, text]) => ({ kind, text }));
  const metrics = raw.lastReport.insights?.metrics ?? [];
  for (const m of metrics) delete m.adviceMessage;
  expect(metrics.some((m) => m.advice !== '')).toBe(true);
  return raw;
}

function loaded(state: unknown): GameState {
  const r = migrate(JSON.parse(JSON.stringify({ version: SAVE_VERSION, savedAt: 1, state })));
  if (!r.ok) throw new Error(r.error.message);
  return r.value.state;
}

/** Every tab's text of the Daily Report on `state`. */
function reportText(state: GameState): string {
  const view = createDailyReport({ dispatch: () => true });
  document.body.append(view.el);
  view.update(state, true);
  let text = '';
  for (const tab of ['summary', 'insights'] as ReportTab[]) {
    view.showTab(tab);
    view.update(state, true);
    text += `\n${view.el.textContent ?? ''}`;
  }
  view.el.remove();
  return text;
}

afterEach(() => {
  setLocale('vi');
  document.body.replaceChildren();
});

describe('UX-605 report tips and advice from a save before #134', () => {
  it('loads with the tips as text and no message key', () => {
    const s = loaded(oldSave());
    expect(s.lastReport!.suggestions.length).toBe(6);
    for (const tip of s.lastReport!.suggestions) expect(tip.message).toBeUndefined();
  });

  it('English: the report shows no Vietnamese; each tip reads from its kind', () => {
    const s = loaded(oldSave());
    setLocale('en');
    const text = reportText(s);
    const lines = text.split('\n').filter((l) => VIETNAMESE.test(l));
    expect(lines).toEqual([]);
    for (const tip of s.lastReport!.suggestions) {
      const en = suggestionText(tip);
      expect(en, tip.kind).not.toMatch(VIETNAMESE);
      expect(en, tip.kind).not.toBe('');
    }
    expect(text).toContain('Restock the ingredients that are running low');
  });

  it('Vietnamese: the stored tip text still shows, names and counts included', () => {
    const s = loaded(oldSave());
    const text = reportText(s);
    expect(text).toContain(OLD_TIPS.restock);
  });
});
