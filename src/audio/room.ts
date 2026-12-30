import { crowd, type ShopNow } from './cues';
import type { Instrument } from './instruments';

/**
 * The room of the shop (#276): the talk of the guests, near and far, and the
 * rain. Each is a loop that has a source only while it can be heard: with the
 * sound slider at 0, on a pause and on a hidden page nothing runs.
 */

/** The gain of each loop, and the top of what is heard of the talk, Hz. */
export interface RoomLevels {
  near: number;
  far: number;
  rain: number;
  tone: number;
}
type LoopName = Exclude<keyof RoomLevels, 'tone'>;

/** `speed` 0.5 is the talk as made (TALK in instruments.ts); the far one is slower, so the two repeat together after minutes and not after 9 s. `change`: time constant of its gain, s. */
const LOOPS: Record<LoopName, { id: Instrument; speed: number; change: number }> = {
  near: { id: 'talk', speed: 0.5, change: 0.8 },
  far: { id: 'talk', speed: 0.5 * 0.87, change: 0.8 },
  rain: { id: 'rain', speed: 1, change: 1 },
};
/** A loop that ends goes down with this time constant and stops after STOP_S, s: no click. */
const FADE_S = 0.1;
const STOP_S = 0.5;
/** Under this a phone speaker only rattles, Hz. */
const FLOOR_HZ = 220;

/** What the shop sounds like now; null: no shop, or no sound at all. It rains before the day too, as on the screen; a skip (#132) is silent. */
export function roomLevels(shop: ShopNow | null): RoomLevels {
  const on = shop !== null && !shop.paused && !shop.skipping && shop.phase !== 'report';
  const guests = on && shop.phase !== 'preparation' ? crowd(shop.guests) : 0;
  return {
    near: 0.27 * Math.pow(guests, 0.7),
    far: 0.2 * Math.max(0, 1.4 * guests - 0.4),
    rain: on && shop.rain ? 0.2 : 0,
    tone: 1400 + 3200 * guests,
  };
}

export interface Room {
  /** Brings the loops to `levels`: starts those now heard, ends those at 0. A loop whose buffer is not made yet starts at a later call. */
  follow(levels: RoomLevels): void;
  /** Stops every loop at once: the page hides, and a suspended context would not finish a fade. */
  stop(): void;
}

export function createRoom(ctx: AudioContext, out: AudioNode, bufferOf: (id: Instrument) => AudioBuffer | undefined): Room {
  const floor = ctx.createBiquadFilter();
  const top = ctx.createBiquadFilter();
  floor.type = 'highpass';
  floor.frequency.value = FLOOR_HZ;
  top.type = 'lowpass';
  let tone = roomLevels(null).tone;
  top.frequency.value = tone;
  floor.connect(top).connect(out);
  const running = new Map<LoopName, { src: AudioBufferSourceNode; gain: GainNode; level: number }>();
  /** Sources that go down and have not ended yet. */
  const ending = new Set<AudioBufferSourceNode>();

  function start(name: LoopName): void {
    const { id, speed } = LOOPS[name];
    const buffer = bufferOf(id);
    if (!buffer) return;
    const src = ctx.createBufferSource();
    const gain = ctx.createGain();
    src.buffer = buffer;
    src.loop = true;
    src.playbackRate.value = speed;
    gain.gain.value = 0;
    src.connect(gain).connect(name === 'rain' ? out : floor);
    src.start(0, Math.random() * buffer.duration);
    running.set(name, { src, gain, level: 0 });
  }

  return {
    follow(levels) {
      const t = ctx.currentTime;
      for (const name of Object.keys(LOOPS) as LoopName[]) {
        const level = levels[name];
        if (level > 0 && !running.has(name)) start(name);
        const loop = running.get(name);
        if (!loop || loop.level === level) continue;
        loop.level = level;
        loop.gain.gain.setTargetAtTime(level, t, level > 0 ? LOOPS[name].change : FADE_S);
        if (level > 0) continue;
        const { src } = loop;
        ending.add(src);
        src.onended = () => void ending.delete(src);
        src.stop(t + STOP_S);
        running.delete(name);
      }
      if (levels.tone !== tone) top.frequency.setTargetAtTime((tone = levels.tone), t, 0.5);
    },
    stop() {
      for (const src of [...[...running.values()].map((l) => l.src), ...ending]) {
        src.stop();
        src.disconnect();
      }
      running.clear();
      ending.clear();
    },
  };
}
