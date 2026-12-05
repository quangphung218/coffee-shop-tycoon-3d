import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAudio } from '../../src/audio';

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
}

class FakeNode {
  gain = new FakeParam();
  frequency = new FakeParam();
  Q = new FakeParam();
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
  createBuffer(): { getChannelData(): Float32Array } {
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

  it('resumes when visible again, even with no gesture, and restarts the music timer', () => {
    const { audio, ctx } = unlocked();
    audio.setHidden(true);
    audio.setHidden(false);
    expect(ctx.resume).toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(1);
    audio.dispose();
  });

  it('does not stack notes on resume: the next bar starts where the last scheduled one ended', () => {
    const { audio, ctx } = unlocked();
    // One bar is scheduled from 0.1 s; it plays until 0.1 + BAR_S (3.2 s).
    const lastBar = Math.max(...ctx.starts);
    const scheduled = ctx.starts.length;
    ctx.currentTime = 2.5;
    audio.setHidden(true);
    audio.setHidden(false);
    const added = ctx.starts.slice(scheduled);
    expect(added.length).toBeGreaterThan(0);
    for (const t of added) expect(t).toBeGreaterThanOrEqual(lastBar + 3.2 - 1e-9);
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
