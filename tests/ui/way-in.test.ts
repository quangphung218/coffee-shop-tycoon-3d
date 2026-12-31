// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createStreetScene } from '../../src/game';
import { saveGame } from '../../src/save/save';
import { createMemoryStorage } from '../../src/save/storage';
import { createNewGame } from '../../src/sim/state';
import { NEW_GAME, RETURN, STILL_FADE_MS, createOpening, watchSkip, type OpeningParts, type StreetPose } from '../../src/ui/core/opening';

// The way from the street into the shop (#263, slices 5 to 7).
const off: (() => void)[] = [];
afterEach(() => {
  off.splice(0).forEach((f) => f());
  document.documentElement.className = '';
  document.body.replaceChildren();
});

function setup(over: { still?: () => boolean; settled?: () => boolean } = {}) {
  let t = 1000;
  const poses: (StreetPose | null)[] = [];
  const parts = { html: document.documentElement, show: (p: StreetPose | null) => void poses.push(p), still: vi.fn(over.still ?? (() => false)), fade: vi.fn(), ring: vi.fn(() => true), arrived: vi.fn(), now: () => t, ...(over.settled && { settled: over.settled }) };
  const opening = createOpening(parts satisfies OpeningParts);
  const run = (seconds: number): void => {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      t += 1000 / 60;
      opening.frame();
    }
  };
  return { opening, poses, parts, run };
}

describe('behind the menu', () => {
  it('comes closer only once the bulbs of the page are gone: until then they lie on those of the scene', () => {
    let settled = false;
    const { opening, poses, run } = setup({ settled: () => settled });
    opening.street();
    run(5);
    expect(poses.at(-1)!.grow).toBe(1);
    settled = true;
    run(0.1);
    expect(poses.at(-1)!.grow).toBeGreaterThan(1);
    expect(poses.at(-1)!.grow).toBeLessThan(1.01);
    run(20);
    expect(poses.at(-1)!.grow).toBeCloseTo(1.04);
  });
});

describe('the camera goes in', () => {
  it.each([
    ['a new game within 3.0 s', false, NEW_GAME, 3],
    ['a saved one within 1.7 s', true, RETURN, 1.7],
  ] as const)('%s, forward only, and gives the shop over once', (_, returning, times, most) => {
    expect(times.wait + times.move + times.hud).toBeLessThanOrEqual(most);
    const { opening, poses, parts, run } = setup();
    opening.street();
    run(0.5);
    expect(poses.at(-1)).toMatchObject({ k: 0, door: 0 });
    expect(opening.enter(returning)).toBe(true);
    expect(opening.moving).toBe(true);
    expect(document.documentElement.classList.contains('is-opening')).toBe(true);
    poses.length = 0;
    run(times.wait + times.move - 0.1);
    expect(opening.moving).toBe(true);
    const ks = poses.map((p) => p!.k);
    // Over 0 at once: the traffic leaves the door free.
    expect(ks[0]).toBeGreaterThan(0);
    expect([...ks].sort((a, b) => a - b)).toEqual(ks);
    expect(poses.at(-1)!.door).toBeCloseTo(1);
    run(0.2);
    expect(opening.moving).toBe(false);
    expect(poses.at(-1)).toBeNull();
    expect(parts.arrived).toHaveBeenCalledTimes(1);
    expect(document.documentElement.className).toBe('hud-in');
    run(1);
    expect(poses.at(-1)).toBeNull();
    expect(document.documentElement.className).toBe('');
  });

  it('stands still at night, with no HUD, and goes in from there as from the menu (#265)', () => {
    const { opening, poses, run } = setup();
    opening.night();
    expect(opening.nightly).toBe(true);
    expect(opening.moving).toBe(false);
    expect(document.documentElement.classList.contains('is-opening')).toBe(true);
    run(3);
    expect(new Set(poses.map((p) => JSON.stringify(p)))).toEqual(new Set([JSON.stringify({ k: 0, door: 0, grow: 1, still: true })]));
    expect(opening.enter(true)).toBe(true);
    expect([opening.nightly, opening.moving]).toEqual([false, true]);
    run(RETURN.wait + RETURN.move + 0.1);
    expect(opening.moving).toBe(false);
    expect(document.documentElement.classList.contains('is-opening')).toBe(false);
  });

  it('with less motion the shop fades in after the night, and the HUD is back', () => {
    const { opening, poses, parts } = setup({ still: () => true });
    opening.night();
    opening.enter(true);
    expect(poses.at(-1)).toBeNull();
    expect(parts.fade).toHaveBeenCalledExactlyOnceWith(STILL_FADE_MS);
    expect(document.documentElement.className).toBe('');
  });

  it('does not run for a game that starts in the shop (Chơi lại); back on the menu it is ready again', () => {
    const { opening } = setup();
    expect(opening.enter(false)).toBe(false);
    opening.street();
    opening.enter(false);
    opening.finish();
    expect(opening.enter(false)).toBe(false);
    opening.street();
    expect(document.documentElement.className).toBe('');
    expect(opening.enter(true)).toBe(true);
  });

  it('with less motion there is a 200 ms fade in its place; asked for on the way, the move ends', () => {
    const a = setup({ still: () => true });
    a.opening.street();
    a.opening.enter(false);
    expect(a.opening.moving).toBe(false);
    expect(a.poses.at(-1)).toBeNull();
    expect(a.parts.fade).toHaveBeenCalledWith(STILL_FADE_MS);
    const b = setup();
    b.opening.street();
    b.opening.enter(false);
    b.run(0.5);
    b.parts.still.mockReturnValue(true);
    b.run(0.02);
    expect(b.opening.moving).toBe(false);
  });

  it('rings once: at the tap, or a moment later when the sound starts with that tap, never late', () => {
    const late = setup();
    late.parts.ring.mockReturnValue(false);
    late.opening.street();
    late.opening.enter(false);
    late.run(0.2);
    late.parts.ring.mockReturnValue(true).mockClear();
    late.run(2);
    expect(late.parts.ring).toHaveBeenCalledTimes(1);
    const never = setup();
    never.parts.ring.mockReturnValue(false);
    never.opening.street();
    never.opening.enter(false);
    never.run(NEW_GAME.door + 0.05);
    never.parts.ring.mockClear();
    never.run(1);
    expect(never.parts.ring).not.toHaveBeenCalled();
  });
});

describe('a second tap or key', () => {
  function onTheWay() {
    const s = setup();
    off.push(watchSkip(window, s.opening));
    const btn = document.createElement('button');
    const got: string[] = [];
    for (const type of ['pointerdown', 'click', 'keydown', 'keyup']) btn.addEventListener(type, () => got.push(type));
    document.body.append(btn);
    const send = (type: string, init: KeyboardEventInit = {}): Event => {
      const e = type.startsWith('key') ? new KeyboardEvent(type, { bubbles: true, cancelable: true, ...init }) : new MouseEvent(type, { bubbles: true, cancelable: true });
      btn.dispatchEvent(e);
      return e;
    };
    s.opening.street();
    s.opening.enter(false);
    return { ...s, got, send };
  }

  it('ends the move at once, and neither it nor its click reaches what is under it; the next tap does', () => {
    const { opening, got, send, parts } = onTheWay();
    send('pointerdown');
    expect(opening.moving).toBe(false);
    expect(parts.arrived).toHaveBeenCalledTimes(1);
    send('click');
    expect(got).toEqual([]);
    send('pointerdown');
    send('click');
    expect(got).toEqual(['pointerdown', 'click']);
  });

  it.each(['Enter', ' ', 'Escape'])('key %j skips and presses nothing; a held one and Shift do not skip', (key) => {
    const { opening, got, send } = onTheWay();
    send('keydown', { key, repeat: true });
    send('keydown', { key: 'Shift' });
    expect(opening.moving).toBe(true);
    expect(send('keydown', { key }).defaultPrevented).toBe(true);
    expect(opening.moving).toBe(false);
    expect(send('keyup', { key }).defaultPrevented).toBe(true);
    expect(got).toEqual([]);
    send('keydown', { key });
    expect(got).toEqual(['keydown']);
  });
});

describe('the shop on the street', () => {
  it.each(['preparation', 'peak', 'report'] as const)('is that of the newest save, in phase %s', (phase) => {
    const storage = createMemoryStorage();
    const state = createNewGame('Quán Mây', 'normal', 3);
    Object.assign(state, { phase, minute: 800, day: 4, money: 12345 });
    saveGame(state, '1', storage);
    const street = createStreetScene(true, storage);
    expect(street).toMatchObject({ shopName: 'Quán Mây', phase, day: 4, money: 12345, paused: false });
    // The hour of a day in progress, else that of the device.
    expect(street.minute).toBe(phase === 'peak' ? 800 : 18 * 60 + 30);
  });

  it('is a new one, with an empty sign to write on, without a save that opens', () => {
    const storage = createMemoryStorage();
    expect(createStreetScene(false, storage)).toMatchObject({ shopName: '', day: 1, minute: 11 * 60 });
    storage.setItem('cst3d:save:1', '{');
    expect(createStreetScene(false, storage).day).toBe(1);
  });
});
