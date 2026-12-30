import { h, trapFocus } from './dom';

/** A full-screen layer (menu, form or overlay) shown one at a time. */
export interface Screen {
  readonly el: HTMLElement;
  /** Called each time the screen is shown, before focus moves into it. */
  onShow?(): void;
  /** Element that gets focus on show; defaults to the first button. */
  initialFocus?(): HTMLElement | null;
  /** Esc on this screen; return true when handled. */
  onEscape?(): boolean;
}

export interface ScreenOptions {
  /** 'scrim' darkens the scene behind (pause), 'menu' leaves it visible on the left. */
  variant?: 'plain' | 'scrim' | 'menu';
  /** Traps Tab inside the layer and marks it modal. */
  modal?: boolean;
  label: string;
}

/** Wraps screen content in a full-screen layer element. */
export function screenLayer(content: HTMLElement, options: ScreenOptions): HTMLElement {
  const variant = options.variant ?? 'plain';
  const layer = h('div', {
    class: `ui-screen${variant === 'plain' ? '' : ` is-${variant}`}`,
    hidden: true,
    attrs: options.modal ? { role: 'dialog', 'aria-modal': 'true', 'aria-label': options.label } : { 'aria-label': options.label },
  });
  layer.append(content);
  if (options.modal) layer.addEventListener('keydown', (e) => trapFocus(layer, e));
  return layer;
}

/** Shows at most one registered screen at a time inside `root`. */
export class ScreenManager<Name extends string> {
  private readonly screens = new Map<Name, Screen>();
  private readonly unbuilt = new Map<Name, () => Screen>();
  private active: Name | null = null;
  /** The screen under the one cover() shows, and what had the focus there. */
  private under: { name: Name; focus: Element | null } | null = null;
  private readonly listeners: ((name: Name | null) => void)[] = [];

  constructor(private readonly root: HTMLElement) {}

  add(name: Name, screen: Screen): void {
    this.screens.set(name, screen);
    screen.el.hidden = true;
    this.root.append(screen.el);
  }

  /**
   * Registers a screen that `build` makes the first time it is
   * shown, so the Main Menu does not wait for it. One built before goes: the
   * next use builds a new one (a new language).
   */
  addLater(name: Name, build: () => Screen): void {
    this.screens.get(name)?.el.remove();
    this.screens.delete(name);
    this.unbuilt.set(name, build);
  }

  /**
   * Swaps a registered screen for a new one in the same place among the
   * root's children (lookups such as the first form under the root depend on
   * the order), keeping it shown when it was (#134: a new language).
   * A screen not registered yet is added.
   */
  replace(name: Name, screen: Screen): void {
    const old = this.screens.get(name);
    this.screens.set(name, screen);
    if (!old) {
      screen.el.hidden = true;
      this.root.append(screen.el);
      return;
    }
    screen.el.hidden = old.el.hidden;
    if (old.el.parentNode) old.el.replaceWith(screen.el);
    else this.root.append(screen.el);
  }

  get current(): Name | null {
    return this.active;
  }

  /** The screen cover() hid, the current one when nothing covers it. */
  get covered(): Name | null {
    return this.under?.name ?? this.active;
  }

  /** The screen, unless it is still to be built (addLater). */
  get(name: Name): Screen | undefined {
    return this.screens.get(name);
  }

  /** Builds the screen now if addLater() left it for later. */
  build(name: Name): Screen | undefined {
    const build = this.unbuilt.get(name);
    if (build) {
      this.unbuilt.delete(name);
      this.add(name, build());
    }
    return this.screens.get(name);
  }

  /** Calls `fn` after every show(), with the screen now shown (null: none). */
  onChange(fn: (name: Name | null) => void): void {
    this.listeners.push(fn);
  }

  show(name: Name | null): void {
    this.under = null;
    const screen = this.swap(name);
    if (!screen) return;
    screen.onShow?.();
    this.focusFirst(screen);
  }

  /**
   * Shows `name` in place of the current screen for a while (#205). uncover()
   * brings that one back as it was: no onShow(), which would drop what the
   * player had half done there (a picked file in Tải game, the shown seed).
   */
  cover(name: Name): void {
    const under = this.active === null ? null : { name: this.active, focus: this.root.ownerDocument.activeElement };
    this.show(name);
    this.under = under;
  }

  /** Ends cover(): the covered screen again, with its focus. */
  uncover(): void {
    const under = this.under;
    this.under = null;
    const screen = this.swap(under?.name ?? null);
    if (!screen) return;
    if (under?.focus instanceof HTMLElement && screen.el.contains(under.focus)) under.focus.focus();
    else this.focusFirst(screen);
  }

  /** Makes `name` the one screen on the page and tells the listeners. */
  private swap(name: Name | null): Screen | undefined {
    const screen = name === null ? undefined : this.build(name);
    for (const [n, s] of this.screens) if (n !== name) s.el.hidden = true;
    this.active = name;
    if (screen) screen.el.hidden = false;
    for (const fn of this.listeners) fn(name);
    return screen;
  }

  private focusFirst(screen: Screen): void {
    const target = screen.initialFocus?.() ?? screen.el.querySelector<HTMLElement>('button, input');
    target?.focus();
  }

  /** Routes Esc to the active screen. */
  escape(): boolean {
    if (this.active === null) return false;
    return this.screens.get(this.active)?.onEscape?.() ?? false;
  }
}
