// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import INDEX_HTML from '../../index.html?raw';
import { leaveMark, RETURN_KEY } from '../../src/save/returnMark';

// No Node types in the project, and Vitest empties .css imports: node:fs through a dynamically named import.
const FS_MODULE = 'node:fs';
const { readdirSync, readFileSync } = (await import(/* @vite-ignore */ FS_MODULE)) as {
  readdirSync(path: string, options: { recursive: true }): string[];
  readFileSync(path: string, encoding: 'utf8'): string;
};

// #265: the reload of "Nhận hàng". The boot script of index.html paints the night that the page
// before left, and the day over it as far as the page has loaded. On a real page: npm run perf:delivery.

const SCRIPT = /<script>([\s\S]*?)<\/script>/.exec(INDEX_HTML)![1]!;
const BODY = /<body>([\s\S]*)<\/body>/.exec(INDEX_HTML)![1]!.replace(/<script[\s\S]*?<\/script>/g, '');
const mark = { slot: 'line:abc', from: '0.62.0' } as const;
const byId = (id: string): HTMLElement => document.getElementById(id)!;
const source = (id: string): string | null => byId(id).getAttribute('src');
const dawn = (): string => byId('street').style.getPropertyValue('--dawn');

/** Runs the boot script at 10:00 on a page the Service Worker holds; the percent goes in through what it returns. */
function boot({ still = false } = {}): (percent: number) => void {
  class Morning extends Date {
    override getHours(): number {
      return 10;
    }
  }
  const win = { addEventListener: () => undefined, matchMedia: (query: string) => ({ matches: still && query.includes('reduced-motion') }) } as { __cstBulbs?: (percent: number) => void };
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  new Function('window', 'navigator', 'setTimeout', 'Date', SCRIPT)(win, { serviceWorker: { controller: {} } }, () => 0, Morning);
  return win.__cstBulbs!;
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  document.body.innerHTML = BODY;
});

describe('the street makes room for the card (index.html); what is seen of the box: npm run layout', () => {
  const css = /<style>([\s\S]*?)<\/style>/.exec(INDEX_HTML)![1]!.replace(/\s+/g, ' ');

  it('goes up by what the card has over that of the menu, on an upright screen', () => {
    expect(css).toMatch(/@media \(orientation: portrait\) \{ \.street-art \{ translate: 0 calc\(-1 \* max\(0px, var\(--night-card, 0px\) \+ [^;]*- var\(--card-h\)\)\);/);
  });

  it('follows one switch before and after the reload, so it does not jump', () => {
    expect(css).toMatch(/#street:is\(\.has-box, \.is-dawn\) \{ --box-in: 1; \}/);
    expect(css.match(/\.has-box/g)).toHaveLength(1);
  });
});

describe('a browser without @property (Safari before 16.4, Firefox before 128)', () => {
  const files = readdirSync('src', { recursive: true }).filter((f) => f.endsWith('.css'));
  const all = [/<style>([\s\S]*?)<\/style>/.exec(INDEX_HTML)![1]!, ...files.map((f) => readFileSync(`src/${f}`, 'utf8'))].join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
  const names = [...all.matchAll(/@property\s+(--[\w-]+)/g)].map((m) => m[1]!);

  /** The places that read `name` with no value to fall back on. */
  const bare = (css: string, name: string): string[] => css.match(new RegExp(`var\\(\\s*${name}\\s*\\)`, 'g')) ?? [];

  it('finds the registered variables', () => {
    expect(names.sort()).toEqual(['--box-in', '--dawn', '--sb-thumb']);
  });

  it('gives each a value where it is read: the initial one of @property is not there', () => {
    // --sb-thumb is set by the same rule that reads it.
    expect(all).toMatch(/\{\s*--sb-thumb: transparent;[^}]*scrollbar-color: var\(--sb-thumb\) transparent;/);
    expect(bare(all, '--sb-thumb')).toHaveLength(1);
    for (const name of names.filter((n) => n !== '--sb-thumb')) expect(bare(all, name), name).toEqual([]);
  });
});

describe('the street after "Nhận hàng"', () => {
  it('is the evening with its sign and its height, at any hour, and leaves the mark for main.ts', () => {
    leaveMark({ ...mark, next: true, name: 'Quán Mây Trắng Trên Đồi', card: 402 });
    const text = sessionStorage.getItem(RETURN_KEY);
    boot();
    expect(byId('street').className).toBe('is-dawn is-evening');
    expect([source('street-pic'), source('street-dawn')]).toEqual(['./street-evening.webp', './street-day.webp']);
    expect(byId('street').style.getPropertyValue('--night-card')).toBe('402px');
    expect(byId('street-name').textContent).toBe('Quán Mây Trắng Trên Đồi');
    expect(Number(byId('street-name').style.getPropertyValue('--fit'))).toBeCloseTo(14 / 23);
    expect(sessionStorage.getItem(RETURN_KEY)).toBe(text);
  });

  it('shows each picture only once it is there, the evening in one frame with the box', () => {
    leaveMark({ ...mark, next: true });
    boot();
    expect((byId('street-pic') as HTMLImageElement).decoding).toBe('sync');
    for (const id of ['street-pic', 'street-dawn']) {
      expect(byId(id).classList.contains('is-in')).toBe(false);
      byId(id).dispatchEvent(new Event('load'));
      expect(byId(id).classList.contains('is-in')).toBe(true);
    }
  });

  it('gets lighter with the load and never darker', () => {
    leaveMark({ ...mark, next: true });
    const at = boot();
    expect(dawn()).toBe('');
    at(40);
    expect(dawn()).toBe('0.4');
    at(25);
    expect(dawn()).toBe('0.4');
    at(100);
    expect(dawn()).toBe('1');
  });

  it.each([
    ['the device', () => undefined, true],
    ['Cài đặt', () => localStorage.setItem('cst3d:settings', JSON.stringify({ reducedMotion: 'reduce' })), false],
  ])('stays at night with less motion asked for by %s', (_, set, still) => {
    set();
    leaveMark({ ...mark, next: true });
    boot({ still })(80);
    expect(dawn()).toBe('');
    expect(byId('street').classList.contains('is-dawn')).toBe(true);
  });

  it.each([
    ['no mark', null],
    ['a mark for the same minute', JSON.stringify(mark)],
    ['a broken mark', '{"next":tr'],
    ['a mark that is no object', 'true'],
    ['a next that is no yes', JSON.stringify({ ...mark, next: 1 })],
  ])('is as on any visit with %s', (_, text) => {
    if (text !== null) sessionStorage.setItem(RETURN_KEY, text);
    boot()(60);
    expect(byId('street').className).toBe('');
    expect([source('street-pic'), source('street-dawn'), dawn()]).toEqual(['./street-day.webp', null, '']);
  });

  it('takes a broken name and height as none', () => {
    sessionStorage.setItem(RETURN_KEY, JSON.stringify({ ...mark, next: true, name: 5, card: '9' }));
    boot();
    expect(byId('street-name').textContent).toBe('');
    expect(byId('street').style.getPropertyValue('--night-card')).toBe('');
  });
});

describe('the classes of the street in index.html', () => {
  it('are used nowhere in the panels and screens, whose elements would take its styles', () => {
    const style = /<style>([\s\S]*?)<\/style>/.exec(INDEX_HTML)![1]!.replace(/\/\*[\s\S]*?\*\//g, '');
    const mine = new Set([...style.matchAll(/\.((?:street|door)-[a-z-]+)/g)].map((m) => m[1]!));
    expect([...mine]).toEqual(expect.arrayContaining(['street-art', 'street-pic', 'street-dawn', 'door-box']));
    const sources = import.meta.glob<string>(['../../src/ui/**/*.{ts,css}'], { query: '?raw', import: 'default', eager: true });
    expect(Object.keys(sources).length).toBeGreaterThan(50);
    const used = Object.entries(sources).flatMap(([file, text]) => [...mine].filter((c) => new RegExp(`(?<![\\w-])${c}(?![\\w-])`).test(text) && !text.includes(`getElementById('${c}')`)).map((c) => `${file}: ${c}`));
    expect(used).toEqual([]);
  });
});
