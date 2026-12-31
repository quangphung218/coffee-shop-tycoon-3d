#!/usr/bin/env node
// Draws the still pictures behind the Main Menu (#263) from the real 3D scene:
// public/street-day.webp (10:00) and public/street-evening.webp (19:00) for a
// screen held upright, and the same with -wide for one on its side.
//
//   npm run media:street            (builds first)
//
// Run it again after a change to the look of the shop or the street: it shoots
// the street view behind the menu of a save (src/render/scene/opening.ts), so
// the live scene takes the picture's place without a jump. Each file is the
// best WebP quality that fits its limit; the script fails when none does.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launchBrowser } from './lib/browser.mjs';
import { PORT, ROOT, newContext, openMenu, progress, sleep, startPreview, urlFor } from './lib/capture.mjs';
import { loadSim, playToScene, saveText } from './lib/saves.mjs';

/** Drawn larger by this, then scaled down. */
const SUPERSAMPLE = 2;
/**
 * Size of a file (px), its most bytes, and where it has the door (#street-door in index.html) and how large a metre is
 * (px). index.html places the files by these numbers.
 */
const UPRIGHT = { width: 900, height: 1200, maxBytes: 20 * 1024, door: { x: 450, y: 588, perMetre: 98 } };
const WIDE = { width: 2060, height: 840, maxBytes: 40 * 1024, door: { x: 1300, y: 340, perMetre: 100 } };
const PICTURES = [
  { file: 'street-day.webp', minute: 11 * 60, shape: UPRIGHT },
  { file: 'street-evening.webp', minute: 18 * 60 + 30, shape: UPRIGHT },
  { file: 'street-day-wide.webp', minute: 11 * 60, shape: WIDE },
  { file: 'street-evening-wide.webp', minute: 18 * 60 + 30, shape: WIDE },
];

/**
 * Runs in the page before the game: no frame of the scene draws a person or the traffic. The game runs while the
 * picture is taken, so a guest or a passer-by can come in after the save was made. A car would stand in another place
 * in each picture, before the door and the box of #265, and show twice while the day comes over the evening.
 */
function hideMovers() {
  const hook = new EventTarget();
  hook.addEventListener('observe', (e) => {
    const renderer = e.detail;
    if (!renderer?.isWebGLRenderer || renderer.domElement?.id !== 'scene') return;
    queueMicrotask(() => {
      const render = renderer.render;
      renderer.render = function (scene, camera) {
        const hidden = [];
        scene.traverse((o) => {
          // Of the instanced meshes, only the traffic casts a shadow and is never culled (render/street/index.ts).
          const traffic = o.isInstancedMesh && o.castShadow && !o.frustumCulled;
          if (o.visible && (traffic || o.children.some((c) => c.isSkinnedMesh))) hidden.push(o);
        });
        for (const o of hidden) o.visible = false;
        try {
          return render.call(this, scene, camera);
        } finally {
          for (const o of hidden) o.visible = true;
        }
      };
    });
  });
  window.__THREE_DEVTOOLS__ = hook;
}

/** The PNG as a WebP of `shape`: the highest quality that fits its limit. */
async function encode(browser, png, { width, height, maxBytes }) {
  const page = await browser.newPage();
  try {
    return await page.evaluate(
      async ({ src, width, height, max }) => {
        const img = new Image();
        img.src = src;
        await img.decode();
        const c = document.createElement('canvas');
        c.width = width;
        c.height = height;
        const g = c.getContext('2d');
        g.imageSmoothingQuality = 'high';
        g.drawImage(img, 0, 0, width, height);
        for (let q = 0.9; q >= 0.2; q -= 0.02) {
          const data = c.toDataURL('image/webp', q).split(',')[1];
          const bytes = atob(data).length;
          if (bytes <= max) return { data, bytes, quality: q };
        }
        return null;
      },
      { src: `data:image/png;base64,${png.toString('base64')}`, width, height, max: maxBytes },
    );
  } finally {
    await page.close();
  }
}

const mods = await loadSim(ROOT);
const server = await startPreview(ROOT, PORT);
const browser = await launchBrowser({ log: progress, requireGpu: true });
try {
  for (const { file, minute, shape } of PICTURES) {
    const { width, height, door } = shape;
    const state = playToScene(mods, { weather: 'sunny', minute });
    // The sign stays empty: the name goes on it in HTML (slice 4 of #263).
    state.shopName = '\u200b';
    // Nobody in the picture and nothing on the road: they move in the live scene.
    state.customers = [];
    const save = saveText(mods.save, state);
    const context = await newContext(browser, { viewport: { width, height }, deviceScaleFactor: SUPERSAMPLE, reducedMotion: 'reduce', settings: { quality: 'medium' } });
    await context.addInitScript(({ key, text }) => localStorage.setItem(key, text), save);
    await context.addInitScript(hideMovers);
    const page = await context.newPage();
    await openMenu(page, urlFor(PORT));
    await page.addStyleTag({
      content: `#ui, .street-art > :not(#street-door), .bulbs { display: none !important; } #scene { transition: none !important; }
        #street-door { position: fixed !important; left: ${door.x}px !important; top: ${door.y}px !important; width: ${door.perMetre}px !important; }
        .street-art { transform: none !important; translate: none !important; }`,
    });
    await page.locator('#scene.is-ready').waitFor();
    await sleep(1500);
    const png = await page.screenshot();
    await context.close();
    if (process.env.STREET_PNG) writeFileSync(join(process.env.STREET_PNG, file.replace('webp', 'png')), png);
    const out = await encode(browser, png, shape);
    if (!out) throw new Error(`${file}: over ${shape.maxBytes} bytes at the lowest quality`);
    writeFileSync(join(ROOT, 'public', file), Buffer.from(out.data, 'base64'));
    progress(`ok public/${file} ${(out.bytes / 1024).toFixed(1)} kB, quality ${out.quality.toFixed(2)}`);
  }
} finally {
  await browser.close();
  server.kill();
}
