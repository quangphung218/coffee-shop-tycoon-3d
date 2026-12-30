import { TEXT_SCALES, loadSettings, type Language, type Settings } from '../../save/settings';
import { migrateLayout } from '../../save/lines';
import { leaveDraft, takeDraft } from '../../save/returnMark';
import { listSlotSummaries, type LineSlot, type SaveSlot } from '../../save/slots';
import { defaultStorage, type StorageLike } from '../../save/storage';
import { readTransfer } from '../../save/transferLink';
import type { GameState, StyleSlot } from '../../sim/types';
import { analytics as sharedAnalytics, type Analytics } from '../analytics';
import { setAnalyticsConsent } from '../analyticsEvents';
import { localeReady } from '../../i18n/format';
import type { Delivery, Refusal } from '../core/deliveryLine';
import { currentLocale, setLocale, t } from '../core/i18n';
import { nunitoInShop } from '../core/loadProgress';
import { SceneGate } from '../core/sceneGate';
import type { LocateGuest } from '../hud/guestTags';
import type { LocateHint } from '../hud/serveHints';
import { ScreenManager } from '../core/screens';
import { trackScrollActivity } from '../core/scrollActivity';
import { createMainMenu } from './mainMenu';
import { createSceneLost } from './sceneLost';
import { createSettings } from './settings';

export type ShellScreen = 'menu' | 'newGame' | 'load' | 'settings' | 'pause' | 'weekEnd' | 'delivery' | 'bankrupt' | 'sceneLost';

/** The next day starts after the save of a day that is over is opened (#265); `panel`: with this one open. */
export interface Morning {
  panel?: string;
}

export interface ShellOptions {
  /** The #ui overlay element. */
  root: HTMLElement;
  storage?: StorageLike;
  /** Starting settings; read from storage when omitted. */
  settings?: Settings;
  /** Applies changed settings outside the UI (audio, renderer, camera keys). */
  onSettingsChange?(settings: Settings): void;
  onResetCamera?(): void;
  /** The week summary opened, with this many cups. */
  onWeekShown?(cups: number): void;
  /** A game was started (`loaded` false) or opened from a save. */
  onGameStart?(state: GameState, loaded: boolean): void;
  /** Back on the main menu, no game running. */
  onMenu?(): void;
  /** The name for the sign on the street, as it is typed on the menu or Ván mới, or that of the save to go on with (#263). */
  onShopName?(name: string): void;
  /** Seed for new games. */
  seed?(): number;
  /** "Chơi lại" on the week-end screen, called with the finished game before the new one starts. */
  onReplay?(finished: GameState): void;
  /** Screen point over a serving hint's target (day-1 labels); without it the label waits mid-screen. */
  locateHint?: LocateHint;
  /** Screen point over a named guest's head, or at the door (#246); without it no name tag or line shows. */
  locateGuest?: LocateGuest;
  /** Draws a style on the 3D shop without buying it (World.setStylePreview); null goes back to the chosen one. */
  previewStyle?(slot: StyleSlot, id: string | null): void;
  /** Loading state of the 3D scene; the buttons that enter the shop wait for it. Always ready when omitted. */
  scene?: SceneGate;
  /** Anonymous counts (E-23); the shared instance in ui/analytics.ts when omitted. */
  analytics?: Analytics;
  /** The `#save=` payload the page was opened with (#176, transferLink.ts): Tải game offers it once the game part is in. */
  transfer?: string | null;
  /** Tải game holds the `transfer` save now: the address can drop it. */
  onTransferTaken?(): void;
  /** Moves to the newer build updateReady() told about and reloads the page (#193, appUpdate.ts); called once the running game is saved. */
  applyUpdate?(): void;
  /** What the newer build says about itself, unchecked (#265, playerNotes.ts reads it). */
  updateNotes?(): Promise<unknown>;
  /** Whether the newer build opens with no network; undefined when it does not say. */
  updateKept?(): Promise<boolean | undefined>;
  /** Whether a reload would open the newer build now; always when omitted. */
  updateReachable?(): Promise<boolean>;
  /** That game was saved in `slot`: the page of the newer build should open it (#265, returnMark.ts), on the next day with `morning`, in Tạm dừng without. Called before applyUpdate(). */
  onLeaveForUpdate?(slot: LineSlot, morning: Morning | null): void;
  /** The save that mark names: opens once the scene is ready, with no menu. The menu shows when it does not load or the scene fails. */
  returnTo?: SaveSlot | null;
  /** Set when that save is of a day that is over: the next one starts at once. */
  returnMorning?: Morning | null;
  /** Set when the player took the delivery in Tạm dừng, or in Cài đặt over it: that save opens there. */
  returnPaused?: boolean;
  /** The day is over and a newer build waits (#265): the street in the evening, with its box, until the next onGameStart or onMorning. */
  onNight?(): void;
  /** Height of what stands over that street, px: the card of the night, or the Main Menu with "Có hàng mới về" over it. */
  onNightCard?(px: number): void;
  /** "Để mai": from that street into the shop. */
  onMorning?(): void;
  /** Tải game refused a save of a newer build (#193): that build should be the one the next reload opens. */
  onNewerSave?(): void;
  /** The player asked for a screen of the game part before it was attached: load it now, ahead of its turn. */
  onGameWanted?(): void;
  /** Puts a `#save=` payload Tải game took back on the address, so it is offered again after the reload (#193). */
  keepTransfer?(payload: string): void;
  /** Loads the page again ("Tải lại trang" while the 3D scene is gone); location.reload when omitted. */
  reload?(): void;
}

/** What the game part (game.ts) hands to the menu shell when it is attached. */
export interface GameMount {
  /** "Tiếp tục" on the Main Menu; with `morning` (#265) the day after the saved one starts at once, with `paused` Tạm dừng is open. */
  continueGame(slot: SaveSlot, morning?: Morning | null, paused?: boolean): void;
  /** "Mở cửa" on the Main Menu (#263): a new game on Normal. */
  openShop(shopName: string): void;
  /** Ván mới goes on with the name typed on the Main Menu. */
  nameNewGame(shopName: string): void;
  /** The name on Ván mới now, to take back to the Main Menu. */
  newGameName(): string;
  /** Focus on the HUD's main button, if nothing lies over the shop: once the camera is in (#263). */
  focusShop(): void;
  /** Opens Tải game on the save of a `#save=` link (#176); nothing is written before the player picks a slot. */
  openTransfer(payload: string): void;
  /** A `#save=` link came in during a running game and waits for the Main Menu (#198): says so on the shop. */
  transferWaiting(): void;
  /** The payload Tải game still offers: no slot picked yet, not cancelled. */
  linkPending(): string | null;
  /** A newer build is ready (#193), or a still newer one: offered when a day is over, never during one (#265). `take` saves the game and moves to it. */
  updateReady(take: (morning: Morning | null) => Promise<Refusal | null>): void;
  /** Settings is opening: pauses a running game and returns where Back goes. */
  beforeSettings(): ShellScreen;
  /** The WebGL context is gone (#205): opens Tạm dừng over a day in play, as a hidden tab does; any other screen stays. */
  beforeSceneLost(): void;
  /** A game is running that saveForReload() would autosave. */
  savesOnReload(): boolean;
  /** The slot saveForReload() writes the running game to; null when there is none to save. */
  savedSlot(): LineSlot | null;
  /** Autosaves the running game before the page reloads; null when it is kept (or there is none), else why not. */
  saveForReload(): string | null;
  /** A changed setting, before it is applied outside the UI. */
  onSettingsChange(settings: Settings): void;
  /** The player chose in Settings whether to send anonymous counts (E-23); applies and saves it. */
  setConsent(consent: 'yes' | 'no'): void;
  /** "Khách kiên nhẫn hơn" of the running game (#137), or null when no game is running. */
  assist(): boolean | null;
  /** Turns the patience assist of the running game on or off (a `set_assist` command). */
  setAssist(on: boolean): void;
  /**
   * The language changed in Settings (#134): rebuild every part of the game's
   * UI in the new locale, keeping the running game and what its screens hold.
   */
  relocalize(): void;
  /** Keys the menu shell did not handle (every key except an Esc a screen took). */
  onKeyDown(e: KeyboardEvent): void;
  onKeyUp(e: KeyboardEvent): void;
  /** Removes the game's listeners; the menu shell clears the root afterwards. */
  teardown(): void;
}

/**
 * Main Menu and Settings without the game code (sim, HUD, report, panels,
 * save.ts), so the menu can show before the game chunk arrives.
 */
export interface MenuShell {
  readonly root: HTMLElement;
  readonly storage: StorageLike;
  readonly scene: SceneGate;
  readonly screens: ScreenManager<ShellScreen>;
  readonly settings: Settings;
  /** True once attachGame was called. */
  readonly attached: boolean;
  openSettings(): void;
  /** Saves a setting changed outside Settings, such as the speed picked on the HUD. */
  changeSettings(patch: Partial<Settings>): void;
  /**
   * Plugs in the game part. "Ván mới" or "Tải game" pressed before this
   * opens its screen now, unless the player has left the menu since.
   */
  attachGame(game: GameMount): void;
  /** The browser took the WebGL context away (#205): the notice covers the open screen, or Tạm dừng of a day in play. */
  sceneLost(): void;
  /** The context is back: the notice gives way to the screen it covered, as the player left it. */
  sceneRestored(): void;
  /** A newer build is ready (#193): the Main Menu, Tạm dừng and Cài đặt show it from now on, the shop only between two days (#265). Never reloads by itself. */
  updateReady(): void;
  /** The page is about to load again: keeps the shop name typed so far for the next one. */
  keepDraft(): void;
  dispose(): void;
}

/** Screens the shop opens from: they fade out over it (#263). */
const DOOR_SCREENS: ReadonlySet<ShellScreen | null> = new Set(['menu', 'newGame', 'load', 'delivery']);
/** Length of that fade, ms (screen-leave in ui.css). */
export const LEAVE_MS = 200;

export function createMenuShell(options: ShellOptions): MenuShell {
  const storage = options.storage ?? defaultStorage();
  // Before the menu reads a slot: the older builds' shared autosave and rescue copies move to line slots (#120).
  migrateLayout(storage);
  let settings: Settings = options.settings ?? loadSettings(storage);
  let settingsReturn: ShellScreen = 'menu';
  let game: GameMount | null = null;
  // "Ván mới" / "Tải game" pressed before the game part is attached.
  let pending: 'newGame' | 'load' | null = null;
  // #176: the save link the page was opened with, or the last one pasted into this tab since (#198); offered once.
  let transfer = options.transfer ?? null;
  // #198: `transfer` came in after the start, and the player was not told yet that it waits.
  let untold = false;
  /**
   * Opens Tải game on the link's save once the game part is in and the
   * player is on the Main Menu, or on Tải game already. From any other screen
   * or a running game it waits for the Main Menu, as a button pressed while
   * loading does not pull the player off a screen.
   */
  function offerTransfer(): void {
    if (transfer === null || (screens.current !== 'menu' && screens.current !== 'load')) return;
    if (!game) return options.onGameWanted?.();
    const link = transfer;
    transfer = null;
    untold = false;
    game.openTransfer(link);
    options.onTransferTaken?.();
  }
  /** Tells a player in the shop, once per link, that it waits; under an open screen the notice waits too, as that covers it. */
  function tellTransfer(): void {
    if (!game || !untold || screens.current !== null || returnTo !== null) return;
    untold = false;
    game.transferWaiting();
  }
  // #193: a newer build is ready.
  let update = false;
  const delivery: Delivery = { ready: () => update, take: () => takeDelivery(null) };
  function updateReady(): void {
    update = true;
    menu.showUpdate();
    settingsScreen?.showUpdate();
    game?.updateReady(takeDelivery);
  }
  /** Counts the changes of screen: "Nhận hàng" holds only on the screen it was pressed on. */
  let moves = 0;
  /** The page is about to reload: no tap or key counts any more. */
  let leaving = false;
  /**
   * "Nhận hàng" (#265), the only way to a reload for a newer build. Asks first
   * whether that build would open; the save, the mark and the reload then go
   * in one step, so nothing of the game happens between them. Without a save
   * that is kept nothing reloads.
   */
  async function takeDelivery(morning: Morning | null): Promise<Refusal | null> {
    const at = moves;
    const reachable = (await options.updateReachable?.()) ?? true;
    if (moves !== at) return { kind: 'left', text: '' };
    if (!reachable) return { kind: 'late', text: t('screens.update.late') };
    const error = game?.saveForReload() ?? null;
    if (error !== null) return { kind: 'save', text: error };
    const link = game?.linkPending() ?? null;
    if (link !== null) options.keepTransfer?.(link);
    const slot = game?.savedSlot() ?? null;
    if (slot !== null) options.onLeaveForUpdate?.(slot, morning);
    keepDraft();
    // The new worker may take seconds to come (TAKE_OVER_MS): what the player did meanwhile would be cut off.
    leaving = true;
    root.inert = true;
    // Under an inert UI a tap would reach the scene, which takes orders.
    root.ownerDocument.getElementById('scene')?.toggleAttribute('inert', true);
    options.applyUpdate?.();
    return null;
  }
  /** The name typed on the menu or Ván mới; the page that comes next reads it once. */
  function keepDraft(): void {
    const at = screens.covered === 'settings' ? settingsReturn : screens.covered;
    const name = at === 'newGame' ? (game?.newGameName() ?? null) : at === 'menu' ? menu.draftName() : null;
    if (name !== null && name !== defaultName) leaveDraft(name);
  }
  const root = options.root;
  const scene = options.scene ?? new SceneGate();
  // #265: the save to go back to after a reload for an update, until it opens or the menu takes over.
  const returnSave = listSlotSummaries(storage).find((s) => s.slot === options.returnTo && !s.empty && !s.error);
  let returnTo = returnSave?.slot ?? null;
  // A link that comes along was offered before the reload: it waits for the Main Menu again.
  if (returnTo !== null) untold = transfer !== null;
  /** Opens it once the game part is in and the scene is ready; a scene that fails or is slow shows the menu, which says so. */
  function goBack(): void {
    if (returnTo === null) return;
    const slot = returnTo;
    const { status, slow } = scene.state;
    if (status === 'error' || (status === 'loading' && slow)) {
      returnTo = null;
      screens.show('menu');
      options.onMenu?.();
    } else if (game && status === 'ready') {
      returnTo = null;
      // Apart from the scene's loading, as a tap that waited (sceneGate.ts).
      queueMicrotask(() => game?.continueGame(slot, options.returnMorning, options.returnPaused));
    }
  }

  const screens = new ScreenManager<ShellScreen>(root);

  // "Giảm chuyển động = Luôn giảm" forces the reduced-motion CSS (ui.css,
  // tokens.css) on even when the OS does not ask for it; "Theo máy" leaves it
  // to the prefers-reduced-motion media query.
  function applyReducedMotion(s: Settings): void {
    root.ownerDocument.documentElement.classList.toggle('reduce-motion', s.reducedMotion === 'reduce');
  }
  applyReducedMotion(settings);
  // "Cỡ chữ" (#137): set here, before the menu is first shown below, so it never paints at another size.
  // data-text-size lets the few layouts that change shape at a larger size (the
  // Phong cách quán slot tabs) say so in CSS; small (the default) sets nothing.
  function applyTextSize(s: Settings): void {
    const html = root.ownerDocument.documentElement;
    if (s.textSize === 'small') {
      html.style.removeProperty('--font-scale');
      html.removeAttribute('data-text-size');
    } else {
      html.style.setProperty('--font-scale', String(TEXT_SCALES[s.textSize]));
      html.setAttribute('data-text-size', s.textSize);
    }
  }
  applyTextSize(settings);
  // "Ngôn ngữ / Language" (#134): the locale and <html lang>, before the
  // first screen is built below, as the text size. Vietnamese while the
  // catalogue of `lang` did not load (#191); `settings` keeps the player's choice.
  function applyLanguage(lang: Language): void {
    setLocale(localeReady(lang) ? lang : 'vi');
    root.ownerDocument.documentElement.lang = currentLocale();
  }
  applyLanguage(settings.language);

  function openGameScreen(name: 'newGame' | 'load'): void {
    if (!game) {
      pending = name;
      options.onGameWanted?.();
      return;
    }
    const typed = name === 'newGame' ? menu.draftName() : null;
    if (typed !== null) game.nameNewGame(typed);
    screens.show(name);
  }

  function openSettings(): void {
    pending = null;
    settingsReturn = game ? game.beforeSettings() : 'menu';
    screens.show('settings');
  }

  /** The Main Menu on the page; built again on a language change. */
  let menu!: ReturnType<typeof createMainMenu>;
  /** Left by the page before this one, when it reloaded with a name half typed. */
  const draft = takeDraft();
  let defaultName = '';
  const buildMenu = (): ReturnType<typeof createMainMenu> => {
    // The name typed so far; the default one follows the new language.
    const typed: string | null = menu ? menu.draftName() : draft;
    const name = typed === null || typed === defaultName ? null : typed;
    defaultName = t('screens.newGame.defaultName');
    menu = createMainMenu(storage, {
      // The scene gate holds a tap on "Tiếp tục" until the game part is in.
      onContinue: (slot) => game?.continueGame(slot),
      onOpen: (name) => game?.openShop(name),
      onName: (name) => options.onShopName?.(name),
      onNewGame: () => openGameScreen('newGame'),
      onLoad: () => openGameScreen('load'),
      onSettings: () => openSettings(),
      delivery,
      onHeight: (px) => options.onNightCard?.(px),
    }, scene, { languageFailed: currentLocale() !== settings.language, name });
    menu.showUpdate();
    return menu;
  };
  screens.add('menu', buildMenu());
  const buildSettings = (): ReturnType<typeof createSettings> =>
    createSettings(storage, settings, {
      onChange: (next) => {
        const picked = next.language !== settings.language;
        settings = next;
        game?.onSettingsChange(next);
        applyReducedMotion(next);
        applyTextSize(next);
        options.onSettingsChange?.(next);
        // The menu's languageFailed line follows the choice even when the page keeps its language.
        if (picked && screens.current !== 'menu') screens.replace('menu', buildMenu());
        syncLanguage();
      },
      onBack: () => {
        screens.show(settingsReturn);
        offerTransfer();
      },
      // The patience assist belongs to the running game: no row while there is none.
      assist: {
        get: () => game?.assist() ?? null,
        set: (on) => game?.setAssist(on),
      },
      // Before the game part is in, the choice applies to this session and is saved with the next save.
      consent: {
        get: () => (options.analytics ?? sharedAnalytics).consent(),
        set: (c) => (game ? game.setConsent(c) : setAnalyticsConsent(c, options.analytics ?? sharedAnalytics)),
      },
      delivery,
    });
  /** Null until Cài đặt opens: building it takes a phone several ms, which the menu does not wait for. */
  let settingsScreen: ReturnType<typeof createSettings> | null = null;
  const settingsNow = (): ReturnType<typeof createSettings> => {
    screens.build('settings');
    return settingsScreen!;
  };
  screens.addLater('settings', () => (settingsScreen = buildSettings()));

  const buildSceneLost = (): ReturnType<typeof createSceneLost> =>
    createSceneLost({
      saves: () => game?.savesOnReload() ?? false,
      onReload: (force = false) => {
        const error = force ? null : (game?.saveForReload() ?? null);
        if (error === null) {
          keepDraft();
          (options.reload ?? (() => window.location.reload()))();
        }
        return error;
      },
    });
  screens.addLater('sceneLost', buildSceneLost);

  function sceneLost(): void {
    // Lost again before it came back: the notice must not cover itself.
    if (screens.current === 'sceneLost') return;
    game?.beforeSceneLost();
    screens.cover('sceneLost');
  }
  function sceneRestored(): void {
    if (screens.current !== 'sceneLost') return;
    screens.uncover();
    syncLanguage();
    // A link pasted under the notice (#198): offered now on Tải game too, not only on the menu.
    offerTransfer();
  }

  /**
   * A new language (#134), applied at once without a reload: the menu and
   * Settings are built again in their places, then the game part rebuilds
   * its own. Settings stays open, its focus on the language just picked.
   */
  function relocalize(lang: Language): void {
    applyLanguage(lang);
    screens.replace('menu', buildMenu());
    // Settings not opened yet is built in the new language when it is.
    const saved = settingsScreen?.lastSaved;
    if (settingsScreen) screens.replace('settings', (settingsScreen = buildSettings()));
    screens.addLater('sceneLost', buildSceneLost);
    game?.relocalize();
    if (screens.current === 'settings') {
      screens.show('settings');
      settingsScreen!.showSaved(saved!);
      settingsScreen!.el.querySelector<HTMLInputElement>('input[data-setting="language"]:checked')?.focus();
    } else if (screens.current === 'menu' || screens.current === 'pause') screens.show(screens.current);
  }

  /**
   * Puts the page in the language of `settings` once its catalogue is in.
   * A catalogue that arrives late (#191) may find any screen open: only the
   * Main Menu, Settings and Pause are built again under the player, as they
   * hold nothing half done. Elsewhere (a picked file in Tải game, a name being
   * typed, the open shop) it waits until one of the three shows.
   */
  function syncLanguage(): void {
    if (!localeReady(settings.language) || settings.language === currentLocale()) return;
    const typing = document.activeElement;
    // A tap on "Mở cửa" waits for the scene: a new menu would forget it. The game starts in the language of the menu.
    if (screens.current === 'menu' && scene.held) return;
    if (screens.current === 'menu' && typing instanceof HTMLInputElement) {
      // Building the menu again would take the caret and the phone's keyboard away.
      typing.addEventListener('blur', () => afterTap(syncLanguage), { once: true });
      return;
    }
    if (screens.current === 'menu' || screens.current === 'settings' || screens.current === 'pause') relocalize(settings.language);
  }

  /** Runs `fn` once the tap or click going on, if any, has done its work: a button taken away under it gets no click. */
  let pressed = false;
  function afterTap(fn: () => void): void {
    if (pressed) window.addEventListener('pointerup', () => setTimeout(fn), { once: true });
    else setTimeout(fn);
  }

  function onKeyDown(e: KeyboardEvent): void {
    if (leaving || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape' && screens.escape()) {
      e.preventDefault();
      return;
    }
    game?.onKeyDown(e);
  }
  function onKeyUp(e: KeyboardEvent): void {
    game?.onKeyUp(e);
  }
  // #198: a link pasted into this tab only changes the fragment, the page does not load again.
  function onHashChange(): void {
    const link = readTransfer(window.location);
    if (link === null) return;
    transfer = link;
    untold = true;
    offerTransfer();
    tellTransfer();
  }
  // The focus ring of the menu shows once a key is in use, and goes with the next tap (ui.css).
  const html = root.ownerDocument.documentElement;
  const onAnyKey = (): void => html.classList.add('has-keys');
  const onPointer = (): void => {
    html.classList.remove('has-keys');
    pressed = true;
  };
  const onPointerEnd = (): void => {
    pressed = false;
  };
  window.addEventListener('keydown', onAnyKey, true);
  window.addEventListener('pointerdown', onPointer, true);
  window.addEventListener('pointerup', onPointerEnd, true);
  window.addEventListener('pointercancel', onPointerEnd, true);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('hashchange', onHashChange);
  // A link that waited is offered on every way back to the Main Menu, once show() and its
  // caller are done (it shows another screen), and told on every way into the shop.
  let shown: ShellScreen | null = null;
  screens.onChange((name) => {
    moves++;
    // A tap on a play button waits only on the screen it was made on.
    scene.cancel();
    const left = name === null && DOOR_SCREENS.has(shown) ? screens.get(shown!)?.el : undefined;
    const typed = shown === 'newGame' && name === 'menu' ? game?.newGameName() : null;
    if (typed != null) menu.setDraftName(typed);
    shown = name;
    // The forms cover the street. The bulbs are the only progress: until the scene is in, the form leaves a strip free at the top of the screen for them.
    html.classList.toggle('bulb-room', !scene.ready && (name === 'newGame' || name === 'load'));
    if (left) {
      left.classList.add('is-leaving');
      left.inert = true;
      setTimeout(() => {
        left.classList.remove('is-leaving');
        left.inert = false;
      }, LEAVE_MS);
    }
    if (name === null) {
      // After the fade: the menu keeps its font to the end.
      setTimeout(() => void nunitoInShop(html, () => screens.current === null), LEAVE_MS);
      tellTransfer();
    } else
      queueMicrotask(() => {
        syncLanguage();
        if (name === 'menu') offerTransfer();
      });
  });
  // Scroll areas show their thin bar while scrolling (scrollbar.css).
  const stopScrollActivity = trackScrollActivity(root.ownerDocument);

  if (returnTo === null) {
    screens.show('menu');
    options.onMenu?.();
  } else {
    // No menu to tell it: the street shows until the save opens.
    options.onShopName?.(returnSave?.shopName ?? '');
    scene.watch(goBack);
  }

  return {
    root,
    storage,
    scene,
    screens,
    get settings() {
      return { ...settings };
    },
    get attached() {
      return game !== null;
    },
    openSettings,
    sceneLost,
    sceneRestored,
    updateReady,
    keepDraft,
    changeSettings: (patch) => settingsNow().apply(patch),
    attachGame(next) {
      game = next;
      if (update) next.updateReady(takeDelivery);
      if (draft !== null) next.nameNewGame(draft);
      const open = pending;
      pending = null;
      // The link the player opened wins over a button pressed while loading.
      if (transfer !== null) offerTransfer();
      else if (open && screens.current === 'menu') openGameScreen(open);
      goBack();
    },
    dispose() {
      window.removeEventListener('keydown', onAnyKey, true);
      window.removeEventListener('pointerdown', onPointer, true);
      window.removeEventListener('pointerup', onPointerEnd, true);
      window.removeEventListener('pointercancel', onPointerEnd, true);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('hashchange', onHashChange);
      stopScrollActivity();
      html.classList.remove('bulb-room');
      game?.teardown();
      root.replaceChildren();
    },
  };
}
