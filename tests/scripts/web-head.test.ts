// Node environment: vite.config.ts pulls in vite, whose esbuild refuses jsdom.
import { describe, expect, it } from 'vitest';
import config from '../../vite.config';

// node:fs through a dynamically named import: the project has no Node types.
const FS_MODULE = 'node:fs';
const fs = (await import(/* @vite-ignore */ FS_MODULE)) as {
  readFileSync(path: string, encoding?: 'utf8'): string & Uint8Array;
  existsSync(path: string): boolean;
};

const PAGES = 'https://quangphung218.github.io/coffee-shop-tycoon-3d/';
const html = fs.readFileSync('index.html', 'utf8');
const head = html.slice(0, html.indexOf('</head>'));

/** The attributes of every <tag …> in the head. */
function tags(name: string): Record<string, string>[] {
  return [...head.matchAll(new RegExp(`<${name}\\b([^>]*)>`, 'g'))].map((m) =>
    Object.fromEntries([...(m[1] ?? '').matchAll(/([\w:-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]])),
  );
}
const link = (rel: string) => tags('link').find((t) => t.rel === rel);
const meta = (key: string) => tags('meta').find((t) => t.name === key || t.property === key)?.content;

function bytes(path: string): DataView {
  const b = fs.readFileSync(path) as unknown as Uint8Array;
  return new DataView(b.buffer, b.byteOffset, b.byteLength);
}

/** PNG width × height from the IHDR chunk. */
function pngSize(path: string): [number, number] {
  const b = bytes(path);
  expect(String.fromCharCode(b.getUint8(1), b.getUint8(2), b.getUint8(3)), path).toBe('PNG');
  return [b.getUint32(16), b.getUint32(20)];
}

const zlib = (await import(/* @vite-ignore */ 'node:' + 'zlib')) as { inflateSync(b: Uint8Array): Uint8Array };

/** Decodes an 8-bit, non-interlaced RGB or RGBA PNG (what Chrome screenshots write) into RGBA rows. */
function pngPixels(path: string): { width: number; height: number; rgba: Uint8Array } {
  const b = bytes(path);
  const [width, height] = pngSize(path);
  const depth = b.getUint8(24);
  const colour = b.getUint8(25);
  expect(depth, `${path} bit depth`).toBe(8);
  expect([2, 6], `${path} colour type`).toContain(colour);
  expect(b.getUint8(28), `${path} interlace`).toBe(0);
  const channels = colour === 6 ? 4 : 3;
  const chunks: Uint8Array[] = [];
  for (let i = 8; i < b.byteLength; ) {
    const len = b.getUint32(i);
    const type = String.fromCharCode(b.getUint8(i + 4), b.getUint8(i + 5), b.getUint8(i + 6), b.getUint8(i + 7));
    if (type === 'IDAT') chunks.push(new Uint8Array(b.buffer, b.byteOffset + i + 8, len));
    i += 12 + len;
  }
  const joined = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  chunks.reduce((at, c) => (joined.set(c, at), at + c.length), 0);
  const raw = zlib.inflateSync(joined);
  const stride = width * channels;
  const rows = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    expect(filter, `${path} row ${y} filter`).toBeLessThanOrEqual(4);
    for (let x = 0; x < stride; x++) {
      const v = raw[y * (stride + 1) + 1 + x]!;
      const a = x >= channels ? rows[y * stride + x - channels]! : 0;
      const up = y > 0 ? rows[(y - 1) * stride + x]! : 0;
      const c = x >= channels && y > 0 ? rows[(y - 1) * stride + x - channels]! : 0;
      const p = a + up - c;
      const paeth = Math.abs(p - a) <= Math.abs(p - up) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - up) <= Math.abs(p - c) ? up : c;
      const pred = filter === 0 ? 0 : filter === 1 ? a : filter === 2 ? up : filter === 3 ? (a + up) >> 1 : paeth;
      rows[y * stride + x] = (v + pred) & 0xff;
    }
  }
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    for (let k = 0; k < 3; k++) rgba[i * 4 + k] = rows[i * channels + k]!;
    rgba[i * 4 + 3] = channels === 4 ? rows[i * channels + 3]! : 255;
  }
  return { width, height, rgba };
}

/** Pixels that differ from `background` (#rrggbb): how many lie outside radius `r` of the centre, and the furthest one. */
function artOutside(path: string, background: string, r: number): { outside: number; reach: number } {
  const { width, height, rgba } = pngPixels(path);
  const bg = [1, 3, 5].map((i) => parseInt(background.slice(i, i + 2), 16));
  let outside = 0;
  let reach = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const art = rgba[i + 3]! < 250 || Math.abs(rgba[i]! - bg[0]!) > 2 || Math.abs(rgba[i + 1]! - bg[1]!) > 2 || Math.abs(rgba[i + 2]! - bg[2]!) > 2;
      if (!art) continue;
      // Distance of the pixel's far corner from the centre, so a pixel touching the circle counts.
      const d = Math.hypot(Math.abs(x + 0.5 - width / 2) + 0.5, Math.abs(y + 0.5 - height / 2) + 0.5);
      reach = Math.max(reach, d);
      if (d > r) outside++;
    }
  }
  return { outside, reach };
}

/** JPEG width × height from the first SOFn marker. */
function jpegSize(path: string): [number, number] {
  const b = bytes(path);
  let i = 2;
  while (i + 9 < b.byteLength) {
    const marker = b.getUint8(i + 1);
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return [b.getUint16(i + 7), b.getUint16(i + 5)];
    }
    i += 2 + b.getUint16(i + 2);
  }
  throw new Error(`${path}: no SOF marker`);
}

/** A relative URL of the page as the file under public/ it is served from. */
function publicFile(href: string | undefined): string {
  if (!href) throw new Error('no href');
  return `public/${href.replace(/^\.\//, '')}`;
}

describe('page icons and build output (#82)', () => {
  it('names a favicon under the page, so the browser does not ask the origin root for /favicon.ico', () => {
    const icon = link('icon');
    expect(icon?.href).toBe('./favicon.svg');
    expect(icon?.type).toBe('image/svg+xml');
    const svg = fs.readFileSync(publicFile(icon!.href), 'utf8');
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="[\d. ]+">/);
  });

  it('has a 180 px apple-touch-icon', () => {
    const touch = link('apple-touch-icon');
    expect(touch?.href).toBe('./apple-touch-icon.png');
    expect(pngSize(publicFile(touch!.href))).toEqual([180, 180]);
  });

  it('every icon, manifest and stylesheet URL in the head is relative, so it works under the Pages sub-path', () => {
    for (const t of tags('link')) expect(t.href, t.rel).toMatch(/^\.\//);
  });

  it('raises the chunk warning just above the three.js chunk, not off', () => {
    const limit = config.build?.chunkSizeWarningLimit;
    expect(limit).toBeGreaterThanOrEqual(510);
    expect(limit).toBeLessThanOrEqual(600);
  });
});

describe('description, link preview, theme colour and manifest (#92)', () => {
  it('has a Vietnamese and an English description, shared with og:description', () => {
    const text = meta('description');
    expect(text).toMatch(/quán cà phê/);
    // A link sent to someone abroad shows an English sentence too (PO item 5).
    expect(text).toMatch(/coffee shop management game/);
    expect(meta('og:description')).toBe(text);
  });

  it('colours the mobile browser bar with the cream of the loading screen', () => {
    expect(meta('theme-color')).toBe('#f6e7d2');
    expect(html).toMatch(/#boot \{[^}]*background: #f6e7d2;/);
  });

  it('has Open Graph and Twitter card tags with absolute URLs to the Pages site', () => {
    expect(meta('og:type')).toBe('website');
    expect(meta('og:title')).toBe('Coffee Shop Tycoon 3D');
    expect(meta('og:url')).toBe(PAGES);
    const image = meta('og:image')!;
    expect(image.startsWith(PAGES)).toBe(true);
    expect(meta('twitter:card')).toBe('summary_large_image');
    const file = `public/${image.slice(PAGES.length)}`;
    expect(fs.existsSync(file), file).toBe(true);
    expect(jpegSize(file)).toEqual([Number(meta('og:image:width')), Number(meta('og:image:height'))]);
    expect(jpegSize(file)).toEqual([1200, 630]);
  });

  it('links a standalone web app manifest whose icons exist at their stated size', () => {
    expect(link('manifest')?.href).toBe('./manifest.webmanifest');
    const manifest = JSON.parse(fs.readFileSync(publicFile(link('manifest')!.href), 'utf8')) as {
      name: string;
      short_name: string;
      lang: string;
      start_url: string;
      scope: string;
      display: string;
      background_color: string;
      theme_color: string;
      icons: { src: string; sizes: string; type: string; purpose: string }[];
    };
    expect(manifest).toMatchObject({
      name: 'Coffee Shop Tycoon 3D',
      lang: 'vi',
      start_url: './',
      scope: './',
      display: 'standalone',
      background_color: '#f6e7d2',
      theme_color: '#f6e7d2',
    });
    expect(manifest.short_name.length).toBeLessThanOrEqual(12);
    const sizes = new Set<string>();
    for (const icon of manifest.icons) {
      // Relative to the manifest, so the icons resolve under the Pages sub-path too.
      expect(icon.src).not.toMatch(/^(\/|https?:)/);
      const file = `public/${icon.src}`;
      expect(fs.existsSync(file), file).toBe(true);
      if (icon.type === 'image/png') {
        const [w, h] = pngSize(file);
        expect(`${w}x${h}`, file).toBe(icon.sizes);
        sizes.add(icon.sizes);
      }
    }
    expect(sizes).toEqual(new Set(['192x192', '512x512']));
    expect(manifest.icons.some((i) => i.purpose === 'maskable')).toBe(true);
  });

  // #110: the app id is what an installed PWA is keyed by. An `id` is parsed
  // against the ORIGIN of start_url (W3C Manifest, "processing the id member"),
  // so "./" gave https://quangphung218.github.io/, shared with every Pages repo
  // of the account. With no id it is start_url, which resolves against the
  // manifest URL: the game's folder, under whatever sub-path it is served.
  it('keys the installed app by the folder of the manifest, under any sub-path', () => {
    const manifest = JSON.parse(fs.readFileSync('public/manifest.webmanifest', 'utf8')) as { id?: string; start_url: string };
    for (const folder of [PAGES, 'http://localhost:4173/coffee-shop-tycoon-3d/', 'https://example.com/a/b/']) {
      const start = new URL(manifest.start_url, `${folder}manifest.webmanifest`);
      const id = manifest.id === undefined ? start : new URL(manifest.id, start.origin);
      expect(id.href.replace(/[?#].*$/, ''), folder).toBe(folder);
    }
  });

  // #110: a launcher crops a maskable icon to its own shape; only the circle of
  // radius 40 % of the size is sure to show. The "any" icons keep the larger mark.
  it('keeps every pixel of the maskable icon art inside the 40 % safe circle', () => {
    const manifest = JSON.parse(fs.readFileSync('public/manifest.webmanifest', 'utf8')) as {
      background_color: string;
      icons: { src: string; sizes: string; purpose: string }[];
    };
    const maskable = manifest.icons.filter((i) => i.purpose.split(' ').includes('maskable'));
    expect(maskable.length).toBeGreaterThan(0);
    for (const icon of maskable) {
      const size = Number(icon.sizes.split('x')[0]);
      const { outside, reach } = artOutside(`public/${icon.src}`, manifest.background_color, 0.4 * size);
      expect(outside, `${icon.src}: art pixels outside r = ${0.4 * size}, furthest at ${reach.toFixed(1)}`).toBe(0);
      // Not shrunk to a speck either.
      expect(reach / size, icon.src).toBeGreaterThan(0.33);
    }
  });

  it('registers no service worker itself: main.ts does once the scene is up, and sw.js is written by the build (#193)', () => {
    expect(html).not.toMatch(/serviceWorker\.register|\.register\(/);
    expect(fs.existsSync('public/sw.js')).toBe(false);
  });
});
