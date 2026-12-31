import { describe, expect, it } from 'vitest';
import INDEX_HTML from '../../index.html?raw';

/** #263: the still pictures behind the Main Menu and which one the boot script picks. Offline and a failed picture: scripts/check-opening.mjs. */
const FS_MODULE = 'node:fs';
const { statSync, readFileSync } = (await import(/* @vite-ignore */ FS_MODULE)) as { statSync(p: string): { size: number }; readFileSync(p: string, e: 'latin1'): string };
const SCRIPT = /<script>([\s\S]*?)<\/script>/.exec(INDEX_HTML)![1]!;

type Save = { savedAt: number; state: { phase: string; minute: number } } | string;

/** Runs the boot script at `hour` over `saves`; the picture asked for. */
function pictureAt(hour: number, saves: Save[], broken = false, wide?: boolean): string {
  const { early, late } = visit(hour, saves, broken, null, wide);
  // A first visit asks for it only after the menu's script has run.
  expect(early).toBeUndefined();
  return late;
}

/** The same: the picture asked for by the script itself (`early`) and in the end, and what goes on <html> and in <head>. */
function visit(hour: number, saves: Save[], broken = false, controller: object | null = null, wide?: boolean): { early: unknown; late: string; root: string[]; preloads: string[] } {
  const root: string[] = [];
  const preloads: string[] = [];
  let loaded = (): void => undefined;
  const el = (): Record<string, unknown> => ({
    classList: { add: () => undefined, contains: () => false, toggle: () => undefined },
    style: { setProperty: () => undefined },
    dataset: {},
    querySelector: el,
    querySelectorAll: () => [],
    addEventListener: () => undefined,
    setAttribute: () => undefined,
  });
  const pic = el();
  const document = { getElementById: (id: string) => (id === 'street-pic' ? pic : el()), documentElement: { classList: { add: (c: string) => void root.push(c) } }, createElement: el, head: { appendChild: (l: { href: string }) => void preloads.push(l.href) } };
  const texts = saves.map((s) => (typeof s === 'string' ? s : JSON.stringify(s)));
  const storage = {
    get length() {
      if (broken) throw new Error('SecurityError');
      return texts.length;
    },
    key: (i: number) => `cst3d:save:${i + 1}`,
    getItem: (key: string) => (key === 'cst3d:settings' ? null : (texts[Number(key.slice(-1)) - 1] ?? null)),
  };
  class At extends Date {
    override getHours(): number {
      return hour;
    }
    override getMinutes(): number {
      return 0;
    }
  }
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  new Function('window', 'document', 'localStorage', 'navigator', 'location', 'setTimeout', 'Date', SCRIPT.replace('fonts: []', "fonts: ['assets/nunito-x.woff2']"))(
    {
      addEventListener: (type: string, fn: () => void) => type === 'DOMContentLoaded' && (loaded = fn),
      ...(wide !== undefined && { matchMedia: (q: string) => ({ matches: q.includes('landscape') && wide, addEventListener: () => undefined }) }),
    },
    document,
    storage,
    { serviceWorker: { controller } },
    { origin: 'http://x' }, () => 0, At);
  const early = pic.src;
  loaded();
  return { early, late: String(pic.src).replace(/^\.\/street-|\.webp$/g, ''), root, preloads };
}
const save = (savedAt: number, phase: string, minute: number): Save => ({ savedAt, state: { phase, minute } });

describe('street picture (#263)', () => {
  it('has a day and an evening WebP of at most 20 KB upright and 40 KB for a wide screen', () => {
    for (const [name, max, size] of [['day', 20, [900, 1200]], ['evening', 20, [900, 1200]], ['day-wide', 40, [2060, 840]], ['evening-wide', 40, [2060, 840]]] as const) {
      const file = `public/street-${name}.webp`;
      expect(statSync(file).size, file).toBeLessThanOrEqual(max * 1024);
      const bytes = readFileSync(file, 'latin1');
      expect(bytes.slice(8, 12)).toBe('WEBP');
      // A VP8 key frame: its width and height after the start code.
      const at = bytes.indexOf('\x9d\x01\x2a') + 3;
      const u14 = (i: number): number => (bytes.charCodeAt(i) | (bytes.charCodeAt(i + 1) << 8)) & 0x3fff;
      expect([u14(at), u14(at + 2)], file).toEqual(size);
    }
  });

  it('asks for the one picture that fits how the screen is held (QA-001)', () => {
    expect(pictureAt(10, [], false, true)).toBe('day-wide');
    expect(pictureAt(20, [], false, true)).toBe('evening-wide');
    expect(pictureAt(20, [], false, false)).toBe('evening');
  });

  it('follows the device with no day in progress', () => {
    expect(pictureAt(10, [])).toBe('day');
    expect(pictureAt(20, [])).toBe('evening');
    expect(pictureAt(3, [])).toBe('evening');
    expect(pictureAt(20, [save(1, 'preparation', 420)])).toBe('evening');
  });

  it('follows the newest save with the doors open, and passes over a broken one', () => {
    expect(pictureAt(10, [save(5, 'closing', 1140), save(1, 'peak', 720)])).toBe('evening');
    expect(pictureAt(22, [save(1, 'closing', 1140), save(5, 'peak', 720)])).toBe('day');
    expect(pictureAt(22, ['{oops', save(5, 'peak', 720), '"x"'])).toBe('day');
  });

  it('asks at once, and for Nunito, only when the Service Worker holds the files', () => {
    expect(visit(10, [], false, {})).toEqual({ early: './street-day.webp', late: 'day', root: ['has-nunito'], preloads: ['./assets/nunito-x.woff2'] });
    expect(visit(10, [])).toEqual({ early: undefined, late: 'day', root: [], preloads: [] });
  });

  it('still shows one with storage blocked', () => {
    expect(pictureAt(10, [], true)).toBe('day');
  });

  it('loads late and quietly: low priority, and no text when it fails', () => {
    const img = /<img id="street-pic"[^>]*>/.exec(INDEX_HTML)![0];
    expect(img).toContain('fetchpriority="low"');
    expect(img).toContain('alt=""');
    expect(img).not.toContain('src=');
  });
});
