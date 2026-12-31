import './ui/styles/fonts.css';
import './ui/styles/tokens.css';
import './ui/styles/ui.css';
import './ui/styles/scrollbar.css';
import type { World } from './render/scene';
import { browserLanguages, detectLanguage, loadSettings, storedLanguage, type Settings } from './save/settings';
import { leaveMark, takeMark } from './save/returnMark';
import { defaultStorage, type StorageLike } from './save/storage';
import { clearTransfer, keepTransfer, readTransfer } from './save/transferLink';
import { loadLocale, localeReady } from './i18n/format';
import { createAppUpdate, workerContainer } from './ui/core/appUpdate';
import { fresh } from './ui/core/fresh';
import { t } from './ui/core/i18n';
import { showOnBulbs } from './ui/core/bulbs';
import { codeAssets, downloadedFraction, initialComponents, loadFonts, readAssets, watchDownloads, type LoadComponentId } from './ui/core/loadProgress';
import { enableHdIcons, holdHdAtlas, onIconAtlas, retryIconAtlas, watchIconAtlas } from './ui/core/icons';
import { SceneGate } from './ui/core/sceneGate';
import type { Opening } from './ui/core/opening';
import { OPENING } from './ui/core/openingSwitch';
import { showOnSign } from './ui/core/shopName';
import { gameFrame, guardFrame, once, openInLanguage, prepareAudioWhenIdle, restartWorldLoad, retryModule, runEvents, spinMenuCamera, watchAudioUnlock, watchAudioVisibility, watchContextLoss, whenIdle } from './ui/core/startup';
import { createMenuShell, type ShellOptions } from './ui/screens/menuShell';
import { APP_VERSION } from './version';

/** Game minutes per real second at 1x: a 07:00–21:00 day in about 7 minutes. */
const GAME_MINUTES_PER_SECOND = 2;
/** Longest frame fed to the sim, so a background tab does not fast-forward the day. */
const MAX_FRAME_S = 0.1;
/** False in a build with the kill switch (SERVICE_WORKER in vite.config.ts). */
declare const __SERVICE_WORKER__: boolean;

/** Fade-out of the #boot loading screen in index.html, ms. */
const BOOT_FADE_MS = 300;
/** The canvas has faded in over the street picture by then (#scene in index.html), ms. */
const STREET_GONE_MS = 1000;
/** Still loading the 3D scene after this long: say the network is slow, ms. */
const SCENE_SLOW_MS = 8000;
/** The 3D sign follows a name being typed at most this often (#263): each change draws a texture, ms. */
const SIGN_MS = 100;

type WorldModule = typeof import('./render/scene');
type ShopModule = typeof import('./shopScene');
type GameModule = typeof import('./game');

/** Resolves after the browser has painted the current DOM. */
function afterPaint(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
}

function hideBoot(): void {
  const boot = document.getElementById('boot');
  if (!boot) return;
  boot.classList.add('is-done');
  setTimeout(() => boot.remove(), BOOT_FADE_MS);
}

/** Takes the picture and its sign away; the marker of the door stays for the street view of the 3D scene. The bulbs come over the canvas until clearBulbs(). */
function clearStreet(): void {
  const street = document.getElementById('street');
  if (!street) return;
  street.style.background = 'none';
  for (const id of ['street-pic', 'street-name', 'street-dawn', 'door-box']) document.getElementById(id)?.remove();
  street.classList.add('is-gone');
}

/**
 * The bulbs lit so far, while those of the page lie on those of the scene (the same query as `.bulbs` in index.html);
 * undefined once they are gone, or where they hang apart. The canvas covers the page's for a moment: without this all
 * 18 would light up in the scene and some go out again.
 */
function bulbsOnWall(): number | undefined {
  const bulbs = document.getElementById('bulbs');
  if (!bulbs || typeof matchMedia !== 'function' || !matchMedia('(orientation: landscape) and (min-width: 1000px) and (min-height: 501px)').matches) return undefined;
  return document.documentElement.classList.contains('bulb-room') ? undefined : bulbs.querySelectorAll('.is-lit').length;
}

const clearBulbs = (): void => document.getElementById('bulbs')?.remove();

/** True when the site answers, i.e. the network is back. */
async function online(signal?: AbortSignal): Promise<boolean> {
  try {
    return (await fetch(location.href, { method: 'HEAD', cache: 'no-store', signal })).ok;
  } catch {
    return false;
  }
}

const reload = (): void => location.reload();

/**
 * Reads the settings, loads the catalogue of the player's language and starts.
 * Vietnamese is in this chunk, so it starts at once. English is its own chunk
 * (#191), which index.html preloads; if it does not arrive, the menu opens in
 * Vietnamese and says so (createMenuShell).
 */
function openMenu(canvas: HTMLCanvasElement, ui: HTMLElement): void {
  const storage = defaultStorage();
  const settings = loadSettings(storage);
  // First run (no language saved yet): the browser's language, as index.html's boot screen chose (#134).
  // createMenuShell applies it before the menu is built, like the text size.
  if (storedLanguage(storage) === null) settings.language = detectLanguage(browserLanguages());
  openInLanguage(localeReady(settings.language), () => loadLocale(settings.language), () => start(canvas, ui, storage, settings));
}

function start(canvas: HTMLCanvasElement, ui: HTMLElement, storage: StorageLike, settings: Settings): void {
  // The shop to draw (sim, save) and three.js with the 3D world load as
  // separate chunks, asked for once the menu has painted so their parse never
  // lands in the menu's first frame. The rest of the game (HUD, panels,
  // report, audio) comes behind them (loadGame).
  const painted = afterPaint();
  const shopModule = painted.then(() => import('./shopScene'));
  const worldModule = painted.then(() => import('./render/scene'));
  // Menu icons use the small @1x atlas, asked for right after the scene
  // chunk at low priority: it must be in before the 3D scene starts drawing,
  // which leaves the main thread too busy to hand it to the CSS quickly. The
  // boxes show placeholder tiles until then. The @2x one waits for the scene.
  // The shop opens only once every item on the loading list is done.
  const scene = new SceneGate({ status: 'loading', progress: 0, slow: false, components: initialComponents() });
  // The menu's own files are in: the bulbs go on from the boot script's share.
  const assets = readAssets();
  const code = codeAssets(assets);
  const menuShare = downloadedFraction(code, new Set(assets.boot.map(([file]) => file))) ?? 0;
  scene.setComponent('code', { progress: menuShare });
  scene.watch(showOnBulbs);
  // The game came in after the picture had gone.
  scene.watch(() => {
    if (scene.ready && !document.getElementById('street-pic')) clearBulbs();
  });
  onIconAtlas((state) => scene.setComponent('icons', { status: state }));
  void painted.then(() => watchIconAtlas());
  const releaseHdAtlas = holdHdAtlas();
  const fetchFonts = (): void => {
    scene.setComponent('fonts', { status: 'loading' });
    loadFonts().then(
      () => scene.setComponent('fonts', { status: 'done' }),
      (err: unknown) => {
        console.error('Fonts failed to load', err);
        scene.setComponent('fonts', { status: 'error' });
      },
    );
  };
  void painted.then(fetchFonts);
  let world: World | null = null;
  // Set once the shop chunk is in.
  let sim: ShopModule | null = null;
  let audio: ReturnType<GameModule['createAudio']> | null = null;
  let game: ReturnType<GameModule['mountGame']> | null = null;
  /** The picture the boot script (index.html) chose; the live scene takes over at the same time of day. */
  const evening = document.getElementById('street')?.classList.contains('is-evening') ?? false;
  // #265: this load is the reload of an update, and the game was saved for it.
  const mark = takeMark();
  let menuScene: ReturnType<ShopModule['createMenuScene']> | null = null;
  /** The shop between two days, while a newer build waits (#265). */
  let nightScene: ReturnType<ShopModule['createNightScene']> | null = null;
  /** A newer build waits: its box stands at the door of the street view. */
  let boxAtDoor = false;

  /** The name for the sign of the shop behind the menu, and when it last went on it. */
  let signName = '';
  let signAt = 0;

  const createMenuState = (m: ShopModule): ReturnType<ShopModule['createMenuScene']> => (OPENING ? m.createStreetScene(evening && !mark?.next, storage) : m.createMenuScene(evening));
  /** Where the page has the door on the street: the marker lies on the picture, so the live scene takes over at the same place. */
  const streetFrame = (): { x: number; y: number; perMetre: number } => {
    const r = document.getElementById('street-door')!.getBoundingClientRect();
    return { x: r.left, y: r.top, perMetre: r.width };
  };
  /** Comes with the shop chunk (useShop); null for good with the switch off. */
  let opening: Opening | null = null;
  const createWayIn = (m: ShopModule): Opening =>
    m.createOpening({
      html: document.documentElement,
      show: (pose) => world?.setOpening(pose && { ...pose, box: boxAtDoor, lit: bulbsOnWall(), frame: streetFrame() }),
      still: () => world?.reducedMotion() ?? false,
      // Not CSS: ui.css cuts its animations to 1 ms with less motion.
      fade: (ms) => void canvas.animate([{ opacity: 0 }, { opacity: 1 }], ms),
      ring: () => {
        if (!audio?.running()) return false;
        audio.play('doorbell');
        return true;
      },
      settled: () => document.getElementById('bulbs') === null,
      // The HUD could not take the focus while it was hidden.
      arrived: () => game?.focusShop(),
    });

  // The canvas fills the screen; #ui stays inside the safe area (index.html).
  const inUi = <P extends { x: number; y: number }>(p: P | null | undefined): P | null => (p ? { ...p, x: p.x - ui.offsetLeft, y: p.y - ui.offsetTop } : null);

  /** Height of the card of the night, or of the menu with its delivery line (#265); the street above it goes back to its place with null. */
  let nightCard: number | null = null;
  const setNightCard = (px: number | null): void => {
    nightCard = px;
    const street = document.getElementById('street');
    // The still picture of the menu has no box to make room for.
    street?.classList.toggle('has-box', px !== null && world !== null);
    if (px === null || !world) street?.style.removeProperty('--night-card');
    else street?.style.setProperty('--night-card', `${px}px`);
  };
  /** The menu shows instead of the shop after an update (#265): the picture stands at day, as the scene behind the menu, with no box. */
  const endDawn = (): void => {
    const street = document.getElementById('street');
    if (!street?.classList.contains('is-dawn')) return;
    street.classList.remove('is-dawn', 'is-evening');
    street.classList.add('is-day');
    setNightCard(null);
  };
  const options: ShellOptions = {
    root: ui,
    storage,
    settings,
    onSettingsChange: (s) => {
      world?.setQuality(s.quality);
      world?.setCameraKeys(s.cameraKeys);
      world?.setCameraRotateSpeed(s.cameraRotateSpeed);
      world?.setReducedMotion(s.reducedMotion === 'reduce');
      audio?.setVolumes(s.musicVolume, s.sfxVolume);
    },
    onResetCamera: () => world?.resetCamera(),
    locateHint: (target) => inUi(world?.screenPoint(target)),
    locateGuest: (target) => inUi(world?.screenPoint(target)),
    previewStyle: (slot, id) => world?.setStylePreview(slot, id),
    onWeekShown: (cups) => audio?.play('week', cups),
    onGameStart: (state, loaded) => {
      // "Mới" marks belong to the game that opened them.
      fresh.clear();
      if (!opening?.enter(loaded)) world?.resetCamera();
      // The day report covers the shop: nothing to see on the way in.
      else if (state.phase === 'report') opening.finish();
      setNightCard(null);
    },
    onMenu: () => {
      if (!opening) return;
      if (sim) menuScene = createMenuState(sim);
      opening.street();
    },
    onNight: () => {
      if (!opening || !sim || !game?.state) return;
      nightScene = sim.createNightScene(game.state);
      opening.night();
    },
    onNightCard: setNightCard,
    onMorning: () => {
      opening?.enter(true);
      setNightCard(null);
    },
    onShopName: (name) => {
      signName = name;
      showOnSign(name);
    },
    scene,
    // #176: a `#save=` link, read by Tải game; off the address once Tải game holds it.
    transfer: readTransfer(location),
    onTransferTaken: () => clearTransfer(location, history),
    reload,
    applyUpdate: () => appUpdate.apply(),
    updateNotes: () => appUpdate.notes(),
    updateKept: () => appUpdate.kept(),
    updateReachable: () => appUpdate.reachable(),
    onLeaveForUpdate: (slot, morning) => leaveMark({ slot, from: APP_VERSION, ...(morning ? { next: true, ...morning, name: game?.state?.shopName, card: nightCard ?? undefined } : { paused: true }) }),
    returnTo: mark?.slot,
    returnMorning: mark?.next ? { panel: mark.panel } : null,
    returnPaused: mark?.paused,
    onNewerSave: () => appUpdate.takeLatest(),
    // Ván mới, Tải game or a save link does not wait for the 3D scene.
    onGameWanted: () => void loadGame().then(useGame).catch(() => undefined),
    keepTransfer: (payload) => keepTransfer(location, history, payload),
  };
  const shell = createMenuShell(options);
  // #193: the Service Worker. Started once the scene is up, so a first visit loads as fast as without it.
  if (shell.screens.current === 'menu') endDawn();
  shell.screens.onChange((name) => name === 'menu' && endDawn());
  const appUpdate = createAppUpdate({
    container: import.meta.env.PROD && __SERVICE_WORKER__ ? workerContainer() : undefined,
    doc: document,
    entry: import.meta.url,
    // Both, or the worker could give up an older build that plays for one that does not.
    ran: () => world !== null && game !== null,
    reload,
    online,
    onReady: () => {
      boxAtDoor = true;
      shell.updateReady();
    },
  });
  hideBoot();
  performance.mark('cst:menu');

  // Any gesture while the audio is not running (first tap, or after iOS suspended it) unlocks it.
  watchAudioUnlock(window, () => audio);
  // A hidden page is silent, on the menu and in game; it comes back when shown, paused or not.
  watchAudioVisibility(document, () => audio);

  /** Plugs the shop chunk in, once: the shop behind the menu and the way in. */
  const useShop = once((m: ShopModule): ShopModule => {
    sim = m;
    menuScene = createMenuState(m);
    if (OPENING) {
      opening = createWayIn(m);
      opening.street();
      m.watchSkip(window, opening);
    }
    return m;
  });
  /** Plugs the game chunk into the menu, once; returns the game part. */
  const useGame = once((m: GameModule): ReturnType<GameModule['mountGame']> => {
    m.registerPrepPanels();
    m.registerReviewsPanel();
    const s = shell.settings;
    audio = m.createAudio({ music: s.musicVolume, sfx: s.sfxVolume });
    audio.setHidden(document.hidden);
    audio.setMusic(true);
    game = m.mountGame(shell, options);
    shell.attachGame(game);
    return game;
  });
  let gameModule: Promise<GameModule> | null = null;
  /** The game chunk, asked for once; again after a failure. */
  const loadGame = (load: () => Promise<GameModule> = () => import('./game')): Promise<GameModule> =>
    (gameModule ??= load().catch((err: unknown) => {
      gameModule = null;
      throw err;
    }));
  // Errors show on the loading list through loadWorld.
  shopModule.then(useShop).catch(() => undefined);

  // #205: with the WebGL context gone the frames below draw nothing, so the day waits under a notice.
  watchContextLoss(canvas, {
    lost: () => {
      opening?.finish();
      shell.sceneLost();
    },
    restored: () => shell.sceneRestored(),
  });

  let last = performance.now();
  const frame = guardFrame((now) => {
    const dt = Math.min(MAX_FRAME_S, Math.max(0, (now - last) / 1000));
    last = now;
    const s = sim;
    if (!s) return;
    const state = game?.state;
    s.openingFrame({
      opening,
      covered: shell.screens.current !== null,
      wait: state ? () => world?.update(state, state.tickAccumulator) : undefined,
      play: () => {
        if (!game || !state) return;
        // The step too: if it throws mid-day, the events it already queued still go out once. A skip (#132): gameFrame.
        gameFrame({
          state,
          game,
          step: () => s.step(state, dt * GAME_MINUTES_PER_SECOND * state.speed),
          drawWorld: () => (opening?.nightly && nightScene ? world?.update(nightScene, 0) : world?.update(state, state.tickAccumulator)),
          handlers: [(events, skipping) => audio?.handleEvents(events, s.shopNow(state, skipping)), (events) => fresh.handleEvents(events)],
        });
      },
      menu: () => {
        if (!menuScene) return;
        if (menuScene.shopName !== signName && now - signAt >= SIGN_MS) {
          menuScene.shopName = signName;
          signAt = now;
        }
        if (!opening) {
          s.step(menuScene, dt * GAME_MINUTES_PER_SECOND);
          if (menuScene.phase === 'report') menuScene = s.createMenuScene(evening);
          spinMenuCamera(world, dt);
        }
        const scene = menuScene;
        // The shop behind the menu makes no sound: null is the music of the menu.
        runEvents(scene.events, [() => world?.update(scene, scene.tickAccumulator), () => audio?.handleEvents([], null)]);
      },
    });
  }, requestAnimationFrame);
  requestAnimationFrame(frame);

  /** Builds the 3D scene, shows it over the picture and marks `cst:world`; `at` hears each step before it runs. */
  const buildWorld = async (createWorld: WorldModule['createWorld'], at: (step: LoadComponentId) => void): Promise<World> => {
    at('world');
    scene.setComponent('world', { status: 'loading' });
    const s = shell.settings;
    const w = createWorld(canvas, {
      quality: s.quality,
      cameraKeys: s.cameraKeys,
      cameraRotateSpeed: s.cameraRotateSpeed,
      reducedMotion: s.reducedMotion === 'reduce',
    });
    // From the street at once: prepare() warms up what the menu shows.
    if (opening) w.setOpening({ k: 0, door: 0, grow: 1, lit: bulbsOnWall(), frame: streetFrame() });
    scene.setComponent('world', { status: 'done' });
    at('shaders');
    // Clicks in the scene go through the same dispatch as the UI.
    w.onCommand((cmd) => game?.dispatch(cmd));
    try {
      // useShop() has set menuScene.
      await w.prepare(menuScene!, (id, fraction) => {
        at(id);
        // The last item is done in loadWorld, once the scene shows: a tap that waited enters then.
        scene.setComponent(id, { status: fraction >= 1 && id !== 'labels' ? 'done' : 'loading', progress: fraction });
      });
    } catch (err) {
      w.dispose();
      throw err;
    }
    world = w;
    // Told before the scene was there ("Thử lại").
    if (nightCard !== null) setNightCard(nightCard);
    canvas.classList.add('is-ready');
    // Covered from here on, and not to show again when the WebGL context is lost.
    setTimeout(() => {
      if (scene.ready) clearBulbs();
      clearStreet();
    }, STREET_GONE_MS);
    performance.mark('cst:world');
    return w;
  };

  // Build the scene only after the menu is on screen, then fade it in, then
  // plug the game in. Its files download while the scene is being built, when
  // the network is free: on a first visit the scene waits for none of them.
  // The play buttons wait on `scene`, which follows the real downloads and
  // steps and is ready only once both are in.
  const loadWorld = (modules: Promise<[ShopModule, WorldModule]>, slowMs = SCENE_SLOW_MS, importGame?: () => Promise<GameModule>): void => {
    restartWorldLoad(scene);
    scene.setComponent('code', { progress: menuShare });
    const stopWatch = watchDownloads(code, (f) => scene.setComponent('code', { progress: f }));
    const slowTimer = setTimeout(() => scene.set({ slow: true }), slowMs);
    /** The item running when something throws. */
    let step: LoadComponentId = 'code';
    void Promise.all([modules, afterPaint()])
      .then(async ([[m, { createWorld }]]) => {
        useShop(m);
        const gameIn = loadGame(importGame);
        // Read below, once the scene shows.
        const arrived = gameIn.catch(() => undefined);
        // On a repeat visit the Service Worker holds the files: in a moment, and the shop opens as soon as it shows.
        if (workerContainer()?.controller) await arrived;
        // Built already when only the game chunk had failed ("Thử lại").
        const w = world ?? (await buildWorld(createWorld, (at) => (step = at)));
        step = 'code';
        useGame(await gameIn);
        scene.setComponent('code', { status: 'done' });
        prepareAudioWhenIdle(document, () => audio);
        releaseHdAtlas();
        void enableHdIcons();
        // Before the worker: it takes the file from the HTTP cache then.
        whenIdle(() => w.loadModels());
        whenIdle(() => void appUpdate.start());
        // prepare() has finished every step, including any it did not report. Last: a tap that waited enters the shop here.
        scene.setComponent('world', { status: 'done' });
        scene.setComponent('shaders', { status: 'done' });
        scene.set({ slow: false });
        scene.setComponent('labels', { status: 'done' });
      })
      .catch((err: unknown) => {
        console.error('3D scene failed to load', err);
        // A build whose scene does not start must still be able to say that a newer one is ready.
        if (workerContainer()?.controller) void appUpdate.start();
        scene.setComponent(step, { status: 'error' });
        scene.set({
          slow: false,
          message: step === 'code' ? undefined : t('screens.load.webglError'),
        });
      })
      .finally(() => {
        stopWatch();
        clearTimeout(slowTimer);
      });
  };
  // #193: from the cache, a plain reload would open the same build again.
  const recover = (): void => {
    // The game did not open yet: the mark holds for this one more load (#265).
    if (mark && !game?.state) leaveMark(mark);
    shell.keepDraft();
    void appUpdate.recover();
  };
  scene.onRetry = (id) => {
    if (id === 'fonts') fetchFonts();
    else if (id === 'icons') retryIconAtlas();
    else
      loadWorld(
        Promise.all([retryModule(() => import('./shopScene'), online, recover), retryModule(() => import('./render/scene'), online, recover)]),
        undefined,
        () => retryModule(() => import('./game'), online, recover),
      );
  };
  // From the start of the visit: the boot script counts the same 8 s until the menu is up.
  loadWorld(Promise.all([shopModule, worldModule]), Math.max(0, SCENE_SLOW_MS - performance.now()));
}

const ui = document.getElementById('ui');
const canvas = document.getElementById('scene');
if (canvas instanceof HTMLCanvasElement && ui) {
  // Dev-only actors preview: npm run dev, then open /?preview=actors.
  if (import.meta.env.DEV && new URLSearchParams(location.search).get('preview') === 'actors') {
    hideBoot();
    canvas.classList.add('is-ready');
    void import('./render/actors/preview').then((m) => m.startActorsPreview(canvas, ui));
  } else {
    openMenu(canvas, ui);
  }
}
