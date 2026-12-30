/**
 * The 3D icon set: low-poly models from src/icon-studio rendered by
 * `npm run icons` into public/icons3d (atlas@1x.webp, atlas@2x.webp and
 * atlas.json with each cell's position). Every icon has two cells: 48 px for
 * the 32 and 48 px sizes, and a 24 px one drawn for small sizes (thicker
 * ink, no fine detail) for 16 and 24 px.
 *
 * The DOM shows a cell as the background of an empty box. Each atlas file
 * is fetched once and handed to ui.css as an object URL in `--ic-atlas`.
 * Until the @1x atlas has loaded (watchIconAtlas, `html.icons-ready`) ui.css
 * draws a plain placeholder wash; once the 3D scene is up, enableHdIcons
 * moves a 2x screen to the @2x image (`html.icons-hd`) without taking
 * bandwidth from three.js. The canvas (3D labels) copies the cell out of the
 * same @2x image with drawImage. Nothing waits for the atlas, and the box
 * has its final size before it arrives.
 */
// Named imports only: Vite tree-shakes the rest of the JSON (the per-icon table).
import { cell, columns, gap, height, rows, small, width } from '../../../public/icons3d/atlas.json';

/** Every icon, in atlas order. Each id needs a model in src/icon-studio/models. */
export const ICON_IDS = [
  // HUD & điều hướng
  'i-tasks', 'i-menu', 'i-inventory', 'i-people', 'i-marketing', 'i-upgrades', 'i-reviews', 'i-open', 'i-next-day', 'i-camera',
  'i-settings', 'i-pause', 'i-speed-1', 'i-speed-2', 'i-speed-4', 'i-close', 'i-home', 'i-back', 'i-forward',
  // Pha trong ngày
  'i-phase-prep', 'i-phase-open', 'i-flame', 'i-phase-close', 'i-clock',
  // Trạng thái & phản hồi
  'i-ok', 'i-check', 'i-warning', 'i-error', 'i-info', 'i-lock', 'i-sparkle', 'i-tip', 'i-busy', 'i-free', 'i-rest', 'i-auto',
  'i-trend-up', 'i-trend-down', 'i-equal', 'i-todo', 'i-dot', 'i-dot-empty', 'i-chevron-down', 'i-retry', 'i-reset',
  // Tiền & sao
  'i-coin', 'i-star', 'i-star-empty',
  // Báo cáo & đánh giá
  'i-chart', 'i-trophy', 'i-thumb-up', 'i-thumb-down',
  // Hệ thống & cài đặt
  'i-load', 'i-delete', 'i-save', 'i-music', 'i-sound', 'i-quality',
  // Độ khó, nhiệt độ
  'i-easy', 'i-cup-hot', 'i-cold',
  // Nhân viên
  'i-role-server', 'i-role-cleaner', 'i-chef', 'i-avatar',
  // Cảm xúc khách
  'i-face-happy', 'i-face-ok', 'i-face-worried', 'i-face-angry',
  // Món
  'i-espresso', 'i-americano', 'i-latte', 'i-cappuccino', 'i-mocha', 'i-bubble-tea', 'i-lemon-tea', 'i-orange-juice', 'i-croissant', 'i-cake',
  // Nguyên liệu
  'i-beans', 'i-milk', 'i-sugar', 'i-cacao', 'i-tea', 'i-pearls', 'i-lemon', 'i-orange', 'i-flour', 'i-butter', 'i-ice', 'i-cup',
  // Marketing
  'i-flyer', 'i-happy-hour', 'i-social', 'i-kol',
  // Nâng cấp
  'i-tables', 'i-machine', 'i-fast-machine', 'i-counter', 'i-outdoor', 'i-expand', 'i-plants', 'i-paintings', 'i-lights', 'i-window-bar',
  // Dụng cụ mới (tools mở theo cấp quán)
  'i-grinder', 'i-pastry-case', 'i-blender', 'i-ice-maker', 'i-dishwasher',
  // Món mới, cấp quán và nhiệm vụ
  'i-frappe', 'i-level', 'i-mission',
  // P31: cold brew, lò nướng và món đi kèm
  'i-cold-brew', 'i-cookie', 'i-cold-brew-tower', 'i-oven',
] as const;

export type IconId = (typeof ICON_IDS)[number];

/** Atlas cell of one staff look: `i-avatar-0` is AVATAR_LOOKS[0] (iconMap.ts). */
export type AvatarCellId = `i-avatar-${number}`;

/** Anything with a cell in the atlas. */
export type IconCellId = IconId | AvatarCellId;

const ID_SET: ReadonlySet<string> = new Set(ICON_IDS);

export function isIconId(id: string): id is IconId {
  return ID_SET.has(id);
}

/** Default avatar look (skin-1, hair-2), the one the plain i-avatar model wears. */
export const AVATAR_DEFAULT = { skin: '#ffdcbf', hair: '#6b3f24' } as const;

interface AtlasCell {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Atlas cells after the icons: one per AVATAR_LOOKS entry (iconMap.ts). */
export const AVATAR_CELLS = 8;

/** Cell number in atlas order: the icons, then the avatar looks. */
const CELL_INDEX: ReadonlyMap<string, number> = new Map<string, number>([
  ...ICON_IDS.map((id, i) => [id, i] as const),
  ...Array.from({ length: AVATAR_CELLS }, (_, n) => [`i-avatar-${n}`, ICON_IDS.length + n] as const),
]);

/** Image URLs, relative to the page so they hold under base './'. */
export const ICON_ATLAS_URLS = { 1: 'icons3d/atlas@1x.webp', 2: 'icons3d/atlas@2x.webp' } as const;

/**
 * Where `id` sits in the atlas (@1x px), or undefined when it has no cell:
 * the 48 px cell, or the 24 px one when `size` is 16 or 24. The atlas is two
 * row-by-row grids in ICON_IDS order, 48 px cells on top and 24 px cells
 * under them (packAtlas in src/icon-studio/atlas.ts), so only the grid
 * numbers are imported from atlas.json; the per-icon tables stay out of the
 * bundle and a test checks every cell against them.
 */
export function iconCell(id: IconCellId, size: IconSize = 48): AtlasCell | undefined {
  const i = CELL_INDEX.get(id);
  if (size <= small.cell) {
    if (i === undefined || i >= small.columns * small.rows) return undefined;
    const s = small.cell;
    return { x: gap + (i % small.columns) * (s + gap), y: small.top + Math.floor(i / small.columns) * (s + gap), w: s, h: s };
  }
  if (i === undefined || i >= columns * rows) return undefined;
  return { x: gap + (i % columns) * (cell + gap), y: gap + Math.floor(i / columns) * (cell + gap), w: cell, h: cell };
}

const pct = (n: number): string => `${+n.toFixed(4)}%`;

/**
 * background-size and -position of a cell as percentages of the box, so the
 * cell fills any box size (size classes, media queries) without new numbers.
 * icon() hands them to ui.css as --ic-size and --ic-pos.
 */
function cellBackground(c: AtlasCell, w: number = width, h: number = height): { size: string; position: string } {
  return {
    size: `${pct((w / c.w) * 100)} ${pct((h / c.h) * 100)}`,
    position: `${pct(w === c.w ? 0 : (c.x / (w - c.w)) * 100)} ${pct(h === c.h ? 0 : (c.y / (h - c.h)) * 100)}`,
  };
}

export type IconSize = 16 | 24 | 32 | 48;

const SIZE_CLASS: Record<IconSize, string> = { 16: 'ic-sm', 24: '', 32: 'ic-lg', 48: 'ic-xl' };

export interface IconOptions {
  /** px, one of --size-icon-sm/md/lg/xl. Default 24. */
  size?: IconSize;
  /** Extra classes, e.g. for layout. */
  class?: string;
}

/** Decorative icon: <span class="ic" data-icon="id" aria-hidden="true" focusable="false"> showing the atlas cell for its size. */
export function icon(id: IconCellId, opts: IconOptions = {}): HTMLElement {
  const size = opts.size ?? 24;
  const el = document.createElement('span');
  el.className = ['ic', SIZE_CLASS[size], opts.class].filter(Boolean).join(' ');
  el.dataset.icon = id;
  el.setAttribute('aria-hidden', 'true');
  el.setAttribute('focusable', 'false');
  const cell = iconCell(id, size);
  if (cell) {
    const bg = cellBackground(cell);
    el.style.setProperty('--ic-size', bg.size);
    el.style.setProperty('--ic-pos', bg.position);
  }
  return el;
}

type AtlasScale = keyof typeof ICON_ATLAS_URLS;

/** An atlas file in memory: the bytes, and an object URL ui.css can draw from. */
interface AtlasFile {
  blob: Blob;
  url: string;
}

/** One fetch per atlas; a failed load is forgotten so it can be retried. */
const atlasFiles = new Map<AtlasScale, Promise<AtlasFile>>();

/**
 * Fetches an atlas file once into an object URL. The DOM (`--ic-atlas`) and
 * the canvas both draw from it, so the file is never asked for twice, even
 * with the HTTP cache off. No Image() load in between: the CSS can use the
 * URL as soon as the bytes are in.
 */
function atlasFile(scale: AtlasScale, priority: RequestPriority): Promise<AtlasFile> {
  let pending = atlasFiles.get(scale);
  if (!pending) {
    const url = ICON_ATLAS_URLS[scale];
    pending = fetch(url, { priority })
      .then((res) => {
        if (!res.ok) throw new Error(`icon atlas: ${url} answered ${res.status}`);
        return res.blob();
      })
      .then((blob) => ({ blob, url: URL.createObjectURL(blob) }));
    pending.catch(() => atlasFiles.delete(scale));
    atlasFiles.set(scale, pending);
  }
  return pending;
}

let hdBitmap: Promise<ImageBitmap> | undefined;
/** Set while the @2x atlas has to wait (holdHdAtlas). */
let hdTurn: Promise<void> | undefined;

/**
 * Keeps the @2x atlas, nearly 300 kB, off the network until the returned
 * function is called. The 3D labels ask for it while the scene is being
 * built, when the game chunk, which the player waits for, is on its way.
 */
export function holdHdAtlas(): () => void {
  let release = (): void => undefined;
  hdTurn = new Promise((resolve) => (release = resolve));
  return () => {
    hdTurn = undefined;
    release();
  };
}

/** The @2x atlas decoded for canvas drawing; fetched once and shared with the DOM. A failed load can be retried. */
export function loadIconAtlas(): Promise<ImageBitmap> {
  if (!hdBitmap) {
    const file = hdTurn ? hdTurn.then(() => atlasFile(2, 'auto')) : atlasFile(2, 'auto');
    const pending = file.then((f) => createImageBitmap(f.blob));
    pending.catch(() => (hdBitmap = undefined));
    hdBitmap = pending;
  }
  return hdBitmap;
}

/** Kept alive so the browser keeps the decoded @2x image the CSS is about to draw. */
let hdImage: HTMLImageElement | undefined;

/**
 * Object URL of the @2x atlas once it is fetched and decoded, so switching to
 * it never shows an empty box. The canvas copy (createImageBitmap) is not the
 * one the CSS draws, so an <img> of the same URL is decoded too, off the main
 * thread (img.decode()); otherwise the first paint after the switch decodes
 * the whole atlas.
 */
function hdAtlasUrl(): Promise<string> {
  return loadIconAtlas()
    .then(() => atlasFile(2, 'auto'))
    .then(async (file) => {
      if (typeof Image !== 'undefined') {
        const img = (hdImage ??= new Image());
        img.src = file.url;
        // jsdom has no decode(); a failed decode still switches, as before.
        if (typeof img.decode === 'function') await img.decode().catch(() => {});
      }
      return file.url;
    });
}

/** performance mark set when the @1x atlas reaches ui.css; startup measurements read it. */
export const ICONS_MARK = 'cst:icons';

/** Custom property on <html> holding `url(…)` of the loaded atlas; ui.css draws `.ic` with it. */
export const ICON_ATLAS_VAR = '--ic-atlas';
/** Class on <html> once the @1x atlas has loaded: ui.css drops the placeholder tile and draws the cells. */
export const ICONS_READY_CLASS = 'icons-ready';
/** Class on <html> once a 2x screen draws from the @2x atlas, loaded after the 3D scene. */
export const ICONS_HD_CLASS = 'icons-hd';

/** Points ui.css at a loaded atlas, then adds `cls`: the image is set before the placeholder goes. */
function useAtlas(root: HTMLElement, url: string, cls: string): void {
  root.style.setProperty(ICON_ATLAS_VAR, `url("${url}")`);
  root.classList.add(cls);
}

/** Where the @1x atlas load stands, for the loading list. */
export type IconAtlasState = 'loading' | 'done' | 'error';

let atlasState: IconAtlasState | null = null;
const atlasListeners = new Set<(state: IconAtlasState) => void>();

function setAtlasState(state: IconAtlasState): void {
  atlasState = state;
  for (const fn of atlasListeners) fn(state);
}

/** Calls `fn` with each change of the @1x load, and at once if it has started. Returns an unsubscribe function. */
export function onIconAtlas(fn: (state: IconAtlasState) => void): () => void {
  atlasListeners.add(fn);
  if (atlasState) fn(atlasState);
  return () => atlasListeners.delete(fn);
}

/**
 * Loads the @1x atlas, the one every screen starts with, and marks `root`
 * with ICONS_READY_CLASS when it is in. On error the placeholders stay and
 * the load is tried once more when the browser comes back `online`.
 * onIconAtlas() follows each try.
 */
export function watchIconAtlas(root: HTMLElement = document.documentElement, win: Window = window): void {
  let retried = false;
  const load = (): void => {
    setAtlasState('loading');
    // Below the scripts and fonts the page is still loading.
    atlasFile(1, 'low').then(
      (file) => {
        // A 2x screen may already draw the @2x one.
        if (!root.classList.contains(ICONS_HD_CLASS)) useAtlas(root, file.url, ICONS_READY_CLASS);
        else root.classList.add(ICONS_READY_CLASS);
        performance.mark(ICONS_MARK);
        setAtlasState('done');
      },
      () => {
        setAtlasState('error');
        if (retried) return;
        retried = true;
        win.addEventListener('online', load, { once: true });
      },
    );
  };
  load();
}

/** "Thử lại" on the loading list: asks for the @1x atlas again now (a failed fetch is not cached). */
export function retryIconAtlas(): void {
  watchIconAtlas();
}

/**
 * Call once the 3D scene is on screen. On a 2x screen: loads the @2x atlas
 * (the same image the 3D labels draw from) and then marks `root` with
 * ICONS_HD_CLASS, so the switch never shows an empty box. A 1x screen keeps
 * the @1x atlas and asks for nothing. A failed load keeps the @1x icons.
 */
export function enableHdIcons(
  root: HTMLElement = document.documentElement,
  win: Pick<Window, 'devicePixelRatio'> = window,
  load: () => Promise<string> = hdAtlasUrl,
): Promise<void> {
  if (win.devicePixelRatio <= 1) return Promise.resolve();
  return load().then(
    (url) => {
      useAtlas(root, url, ICONS_HD_CLASS);
      upgradeTierAtlas(root);
    },
    () => {},
  );
}

/** Copies the cell of `id` from a loaded atlas image into a `size` px square at (x, y). False when there is no cell. */
export function drawIcon(ctx: CanvasRenderingContext2D, atlas: ImageBitmap, id: IconCellId, x: number, y: number, size: number): boolean {
  const c = iconCell(id);
  if (!c) return false;
  const k = atlas.width / width;
  ctx.drawImage(atlas, c.x * k, c.y * k, c.w * k, c.h * k, x, y, size, size);
  return true;
}

/*
 * Tier icons (P25): tiers 2 and 3 of each upgrade icon live in a second atlas
 * (public/icons3d/tiers*, ids like `i-machine-t2`) that only Nâng cấp asks
 * for. Its manifest is fetched, never imported, so neither the startup bundle
 * nor watchIconAtlas knows about it.
 */

/** Tiers atlas files, relative to the page like ICON_ATLAS_URLS. */
export const TIER_ATLAS_URLS = { json: 'icons3d/tiers.json', 1: 'icons3d/tiers@1x.webp', 2: 'icons3d/tiers@2x.webp' } as const;

/** Custom property on <html> holding `url(…)` of the loaded tiers atlas; ui.css draws `.ic[data-atlas='tiers']` with it. */
export const TIER_ATLAS_VAR = '--ic-tiers';

/** The part of tiers.json tierIcon() reads. */
interface TierManifest {
  width: number;
  height: number;
  icons: Record<string, AtlasCell>;
  small: { cell: number };
  smallIcons: Record<string, AtlasCell>;
}

let tierManifest: TierManifest | null = null;
let tierLoad: Promise<boolean> | undefined;
/** Scale of the tiers image TIER_ATLAS_VAR points at, once loaded. */
let tierScale: 1 | 2 | undefined;
/** The @2x tiers image load that replaces a loaded @1x one (upgradeTierAtlas). */
let tierHdLoad: Promise<void> | undefined;
/**
 * Icons drawn with their base look while the load runs; they switch when it
 * lands. Held weakly, so a panel closed meanwhile does not keep its nodes.
 */
const tierWaiting = new Set<{ el: WeakRef<HTMLElement>; id: string; size: IconSize }>();

/** Points a drawn icon at tier cell `id`. The box keeps its size, so nothing moves; no cell leaves the base look. */
function useTierCell(el: HTMLElement, m: TierManifest, id: string, size: IconSize): void {
  const c = size <= m.small.cell ? m.smallIcons[id] : m.icons[id];
  if (!c) return;
  const bg = cellBackground(c, m.width, m.height);
  el.dataset.icon = id;
  el.dataset.atlas = 'tiers';
  el.style.setProperty('--ic-size', bg.size);
  el.style.setProperty('--ic-pos', bg.position);
}

/**
 * icon() of upgrade icon `id` at look `tier` (upgradeTier): tier 2 and 3
 * draw `id-t2` / `id-t3` from the tiers atlas. Tier 0–1, or a tiers atlas
 * that is not loaded (or failed), give the base icon; one drawn while
 * loadTierAtlas() runs switches in place when it lands.
 */
export function tierIcon(id: IconId, tier: number, opts: IconOptions = {}): HTMLElement {
  const el = icon(id, opts);
  if (tier <= 1) return el;
  const tierId = `${id}-t${Math.min(tier, 3)}`;
  const size = opts.size ?? 24;
  if (tierManifest) useTierCell(el, tierManifest, tierId, size);
  else if (tierLoad) {
    for (const w of tierWaiting) if (!w.el.deref()) tierWaiting.delete(w);
    tierWaiting.add({ el: new WeakRef(el), id: tierId, size });
  }
  return el;
}

function okResponse(res: Response): Response {
  if (!res.ok) throw new Error(`tier atlas: ${res.url} answered ${res.status}`);
  return res;
}

/** Points TIER_ATLAS_VAR at a fetched tiers image, decoded first as hdAtlasUrl does, so no box shows empty. */
async function useTierImage(root: HTMLElement, blob: Blob): Promise<void> {
  const url = URL.createObjectURL(blob);
  if (typeof Image !== 'undefined') {
    const img = new Image();
    img.src = url;
    if (typeof img.decode === 'function') await img.decode().catch(() => {});
  }
  root.style.setProperty(TIER_ATLAS_VAR, `url("${url}")`);
}

/**
 * Once `root` has ICONS_HD_CLASS and the tiers atlas is loaded at @1x, swaps
 * in the @2x image, fetched once. The manifest cells are in % of the image,
 * so the drawn icons stay put. A failed fetch keeps @1x and is tried again on
 * the next call.
 */
function upgradeTierAtlas(root: HTMLElement): void {
  if (tierScale !== 1 || tierHdLoad || !root.classList.contains(ICONS_HD_CLASS)) return;
  tierHdLoad = fetch(TIER_ATLAS_URLS[2])
    .then(okResponse)
    .then((res) => res.blob())
    .then((blob) => useTierImage(root, blob))
    .then(() => {
      tierScale = 2;
    })
    .catch(() => {
      tierHdLoad = undefined;
    });
}

/**
 * Loads the tiers atlas on first call: tiers.json and the @1x image (@2x when
 * `root` already has ICONS_HD_CLASS), then sets TIER_ATLAS_VAR and switches
 * the icons tierIcon() drew meanwhile. A @1x load moves to @2x when HD comes
 * on (upgradeTierAtlas). Resolves true once loaded, false on failure; a
 * failed load keeps the base icons and is tried again on the next call.
 */
export function loadTierAtlas(root: HTMLElement = document.documentElement): Promise<boolean> {
  if (!tierLoad) {
    const scale = root.classList.contains(ICONS_HD_CLASS) ? 2 : 1;
    // Started inside then() so a fetch that throws at once fails the load like any other error.
    tierLoad = Promise.resolve()
      .then(() =>
        Promise.all([
          fetch(TIER_ATLAS_URLS.json).then(okResponse).then((res) => res.json() as Promise<TierManifest>),
          fetch(TIER_ATLAS_URLS[scale]).then(okResponse).then((res) => res.blob()),
        ]),
      )
      .then(async ([manifest, blob]) => {
        await useTierImage(root, blob);
        tierManifest = manifest;
        tierScale = scale;
        // HD may have come on while the @1x image loaded.
        upgradeTierAtlas(root);
        for (const w of tierWaiting) {
          const el = w.el.deref();
          if (el?.isConnected) useTierCell(el, manifest, w.id, w.size);
        }
        tierWaiting.clear();
        return true;
      })
      .catch(() => {
        tierWaiting.clear();
        tierLoad = undefined;
        return false;
      });
  }
  return tierLoad;
}
