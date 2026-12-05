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
