// Renders the page icons from public/favicon.svg (the cup mascot): the
// apple-touch-icon (180 px) and the web app manifest icons (192, 512 px), each
// on the cream loading-screen colour. The mark fills 72 % of the square,
// except in the maskable icon: a launcher may crop that one to a circle, and
// only the circle of radius 40 % is sure to show (#110), so its mark is 60 %
// (the saucer tips then reach about 37 %). Run `node scripts/build-web-icons.mjs`
// after editing favicon.svg; the PNGs are committed. Needs Playwright (Chrome or Chromium).
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from './lib/browser.mjs';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const PUBLIC = join(ROOT, 'public');
const CREAM = '#f6e7d2';
/** File, size in px, share of the size the mark fills. */
const ICONS = [
  ['apple-touch-icon.png', 180, 0.72],
  ['icon-192.png', 192, 0.72],
  ['icon-512.png', 512, 0.72],
  ['icon-512-maskable.png', 512, 0.6],
];

const svg = readFileSync(join(PUBLIC, 'favicon.svg'), 'utf8');
const browser = await launchBrowser({ requireGpu: false });
try {
  for (const [file, size, share] of ICONS) {
    const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
    const mark = Math.round(size * share);
    await page.setContent(
      `<body style="margin:0;width:${size}px;height:${size}px;display:grid;place-items:center;background:${CREAM}">` +
        `<div style="width:${mark}px;height:${mark}px">${svg.replace('<svg ', '<svg width="100%" height="100%" ')}</div></body>`,
    );
    writeFileSync(join(PUBLIC, file), await page.screenshot({ type: 'png', omitBackground: false }));
    await page.close();
    console.log(`public/${file} ${size}×${size}`);
  }
} finally {
  await browser.close();
}
