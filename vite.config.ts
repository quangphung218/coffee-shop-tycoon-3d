import type { Plugin, Rollup } from 'vite';
import { defineConfig } from 'vitest/config';
import pkg from './package.json';
import { writeServiceWorker } from './scripts/lib/service-worker.mjs';
import { LOCALES, loadLocale } from './src/i18n/format';
import { GOATCOUNTER_ENDPOINT, GOATCOUNTER_SCRIPT } from './src/ui/analytics';
import { bootTexts } from './src/ui/core/tips';
import { longGames } from './tests/setup/longGames';
import { sharedTestFiles } from './tests/setup/projects';

type AssetList = [string, number][];

/** Node's env without pulling @types/node into the app's tsconfig. */
const hostEnv = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};

/**
 * The Service Worker (#193, src/sw/sw.js). 'off' is the kill switch: the build
 * ships a sw.js that removes the installed worker and its caches, and its pages
 * register none. Leave it 'off' in the repo until the fix is ready
 * (docs/deploy.md). CST_SW=off does the same for one build.
 */
const SERVICE_WORKER: 'on' | 'off' = 'on';
const swOn = (hostEnv.CST_SW ?? SERVICE_WORKER) !== 'off';

/** Placeholders in the boot script of index.html. */
const ASSETS_SLOT = '/*CST_ASSETS*/ { boot: [], scene: [], en: [], fonts: [] }';
/** The English catalogue, loaded with import() (loadLocale in src/i18n/format.ts). */
const EN_MODULE = '/src/i18n/en.ts';
const BOOT_SLOT = '/*CST_BOOT*/ {}';

/**
 * [file, bytes] for what the Main Menu needs (the entry chunk, its static
 * imports and their CSS), for the lazy 3D scene (every chunk reached from
 * the entry's dynamic imports, minus those) and for the English catalogue
 * (#191), which only the boot script of an English player preloads.
 * src/ui/core/loadProgress.ts turns them into progress.
 */
export function loadingAssets(bundle: Rollup.OutputBundle): { boot: AssetList; scene: AssetList; en: AssetList; fonts: string[] } {
  const chunks = Object.values(bundle).filter((o): o is Rollup.OutputChunk => o.type === 'chunk');
  const byName = new Map(chunks.map((c) => [c.fileName, c]));
  const bytes = (text: string): number => new TextEncoder().encode(text).length;
  const size = (file: string): number => {
    const o = bundle[file];
    if (!o) return 0;
    if (o.type === 'chunk') return bytes(o.code);
    return typeof o.source === 'string' ? bytes(o.source) : o.source.byteLength;
  };
  const collect = (start: readonly string[], skip: ReadonlySet<string>): string[] => {
    const seen = new Set<string>();
    const walk = (file: string): void => {
      if (seen.has(file) || skip.has(file)) return;
      seen.add(file);
      const c = byName.get(file);
      if (!c) return;
      for (const css of c.viteMetadata?.importedCss ?? []) seen.add(css);
      for (const dep of c.imports) walk(dep);
    };
    for (const f of start) walk(f);
    return [...seen];
  };
  const entry = chunks.find((c) => c.isEntry);
  if (!entry) return { boot: [], scene: [], en: [], fonts: [] };
  const boot = collect([entry.fileName], new Set());
  const isEn = (file: string): boolean => byName.get(file)?.facadeModuleId?.endsWith(EN_MODULE) ?? false;
  const scene = collect(entry.dynamicImports.filter((f) => !isEn(f)), new Set(boot));
  const en = collect(entry.dynamicImports.filter(isEn), new Set(boot));
  const sized = (files: readonly string[]): AssetList => files.map((f) => [f, size(f)]);
  return { boot: sized(boot), scene: sized(scene), en: sized(en), fonts: Object.keys(bundle).filter((f) => /\/nunito-[^/]*\.woff2$/.test(f)) };
}

/** 'sha256-…' of an inline script's text, as CSP hashes it (UTF-8 bytes). */
async function scriptHash(text: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return `'sha256-${btoa(String.fromCharCode(...digest))}'`;
}

/**
 * The page's Content-Security-Policy (#93): only the game's own files, the
 * inline scripts of this exact HTML (by hash), and GoatCounter after opt-in
 * (count.vN.js from gc.zgo.at, counts to the site's endpoint by sendBeacon or
 * a 1×1 image). GitHub Pages can't send headers, so it goes in a <meta>.
 * - style-src 'unsafe-inline': the inline <style> of the loading screen and
 *   the style="" bars (setAttribute) of the report, tasks and week goal.
 * - img-src data: blob:: the icon atlas is a blob: URL in CSS and three.js
 *   textures may come from data: URLs.
 * - worker-src 'self': the Service Worker, ./sw.js (#193).
 * - No 'unsafe-eval', no plugins, no <base> change.
 * frame-ancestors only works as a header, so it is not listed.
 */
export async function contentSecurityPolicy(html: string): Promise<string> {
  const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1] ?? '');
  const hashes = await Promise.all(inline.map(scriptHash));
  const counter = new URL(GOATCOUNTER_ENDPOINT).origin;
  const script = new URL(GOATCOUNTER_SCRIPT).origin;
  return [
    "default-src 'self'",
    `script-src 'self' ${[...new Set(hashes)].join(' ')} ${script}`.replace(/ +/g, ' '),
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${counter}`,
    "font-src 'self'",
    `connect-src 'self' ${counter}`,
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
}

/** Puts the CSP <meta> right after the charset, before any script or stylesheet it governs. */
export async function withCsp(html: string): Promise<string> {
  const meta = `<meta http-equiv="Content-Security-Policy" content="${await contentSecurityPolicy(html)}" />`;
  return html.replace(/<meta charset="[^"]*" \/>\n?/, (charset) => `${charset}    ${meta}\n`);
}

/**
 * Fills the boot script's lists and moves the stylesheet from <head> to just
 * after #boot: the inline-styled loading screen then paints as soon as the
 * HTML arrives instead of waiting for the CSS, and the menu below still waits
 * for it (scripts run only once stylesheets have loaded). Then adds the CSP;
 * generateBundle runs on `vite build` only, so the dev server (whose HMR
 * client needs a websocket) has none.
 */
function loadingScreen(): Plugin {
  return {
    name: 'cst-loading-screen',
    // After vite:build-html, so generateBundle sees the emitted index.html.
    enforce: 'post',
    async transformIndexHtml(html) {
      await Promise.all(LOCALES.map(loadLocale));
      return html.replace(BOOT_SLOT, JSON.stringify(bootTexts()));
    },
    async generateBundle(_options, bundle) {
      const page = bundle['index.html'];
      if (!page || page.type !== 'asset' || typeof page.source !== 'string') return;
      const links: string[] = [];
      let html = page.source.replace(/\n?[ \t]*<link rel="stylesheet"[^>]*>/g, (tag) => {
        links.push(tag.trim());
        return '';
      });
      html = html.replace(ASSETS_SLOT, JSON.stringify(loadingAssets(bundle)));
      html = html.replace('<canvas id="scene">', `${links.map((l) => `${l}\n    `).join('')}<canvas id="scene">`);
      // Last, so the boot script's hash is the one of its final text.
      page.source = await withCsp(html);
    },
  };
}

/** Writes sw.js once every other file is on disk: index.html is final and public/ is copied. `vite build` only. */
function serviceWorker(): Plugin {
  return {
    name: 'cst-service-worker',
    apply: 'build',
    enforce: 'post',
    writeBundle(options) {
      if (options.dir) writeServiceWorker(options.dir, swOn);
    },
  };
}

/** Test files that load their modules once per worker; the rest load them once per file (tests/setup/projects.ts). */
const SHARED_TESTS = hostEnv.VITEST ? sharedTestFiles() : [];

export default defineConfig({
  // Relative base so the build works under any GitHub Pages sub-path.
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __SERVICE_WORKER__: JSON.stringify(swOn),
  },
  plugins: [loadingScreen(), serviceWorker(), ...(hostEnv.VITEST ? [longGames()] : [])],
  build: {
    outDir: 'dist',
    target: 'es2022',
    // three.js alone is ~555 kB minified (~137 kB gzip, r187) and sits in its
    // own chunk on purpose (manualChunks below), so Vite's 500 kB warning fired
    // on every build and could hide a real one. 580 kB leaves room for a
    // three.js patch release; any other chunk passing it still warns (the
    // largest one after three is ~265 kB).
    chunkSizeWarningLimit: 580,
    rollupOptions: {
      output: {
        // The menu needs neither: main.ts imports src/render lazily. three.js
        // changes rarely, so its own chunk stays cached across deploys.
        manualChunks(id) {
          return id.includes('/node_modules/three/') ? 'three' : undefined;
        },
      },
    },
  },
  test: {
    environment: 'node',
    projects: [
      { extends: true, test: { name: 'shared', isolate: false, include: SHARED_TESTS, setupFiles: ['tests/setup/page.ts'] } },
      { extends: true, test: { name: 'isolated', include: ['tests/**/*.test.ts'], exclude: SHARED_TESTS } },
    ],
    // English is a lazy chunk (#191): load it once so tests can setLocale('en') at once.
    setupFiles: ['tests/setup/locales.ts'],
    // Sim tests are CPU-bound: one that takes 1 s alone took 10 s at load 50 and
    // broke Vitest's default 5 s. A test with its own timeout keeps it.
    testTimeout: 60_000,
    // Default (cores - 1) workers peak at ~1.5 GB on the 16 GB dev Mac while
    // several agents test at once; 4 workers peak ~0.9 GB for ~15% more time.
    // VITEST_MAX_WORKERS (set by the agent host) still wins.
    maxWorkers: Number(hostEnv.VITEST_MAX_WORKERS) || 4,
  },
});
