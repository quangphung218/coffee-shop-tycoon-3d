#!/usr/bin/env node
// Draws the two still pictures behind the Main Menu (#263) from the real 3D
// scene: public/street-day.webp (10:00) and public/street-evening.webp (19:00).
//
//   npm run media:street            (builds first)
//
// Run it again after a change to the look of the shop or the street. The game
// itself has no street camera yet, so the script draws the running game's
// scene with a camera of its own (CAMERA, the "Street" column of #263). The
// front walls are up because the game's camera is first turned to the back of
// the shop. Each file is the best WebP quality that fits MAX_BYTES; the
// script fails when none does.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launchBrowser } from './lib/browser.mjs';
import { PORT, ROOT, progress, sleep, startPreview, urlFor } from './lib/capture.mjs';
import { loadSim, playToScene, saveText } from './lib/saves.mjs';
import { session } from './lib/shots.mjs';

/** Size of the files, px. The door is in the middle, which index.html counts on. */
export const SIZE = { width: 900, height: 1200 };
/** Most bytes of one file (#263). */
export const MAX_BYTES = 20 * 1024;
/** Drawn larger by this, then scaled down. */
const SUPERSAMPLE = 2;
/** Street view of #263, with the door in the middle: radians, metres, picture px for each metre. */
const CAMERA = { yaw: 0.3, pitch: 0.13, target: { x: 0, y: 2.12, z: 6 }, distance: 40, pxPerMetre: 98, targetY: 0.24 };
/**
 * The scene is drawn once for each entry, over the last, keeping only what is
 * on the inner side of its planes ([axis, sign, value]: sign * axis <= value).
 * So the houses and the traffic between the camera and the shop, the people on
 * the pavement, and the lamps and machines that would show over the front wall
 * (the house has no roof yet) stay out. World units: src/render/street/layout.ts.
 */
const PASSES = [
  // The grass, up to the horizon just over the wall.
  [['y', 1, -0.05], ['z', -1, 14]],
  // What grows behind the house (lawn.ts).
  [['y', 1, 0.4], ['z', 1, -5.8], ['z', -1, 14]],
  // Pavements and road, without what stands on them.
  [['z', -1, -9.4], ['z', 1, 12.5], ['y', 1, 0.125]],
  [['z', -1, -12.5], ['z', 1, 19.6], ['y', 1, 0.03]],
  [['z', -1, -19.6], ['z', 1, 22.6], ['y', 1, 0.125]],
  // Shop front, to the pavement.
  [['z', -1, -5.5], ['z', 1, 9.4]],
  // Inside, low enough to show through the door only.
  [['z', 1, 5.5], ['z', -1, 6], ['y', 1, 0.85], ['x', 1, 4.3]],
];
/** The road, from and to z (ROAD in src/render/street/layout.ts). */
const ROAD = [12.4, 19.6];
const PICTURES = [
  { file: 'street-day.webp', minute: 10 * 60, sky: ['#a9d6e8', '#ffd9b0'] },
  { file: 'street-evening.webp', minute: 19 * 60, sky: ['#3a3f78', '#f29a7a'] },
];
/** Seconds Q is held: half a turn at the camera's 1.08 rad/s (camera.ts). */
const HALF_TURN_S = Math.PI / 1.08;

/** Runs in the page before the game: from __street on, draws with the street camera. */
function streetView() {
  /** The sky as a texture: three's own class, taken from the sign, as the page does not export it. */
  const backdrop = (scene, sky) => {
    let Texture = null;
    scene.traverse((o) => {
      if (o.material?.map?.isCanvasTexture) Texture = o.material.map.constructor;
    });
    if (!Texture) throw new Error('no canvas texture in the scene');
    const c = document.createElement('canvas');
    c.width = 4;
    c.height = 512;
    const g = c.getContext('2d');
    const fill = g.createLinearGradient(0, 0, 0, 512 * 0.3);
    fill.addColorStop(0, sky[0]);
    fill.addColorStop(1, sky[1]);
    g.fillStyle = fill;
    g.fillRect(0, 0, 4, 512);
    const t = new Texture(c);
    t.colorSpace = 'srgb';
    return t;
  };
  const hook = new EventTarget();
  hook.addEventListener('observe', (e) => {
    const renderer = e.detail;
    if (!renderer?.isWebGLRenderer || renderer.domElement?.id !== 'scene') return;
    queueMicrotask(() => {
      const render = renderer.render;
      let own = null;
      renderer.render = function (scene, camera) {
        const v = window.__street;
        if (!v) return render.call(this, scene, camera);
        if (!own) {
          own = camera.clone();
          const cp = Math.cos(v.pitch);
          const w = v.width / v.pxPerMetre;
          const h = v.height / v.pxPerMetre;
          own.left = -w / 2;
          own.right = w / 2;
          own.top = h * v.targetY;
          own.bottom = -h * (1 - v.targetY);
          own.zoom = 1;
          own.near = -60;
          own.far = 200;
          own.position.set(v.target.x + Math.sin(v.yaw) * cp * v.distance, v.target.y + Math.sin(v.pitch) * v.distance, v.target.z + Math.cos(v.yaw) * cp * v.distance);
          own.lookAt(v.target.x, v.target.y, v.target.z);
          own.updateProjectionMatrix();
          own.updateMatrixWorld();
        }
        // Name tags and bubbles face the game's camera, not this one.
        const hidden = [];
        scene.traverse((o) => {
          if (!o.visible) return;
          const at = o.isInstancedMesh ? Array.from({ length: o.count }, (_, i) => o.instanceMatrix.array[i * 16 + 14]) : [];
          // A guest who came in since the save was made, a passer-by: #263 draws the people of the live scene.
          if (o.children.some((c) => c.isSkinnedMesh)) hidden.push(o);
          // Traffic: its shadow would lie on an empty road.
          if (o.isSprite || (at.length > 0 && o.castShadow && at.every((z) => z > v.road[0] && z < v.road[1]))) hidden.push(o);
        });
        for (const o of hidden) o.visible = false;
        const planes = (list) => list.map(([axis, sign, value]) => ({ normal: { x: 0, y: 0, z: 0, [axis]: -sign }, constant: value }));
        const kept = { clear: this.autoClear, background: scene.background, clip: this.clippingPlanes };
        scene.background = v.backdrop ??= backdrop(scene, v.sky);
        for (const pass of v.passes) {
          this.clippingPlanes = planes(pass);
          render.call(this, scene, own);
          scene.background = null;
          this.autoClear = false;
        }
        this.autoClear = kept.clear;
        this.clippingPlanes = kept.clip;
        scene.background = kept.background;
        for (const o of hidden) o.visible = true;
      };
    });
  });
  window.__THREE_DEVTOOLS__ = hook;
}

/** The PNG as a WebP of SIZE: the highest quality that fits MAX_BYTES. */
async function encode(browser, png) {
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
      { src: `data:image/png;base64,${png.toString('base64')}`, ...SIZE, max: MAX_BYTES },
    );
  } finally {
    await page.close();
  }
}

const mods = await loadSim(ROOT);
const server = await startPreview(ROOT, PORT);
const browser = await launchBrowser({ log: progress, requireGpu: true });
try {
  for (const { file, minute, sky } of PICTURES) {
    const state = playToScene(mods, { weather: 'sunny', minute });
    // The sign stays empty: the name goes on it in HTML (slice 4 of #263).
    state.shopName = '\u200b';
    // Nobody in the picture: #263 draws the people of the live scene.
    state.customers = [];
    const save = saveText(mods.save, state);
    const png = await session(browser, urlFor(PORT), save, { viewport: SIZE, dpr: SUPERSAMPLE, quality: 'high', hooks: [streetView] }, async (page) => {
      await page.addStyleTag({ content: '#ui, #street { display: none !important; } #scene { transition: none !important; }' });
      await page.keyboard.down('q');
      await sleep(HALF_TURN_S * 1000);
      await page.keyboard.up('q');
      await page.evaluate((v) => (window.__street = v), { ...CAMERA, ...SIZE, sky, passes: PASSES, road: ROAD });
      await sleep(1500);
      return page.screenshot();
    });
    if (process.env.STREET_PNG) writeFileSync(join(process.env.STREET_PNG, file.replace('webp', 'png')), png);
    const out = await encode(browser, png);
    if (!out) throw new Error(`${file}: over ${MAX_BYTES} bytes at the lowest quality`);
    writeFileSync(join(ROOT, 'public', file), Buffer.from(out.data, 'base64'));
    progress(`ok public/${file} ${(out.bytes / 1024).toFixed(1)} kB, quality ${out.quality.toFixed(2)}`);
  }
} finally {
  await browser.close();
  server.kill();
}
