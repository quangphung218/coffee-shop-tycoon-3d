import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAudio } from '../../src/audio';
import { INSTRUMENTS } from '../../src/audio/instruments';
import { barSeconds } from '../../src/audio/music';

/** Just enough of Web Audio for createAudio: records state changes and started notes. */
class FakeParam {
  value = 0;
  setValueAtTime(): this {
    return this;
  }
  setTargetAtTime(): this {
    return this;
  }
  linearRampToValueAtTime(): this {
    return this;
  }
  exponentialRampToValueAtTime(): this {
    return this;
  }
  cancelScheduledValues(): this {
    return this;
  }
}

class FakeNode {
  gain = new FakeParam();
  frequency = new FakeParam();
  Q = new FakeParam();
  playbackRate = new FakeParam();
  type = '';
  buffer: unknown = null;
  loop = false;
  constructor(private readonly ctx: FakeContext) {}
  connect<T>(next: T): T {
    return next;
  }
  start(at: number): void {
    this.ctx.starts.push(at);
  }
  stop(): void {}
}

class FakeContext {
  static last: FakeContext | null = null;
  state: AudioContextState | 'interrupted' = 'running';
  currentTime = 0;
  sampleRate = 8000;
  destination = {};
  starts: number[] = [];
  /** Instruments computed so far. */
  buffers = 0;
  suspend = vi.fn(async () => {
    this.state = 'suspended';
  });
  resume = vi.fn(async () => {
    this.state = 'running';
  });
  close = vi.fn(async () => {
    this.state = 'closed';
  });
  constructor() {
    FakeContext.last = this;
  }
  createGain(): FakeNode {
    return new FakeNode(this);
  }
  createOscillator(): FakeNode {
    return new FakeNode(this);
  }
  createBufferSource(): FakeNode {
    return new FakeNode(this);
  }
  createBiquadFilter(): FakeNode {
    return new FakeNode(this);
  }
  createDynamicsCompressor(): Record<string, unknown> {
    const param = new FakeParam();
    return { threshold: param, knee: param, ratio: param, attack: param, release: param, connect: <T>(next: T): T => next };
  }
  createBuffer(): { getChannelData(): Float32Array } {
    this.buffers += 1;
    return { getChannelData: () => new Float32Array(8) };
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  FakeContext.last = null;
  vi.stubGlobal('AudioContext', FakeContext);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function unlocked(): { audio: ReturnType<typeof createAudio>; ctx: FakeContext } {
  const audio = createAudio({ music: 0.5, sfx: 0.5 });
  audio.unlock();
  // The instruments are computed in idle time first, so the only timer left is that of the music.
  vi.advanceTimersByTime(1000);
  audio.setMusic(true);
  return { audio, ctx: FakeContext.last! };
}

describe('audio while the page is hidden (#80)', () => {
  it('suspends the context and stops the music timer when hidden', () => {
    const { audio, ctx } = unlocked();
    expect(ctx.starts.length).toBeGreaterThan(0);
    audio.setHidden(true);
    expect(ctx.suspend).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    // A setMusic(true) while hidden does not start the timer again.
    audio.setMusic(true);
    expect(vi.getTimerCount()).toBe(0);
    audio.dispose();
  });

  it('resumes when visible again, even with no gesture, and restarts the music timer', async () => {
    const { audio, ctx } = unlocked();
    audio.setHidden(true);
    audio.setHidden(false);
    await vi.waitFor(() => expect(ctx.resume).toHaveBeenCalled());
    expect(ctx.state).toBe('running');
    expect(vi.getTimerCount()).toBe(1);
    audio.dispose();
  });

  it('does not stack notes on resume: the next bar starts where the last scheduled one ended', () => {
    const { audio, ctx } = unlocked();
    // One bar is scheduled from 0.1 s, its first note at once.
    const end = Math.min(...ctx.starts) + barSeconds('rest');
    const scheduled = ctx.starts.length;
    ctx.currentTime = 3;
    audio.setHidden(true);
    audio.setHidden(false);
    const added = ctx.starts.slice(scheduled);
    expect(added.length).toBeGreaterThan(0);
    for (const t of added) expect(t).toBeGreaterThanOrEqual(end - 1e-9);
    audio.dispose();
  });

  it('a gesture while hidden does not resume', () => {
    const { audio, ctx } = unlocked();
    audio.setHidden(true);
    audio.unlock();
    expect(ctx.resume).not.toHaveBeenCalled();
    expect(ctx.state).toBe('suspended');
    audio.dispose();
  });

  it('first unlock on a hidden page waits: no context until the page shows', () => {
    const audio = createAudio({ music: 0.5, sfx: 0.5 });
    audio.setHidden(true);
    audio.unlock();
    expect(FakeContext.last).toBeNull();
    audio.setHidden(false);
    audio.unlock();
    expect(FakeContext.last).not.toBeNull();
    audio.dispose();
  });
});

describe('the instruments, computed one by one in idle time (#276)', () => {
  it('stop while the page is hidden and go on when it shows', () => {
    const audio = createAudio({ music: 0.5, sfx: 0.5 });
    audio.prepare();
    const ctx = FakeContext.last!;
    vi.advanceTimersByTime(90);
    expect(ctx.buffers).toBe(2);
    audio.setHidden(true);
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(5000);
    expect(ctx.buffers).toBe(2);
    audio.setHidden(false);
    vi.advanceTimersByTime(5000);
    // None was begun twice: the one that the page left goes on.
    expect(ctx.buffers).toBe(INSTRUMENTS.length);
    expect(vi.getTimerCount()).toBe(0);
    audio.dispose();
  });

  it('go on in the middle of a long one, part by part', () => {
    const audio = createAudio({ music: 0.5, sfx: 0.5 });
    audio.prepare();
    const ctx = FakeContext.last!;
    // Seven short instruments, then two of the voices of the talk.
    vi.advanceTimersByTime(9 * 40);
    expect(ctx.buffers).toBe(8);
    audio.setHidden(true);
    audio.setHidden(false);
    vi.advanceTimersByTime(5 * 40);
    expect(ctx.buffers).toBe(8);
    vi.advanceTimersByTime(5000);
    expect(ctx.buffers).toBe(INSTRUMENTS.length);
    audio.dispose();
  });

  it('stop for good on dispose', () => {
    const audio = createAudio({ music: 0.5, sfx: 0.5 });
    audio.prepare();
    audio.dispose();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('audio after the browser suspends it (#90)', () => {
  it('reports running only while the context runs', () => {
    const audio = createAudio({ music: 0.5, sfx: 0.5 });
    expect(audio.running()).toBe(false);
    audio.unlock();
    expect(audio.running()).toBe(true);
    FakeContext.last!.state = 'suspended';
    expect(audio.running()).toBe(false);
    audio.dispose();
  });

  it('unlock resumes an interrupted context (iOS) as well as a suspended one', () => {
    const { audio, ctx } = unlocked();
    ctx.state = 'interrupted';
    audio.unlock();
    expect(ctx.resume).toHaveBeenCalledTimes(1);
    ctx.state = 'suspended';
    audio.unlock();
    expect(ctx.resume).toHaveBeenCalledTimes(2);
    audio.dispose();
  });
});

describe('audio when the page shows again before suspend() settles (#80)', () => {
  /** Real browsers keep state 'running' until the suspend promise settles. Each call settles the oldest. */
  function slowSuspend(ctx: FakeContext): () => Promise<void> {
    const queue: (() => void)[] = [];
    ctx.suspend = vi.fn(
      () =>
        new Promise<void>((done) => {
          queue.push(() => {
            ctx.state = 'suspended';
            done();
          });
        }),
    );
    return async () => {
      queue.shift()?.();
      for (let i = 0; i < 5; i += 1) await Promise.resolve();
    };
  }

  it('hide then show quickly: resumes once the pending suspend settles', async () => {
    const { audio, ctx } = unlocked();
    const settle = slowSuspend(ctx);
    audio.setHidden(true);
    audio.setHidden(false);
    expect(ctx.state).toBe('running');
    await settle();
    expect(ctx.resume).toHaveBeenCalledTimes(1);
    expect(ctx.state).toBe('running');
    audio.dispose();
  });

  it('hide, show, hide again: stays suspended once the suspend settles', async () => {
    const { audio, ctx } = unlocked();
    const settle = slowSuspend(ctx);
    audio.setHidden(true);
    audio.setHidden(false);
    audio.setHidden(true);
    await settle();
    await settle();
    expect(ctx.resume).not.toHaveBeenCalled();
    expect(ctx.state).toBe('suspended');
    audio.dispose();
  });

  it('a gesture right after showing, while suspend is pending, still ends running', async () => {
    const { audio, ctx } = unlocked();
    const settle = slowSuspend(ctx);
    audio.setHidden(true);
    audio.setHidden(false);
    audio.unlock();
    expect(ctx.state).toBe('running');
    await settle();
    expect(ctx.state).toBe('running');
    audio.dispose();
  });

  it('shown while a second suspend is pending: ends running after it settles', async () => {
    const { audio, ctx } = unlocked();
    const settle = slowSuspend(ctx);
    audio.setHidden(true);
    audio.setHidden(false);
    audio.setHidden(true);
    await settle();
    // The first suspend settled; the second is still pending when the page shows.
    audio.setHidden(false);
    await settle();
    expect(ctx.state).toBe('running');
    audio.dispose();
  });

  it('dispose while suspend is pending: no resume on a closed context', async () => {
    const { audio, ctx } = unlocked();
    const settle = slowSuspend(ctx);
    audio.setHidden(true);
    audio.setHidden(false);
    audio.dispose();
    await settle();
    expect(ctx.resume).not.toHaveBeenCalled();
  });
});
