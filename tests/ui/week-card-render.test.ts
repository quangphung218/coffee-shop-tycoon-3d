// @vitest-environment jsdom
// #135: the card drawer. jsdom has no 2D canvas, so the context records the
// calls: no text is drawn before Nunito (both weights, every glyph) is in,
// the figures it draws are the data's, icons come from the atlas when there
// is one, and a missing context or image rejects.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CARD_HEIGHT, CARD_WIDTH, cardText, renderWeekCard, type WeekCardData, type WeekCardEnv } from '../../src/ui/share/weekCard';

const DATA: WeekCardData = {
  shopName: 'Cà Phê Đêm Hồ Gươm',
  week: 2,
  difficulty: 'Khó',
  level: 'Cấp 3 · Quán nhỏ',
  dayRange: 'Ngày 8–14',
  score: 82,
  cups: 2,
  maxCups: 3,
  reward: '+500.000đ',
  goals: [
    { id: 'revenue', label: 'Doanh thu', value: '28.000.000đ', target: '25.000.000đ', pct: 112, reached: true },
    { id: 'profit', label: 'Lợi nhuận', value: '−1.200.000đ', target: '6.000.000đ', pct: 0, reached: false },
  ],
  stars: { value: 4.4, text: '4,4', target: '4,0', reached: true },
  days: [8, 9, 10, 11, 12, 13, 14].map((day) => ({ day, revenue: day * 300_000, short: `${day * 300}k`, weather: day % 2 ? 'rainy' : 'sunny', best: day === 14 })),
  url: 'example.test/cafe',
  fileName: 'tuan-2-ca-phe-dem-ho-guom.png',
  shareText: 'x',
};

interface Call {
  name: string;
  args: unknown[];
  font: string;
}

/** A 2D context that records method calls (with the font set at the time). */
function recorder(): { ctx: CanvasRenderingContext2D; calls: Call[] } {
  const calls: Call[] = [];
  const props: Record<string, unknown> = { font: '' };
  const ctx = new Proxy(props, {
    get(target, key: string) {
      if (key in target) return target[key];
      if (key === 'measureText') return (s: string) => ({ width: s.length * 10 });
      return (...args: unknown[]) => calls.push({ name: key, args, font: String(target.font) });
    },
    set(target, key: string, value) {
      target[key] = value;
      return true;
    },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

function canvasWith(ctx: CanvasRenderingContext2D | null, blob: Blob | null = new Blob(['png'], { type: 'image/png' })): { sizes: [number, number][] } {
  const sizes: [number, number][] = [];
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    sizes.push([this.width, this.height]);
    return ctx as never;
  });
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb: BlobCallback) => cb(blob));
  return { sizes };
}

function deferred(): { promise: Promise<void>; resolve(): void; reject(e: unknown): void } {
  let resolve!: () => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function fontsWith(load: (font: string, text: string) => Promise<unknown>): FontFaceSet {
  return { load: vi.fn(load) } as unknown as FontFaceSet;
}

const env = (over: Partial<WeekCardEnv> = {}): WeekCardEnv => ({ doc: document, atlas: async () => null, ...over });
const texts = (calls: Call[]): string[] => calls.filter((c) => c.name === 'fillText').map((c) => String(c.args[0]));
const flush = async (): Promise<void> => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('renderWeekCard', () => {
  it('draws 1080×1350 and returns the PNG blob', async () => {
    const { ctx } = recorder();
    const { sizes } = canvasWith(ctx);
    const blob = await renderWeekCard(DATA, env());
    expect(sizes).toEqual([[CARD_WIDTH, CARD_HEIGHT]]);
    expect(blob.type).toBe('image/png');
    expect(HTMLCanvasElement.prototype.toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/png');
  });

  it('draws no text before Nunito 400 and 700 are loaded for every glyph of the card', async () => {
    const { ctx, calls } = recorder();
    canvasWith(ctx);
    const gate = deferred();
    const fonts = fontsWith(() => gate.promise);
    const done = renderWeekCard(DATA, env({ fonts }));
    await flush();
    expect(texts(calls)).toEqual([]);
    const loads = (fonts.load as ReturnType<typeof vi.fn>).mock.calls as [string, string][];
    expect(loads.map(([f]) => f.split(' ')[0]).sort()).toEqual(['400', '700']);
    for (const [f, text] of loads) {
      expect(f).toContain('Nunito');
      expect(text).toBe(cardText(DATA));
      for (const s of ['Cà Phê Đêm Hồ Gươm', 'Điểm tuần', 'Lợi nhuận', 'Đánh giá', 'Ngày 14', 'Đạt mục tiêu', 'Chưa đạt']) expect(text).toContain(s);
    }
    gate.resolve();
    await done;
    expect(texts(calls).length).toBeGreaterThan(0);
  });

  it('draws with the fallback family when a face fails to load', async () => {
    const { ctx, calls } = recorder();
    canvasWith(ctx);
    await renderWeekCard(DATA, env({ fonts: fontsWith(() => Promise.reject(new Error('network'))) }));
    expect(texts(calls)).toContain('82/100');
  });

  it('draws the figures of the data, in the font family of the token', async () => {
    document.documentElement.style.setProperty('--font-family-base', "'Nunito', sans-serif");
    try {
      const { ctx, calls } = recorder();
      canvasWith(ctx);
      await renderWeekCard(DATA, env());
      const drawn = texts(calls);
      for (const s of [DATA.shopName, 'Tuần 2 · Khó · Cấp 3 · Quán nhỏ', 'Ngày 8–14', '82/100', '+500.000đ', '28.000.000đ', ' / 25.000.000đ', '112% mục tiêu', '−1.200.000đ', '0% mục tiêu', '4,4', ' / 4,0 sao', 'Ngày 8', '4200k', 'Coffee Shop Tycoon 3D · example.test/cafe']) {
        expect(drawn, s).toContain(s);
      }
      expect(calls.filter((c) => c.name === 'fillText').every((c) => c.font.endsWith("px 'Nunito Canvas', 'Nunito', sans-serif"))).toBe(true);
    } finally {
      document.documentElement.style.removeProperty('--font-family-base');
    }
  });

  it('leaves out the profit row and the reward when the data has none', async () => {
    const { ctx, calls } = recorder();
    canvasWith(ctx);
    await renderWeekCard({ ...DATA, goals: [DATA.goals[0]!], reward: null }, env());
    const drawn = texts(calls);
    expect(drawn).not.toContain('Lợi nhuận');
    expect(drawn.some((s) => s.startsWith('Thưởng'))).toBe(false);
  });

  it('draws cups, stars and weather from the atlas when it is there, none without it', async () => {
    const atlas = { width: 2048, height: 2048 } as ImageBitmap;
    const a = recorder();
    canvasWith(a.ctx);
    await renderWeekCard(DATA, env({ atlas: async () => atlas }));
    const images = a.calls.filter((c) => c.name === 'drawImage');
    // 3 cups + 5 stars + 7 weather icons.
    expect(images).toHaveLength(3 + 5 + 7);
    expect(images.every((c) => c.args[0] === atlas)).toBe(true);
    vi.restoreAllMocks();

    const b = recorder();
    canvasWith(b.ctx);
    await renderWeekCard(DATA, env({ atlas: () => Promise.reject(new Error('404')) }));
    expect(b.calls.filter((c) => c.name === 'drawImage')).toHaveLength(0);
    expect(texts(b.calls)).toContain('82/100');
  });

  it('rejects without a 2D context', async () => {
    canvasWith(null);
    await expect(renderWeekCard(DATA, env())).rejects.toThrow('no 2D context');
  });

  it('rejects when the browser gives no image', async () => {
    canvasWith(recorder().ctx, null);
    await expect(renderWeekCard(DATA, env())).rejects.toThrow('toBlob gave no image');
  });
});
