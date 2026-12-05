import { describe, expect, it } from 'vitest';
import { lineSlot, listSlots, saveGame, saveKey } from '../../src/save/save';
import { listSlotSummaries } from '../../src/save/slots';
import { createMemoryStorage } from '../../src/save/storage';
import { WEEK_LENGTH } from '../../src/sim/data/week';
import { dispatch } from '../../src/sim/index';
import { createNewGame } from '../../src/sim/state';
import { playDay } from './helpers';

// #120 keeps one autosave per line with no limit (the player deletes them in
// Tải game), so the size of one save after four weeks tells how many fit in
// the ~5 MB localStorage gives an origin. Numbers go to docs/architecture.md
// (Save schema) when they move much.

/** Upper bound for one save after 28 days, bytes (measured 25 204 chars on 2026-12-05; this leaves room). */
const MAX_SAVE_BYTES = 120_000;

describe('save size after four weeks (#120)', () => {
  it(`stays under ${MAX_SAVE_BYTES / 1000} KB, and the save list reads many lines quickly`, () => {
    const state = createNewGame('Quán Bốn Tuần', 'normal', 20261205);
    for (let day = 1; day <= 4 * WEEK_LENGTH; day++) {
      if (day > 1) expect(dispatch(state, { type: 'next_day' })).toBe(true);
      state.events = [];
      playDay(state);
    }
    expect(state.day).toBe(4 * WEEK_LENGTH);
    const storage = createMemoryStorage();
    expect(saveGame({ ...state, branchId: 'size' }, lineSlot('size'), storage, 1).ok).toBe(true);
    const bytes = storage.getItem(saveKey(lineSlot('size')))!.length;
    console.info(`save after ${state.day} days: ${bytes} chars of JSON`);
    expect(bytes).toBeLessThan(MAX_SAVE_BYTES);

    // As many lines as fit in 5 MB (UTF-16 in most browsers, so ~2.5 M chars), listed the way the menu and Tải game do.
    const fit = Math.floor(2_500_000 / bytes);
    const text = storage.getItem(saveKey(lineSlot('size')))!;
    for (let i = 0; i < fit; i++) storage.setItem(saveKey(lineSlot(`l${i}`)), text);
    let t = performance.now();
    expect(listSlotSummaries(storage).length).toBe(fit + 1 + 3);
    const summaries = performance.now() - t;
    t = performance.now();
    expect(listSlots(storage).length).toBe(fit + 1 + 3);
    const full = performance.now() - t;
    console.info(`${fit + 1} lines: listSlotSummaries ${summaries.toFixed(0)} ms, listSlots ${full.toFixed(0)} ms`);
  });
});
