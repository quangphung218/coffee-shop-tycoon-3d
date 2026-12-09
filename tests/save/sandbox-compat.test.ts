import { describe, expect, it } from 'vitest';
import { lineSlot, listSlots, loadGame, migrate, saveGame, saveKey, writeLine } from '../../src/save/save';
import { SAVE_VERSION, listSlotSummaries } from '../../src/save/slots';
import { createMemoryStorage } from '../../src/save/storage';
import { readImport } from '../../src/save/transfer';
import { isSandbox } from '../../src/sim/custom';
import { DIFFICULTIES } from '../../src/sim/data/difficulty';
import { createNewGame } from '../../src/sim/state';
import type { GameState } from '../../src/sim/types';

/**
 * #136 adds two optional fields, GameState.mode and GameState.custom, at
 * SAVE_VERSION: older saves load as normal games, damaged values are dropped
 * or brought within bounds, and a sandbox game autosaves into a line of its own.
 */

type Raw = Record<string, unknown>;

function fileOf(state: Raw, version = SAVE_VERSION): string {
  return JSON.stringify({ version, savedAt: 1, state });
}

function loaded(text: string): GameState {
  const r = migrate(JSON.parse(text));
  if (!r.ok) throw new Error(r.error.message);
  return r.value.state;
}

describe('#136 save compatibility', () => {
  it('loads a save from before #136 as a normal game, without mode or custom', () => {
    const raw = JSON.parse(JSON.stringify(createNewGame('Quán cũ', 'hard', 5))) as Raw;
    expect('mode' in raw).toBe(false);
    for (const version of [2, 3]) {
      const s = loaded(fileOf(raw, version));
      expect(isSandbox(s)).toBe(false);
      expect(s.mode).toBeUndefined();
      expect(s.custom).toBeUndefined();
      expect(s.money).toBe(DIFFICULTIES.hard.startMoney);
    }
  });

  it('keeps mode and custom through a save and a load', () => {
    const storage = createMemoryStorage();
    const s = createNewGame('Quán tự do', 'normal', 9, { sandbox: true, custom: { startMoney: 10_000_000 } });
    expect(saveGame(s, '1', storage, 1).ok).toBe(true);
    const r = loadGame('1', storage);
    expect(r.ok && r.value.mode).toBe('sandbox');
    expect(r.ok && r.value.custom).toEqual({ startMoney: 10_000_000 });
  });

  it('drops a mode it does not know, so the game loads as a normal one', () => {
    const raw = JSON.parse(JSON.stringify(createNewGame('Quán', 'normal', 9))) as Raw;
    for (const mode of ['Sandbox', 'creative', 1, null, true, {}]) {
      const s = loaded(fileOf({ ...raw, mode }));
      expect('mode' in s, String(mode)).toBe(false);
    }
  });

  it('brings custom values within bounds and drops ones it cannot read', () => {
    const raw = JSON.parse(JSON.stringify(createNewGame('Quán', 'normal', 9))) as Raw;
    expect(loaded(fileOf({ ...raw, custom: { startMoney: 1e15 } })).custom).toEqual({ startMoney: 50_000_000 });
    expect(loaded(fileOf({ ...raw, custom: { startMoney: -5 } })).custom).toEqual({ startMoney: 200_000 });
    expect(loaded(fileOf({ ...raw, custom: { startMoney: 1_234_567 } })).custom).toEqual({ startMoney: 1_235_000 });
    for (const custom of [null, 'x', [], {}, { startMoney: '5' }, { startMoney: null }]) {
      expect('custom' in loaded(fileOf({ ...raw, custom })), JSON.stringify(custom)).toBe(false);
    }
  });

  it('cleans an imported file the same way (Tải game > Nhập file)', () => {
    const raw = JSON.parse(JSON.stringify(createNewGame('Quán', 'normal', 9))) as Raw;
    const r = readImport(fileOf({ ...raw, mode: 'god', custom: { startMoney: 'lots' } }));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect('mode' in r.value.state).toBe(false);
      expect('custom' in r.value.state).toBe(false);
    }
    const ok = readImport(fileOf({ ...raw, mode: 'sandbox' }));
    expect(ok.ok && ok.value.state.mode).toBe('sandbox');
  });

  it('autosaves a sandbox game into its own line, next to a normal game it never touches', () => {
    const storage = createMemoryStorage();
    const normal = createNewGame('Quán thường', 'normal', 1);
    normal.branchId = 'line-normal';
    expect(writeLine(normal, undefined, storage, 10).ok).toBe(true);
    const normalBytes = storage.getItem(saveKey(lineSlot('line-normal')));

    const sandbox = createNewGame('Quán tự do', 'normal', 1, { sandbox: true });
    sandbox.branchId = 'line-sandbox';
    expect(writeLine(sandbox, undefined, storage, 20).ok).toBe(true);
    sandbox.money += 1_000_000;
    expect(writeLine(sandbox, undefined, storage, 30).ok).toBe(true);

    expect(storage.getItem(saveKey(lineSlot('line-normal')))).toBe(normalBytes);
    const rows = listSlots(storage).filter((i) => !i.empty);
    expect(rows.map((i) => [i.shopName, i.sandbox ?? false])).toEqual([
      ['Quán tự do', true],
      ['Quán thường', false],
    ]);
    // The menu's summaries say the same without loading the game.
    expect(listSlotSummaries(storage).filter((i) => !i.empty).map((i) => i.sandbox ?? false)).toEqual([true, false]);
  });
});
