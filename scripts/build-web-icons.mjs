// Renders the page icons from public/favicon.svg (the cup mascot): the
// apple-touch-icon (180 px) and the web app manifest icons (192, 512 px), each
// on the cream loading-screen colour with the mascot inside the maskable safe
// zone (the middle 80 %). Run `node scripts/build-web-icons.mjs` after editing
// favicon.svg; the PNGs are committed. Needs Playwright (Chrome or Chromium).
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from './lib/browser.mjs';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const PUBLIC = join(ROOT, 'public');
const CREAM = '#f6e7d2';
const ICONS = [
  ['apple-touch-icon.png', 180],
  ['icon-192.png', 192],
  ['icon-512.png', 512],
];

const svg = readFileSync(join(PUBLIC, 'favicon.svg'), 'utf8');
const browser = await launchBrowser({ requireGpu: false });
try {
  for (const [file, size] of ICONS) {
    const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
    const mark = Math.round(size * 0.72);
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
