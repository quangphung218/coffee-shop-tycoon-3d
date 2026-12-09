import { describe, expect, it } from 'vitest';
import { SKIP_SCENE, saveText, skipState } from '../../scripts/lib/saves.mjs';
import { parseArgs } from '../../scripts/measure-frames.mjs';
import * as save from '../../src/save/save';
import * as sim from '../../src/sim/index';
import * as orders from '../../src/sim/orders';
import { skipBlockedReason } from '../../src/sim/skip';
import * as stateMod from '../../src/sim/state';

const mods = { stateMod, sim, orders };

describe('measure-frames --skip (#132)', () => {
  it('is its own mode, apart from --fx and --scene', () => {
    expect(parseArgs(['--skip', '--runs', '2'])).toMatchObject({ skip: true, runs: 2 });
    expect(() => parseArgs(['--skip', '--fx'])).toThrow(/pick one/);
    expect(() => parseArgs(['--skip', '--scene', 'dusk-rain'])).toThrow(/pick one/);
  });

  it('plays to noon of a peak hour with every role staffed and the player free, so Tua is enabled', () => {
    const s = skipState(mods);
    expect(s.phase).toBe('peak');
    expect(s.minute).toBeGreaterThanOrEqual(SKIP_SCENE.minute);
    expect(s.customers.length).toBeGreaterThan(0);
    expect(skipBlockedReason(s)).toBeNull();
    const loaded = save.migrate(JSON.parse(saveText(save, s).text));
    expect(loaded.ok && skipBlockedReason(loaded.value.state)).toBeNull();
  });
});
