import { afterEach, describe, expect, it } from 'vitest';
import { setLocale } from '../../src/ui/core/i18n';
import { CLOSING_MINUTE, PEAK_WINDOWS } from '../../src/sim/clock';
import { OPEN_CLOSING_MINUTE, OPEN_PEAK_STARTS, openingNext, phaseLabelAt } from '../../src/ui/core/phase';

// UX-606: "Mở cửa · tới 11:00" read as the shop closing at 11:00. While open the
// label names the next mark: the next peak, or closing after the last peak.
describe('opening phase names its next mark (UX-606)', () => {
  afterEach(() => setLocale('vi'));

  it.each([
    [7 * 60, 'Mở cửa · cao điểm lúc 11:00'],
    [14 * 60, 'Mở cửa · cao điểm lúc 17:00'],
    [19 * 60 + 30, 'Mở cửa · đóng cửa lúc 20:00'],
  ])('vi at minute %i: %s', (minute, label) => {
    expect(phaseLabelAt('opening', minute)).toBe(label);
    expect(label).not.toMatch(/sáng/);
  });

  it.each([
    [14 * 60, 'Open · rush at 17:00'],
    [19 * 60 + 30, 'Open · closes at 20:00'],
  ])('en at minute %i: %s', (minute, label) => {
    setLocale('en');
    expect(phaseLabelAt('opening', minute)).toBe(label);
    expect(label).not.toMatch(/Morning/);
  });

  it('keeps its copy of the hours equal to the sim clock', () => {
    expect(OPEN_PEAK_STARTS).toEqual(PEAK_WINDOWS.map(([start]) => start));
    expect(OPEN_CLOSING_MINUTE).toBe(CLOSING_MINUTE);
  });

  it('adds nothing to the other phases', () => {
    expect(openingNext('peak', 12 * 60)).toBeNull();
    expect(openingNext('preparation', 7 * 60)).toBeNull();
    expect(phaseLabelAt('peak', 12 * 60)).toBe('Cao điểm');
    expect(phaseLabelAt('closing', 20 * 60 + 10)).toBe('Đóng cửa');
  });
});
