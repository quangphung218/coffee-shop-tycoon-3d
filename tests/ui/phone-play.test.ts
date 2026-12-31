// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createNewGame } from '../../src/sim/state';
import type { GameState } from '../../src/sim/types';
import { formatMoneyShort, formatMoneyTight } from '../../src/ui/core/format';
import { Toasts } from '../../src/ui/core/toast';
import { createHud, RAIL_MEDIA, type Hud } from '../../src/ui/hud/hud';
import { registerPanel } from '../../src/ui/hud/panels';
import { createPause, type PauseActions } from '../../src/ui/screens/pause';

// #162: the phone held upright gets one status bar, a rail of five tabs
// (Thêm opens the rest), one notice at a time, and Tua on the pause screen.
// The layout itself is measured in a browser by scripts/check-layout.mjs
// (part "rail"); these tests hold the DOM and the behaviour.

const FS_MODULE = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ FS_MODULE)) as { readFileSync(path: string, encoding: 'utf8'): string };
const uiCss = readFileSync('src/ui/styles/ui.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

function game(sandbox = false): GameState {
  return createNewGame('Quán Thử', 'normal', 42, { sandbox });
}

/** matchMedia as on a phone held upright (`phone`) or a wide screen. */
function stubMedia(phone: boolean): void {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: phone && q === RAIL_MEDIA, addEventListener() {}, removeEventListener() {} }));
}

let hud: Hud | null = null;
const offs: (() => void)[] = [];
afterEach(() => {
  hud?.dispose();
  hud?.el.remove();
  hud = null;
  offs.splice(0).forEach((off) => off());
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

function mount(state: GameState): Hud {
  hud = createHud({ dispatch: () => true, getState: () => state, onPause() {}, onSettings() {}, onResetCamera() {} });
  document.body.append(hud.el, hud.panelEl);
  hud.el.hidden = false;
  hud.update(state);
  return hud;
}

/** Two rail panels and two behind Thêm; `count` is the badge of the hidden 'extra' panel. */
function panels(count: () => number): void {
  offs.push(
    registerPanel('ops-a', 'Việc', 'i-tasks', (b) => void b.append('a'), undefined, 'ops'),
    registerPanel('ops-b', 'Kho', 'i-inventory', (b) => void b.append('b'), undefined, 'ops'),
    registerPanel('extra', 'Marketing', 'i-marketing', (b) => void b.append(Object.assign(document.createElement('button'), { textContent: 'x' })), () => count(), 'dev'),
    registerPanel('extra2', 'Nâng cấp', 'i-upgrades', (b) => void b.append('d'), undefined, 'dev'),
  );
}

const q = <T extends HTMLElement = HTMLElement>(sel: string): T => {
  const el = document.querySelector<T>(sel);
  if (!el) throw new Error(`missing ${sel}`);
  return el;
};

describe('#162 Thêm on the dock', () => {
  it('keeps the ops panels on the rail and the rest behind Thêm, which opens and closes as a sheet', () => {
    panels(() => 0);
    const state = game();
    mount(state);
    const more = q<HTMLButtonElement>('.dock [data-action="dock-more"]');
    expect([...document.querySelectorAll<HTMLElement>('.dock > [data-panel]')].map((b) => b.dataset.panel)).toEqual(['ops-a', 'ops-b']);
    expect([...document.querySelectorAll<HTMLElement>('.dock-more [data-panel]')].map((b) => b.dataset.panel)).toEqual(['extra', 'extra2']);
    expect(more.textContent).toContain('Thêm');
    expect(more.getAttribute('aria-controls')).toBe(q('.dock-more').id);
    expect(more.getAttribute('aria-expanded')).toBe('false');

    more.click();
    expect(more.getAttribute('aria-expanded')).toBe('true');
    expect(q('.dock').classList.contains('is-more-open')).toBe(true);
    // A panel picked in the sheet opens and the sheet closes; Thêm shows it holds the open panel.
    q('.dock-more [data-panel="extra"]').click();
    expect(hud!.openPanelId).toBe('extra');
    expect(more.getAttribute('aria-expanded')).toBe('false');
    expect(q('.dock').classList.contains('is-more-open')).toBe(false);
    expect(more.classList.contains('is-current')).toBe(true);
    q('.dock > [data-panel="ops-a"]').click();
    expect(more.classList.contains('is-current')).toBe(false);
  });

  it('closes the sheet on Esc without reaching the pause screen, and on a press outside', () => {
    panels(() => 0);
    mount(game());
    const more = q<HTMLButtonElement>('.dock [data-action="dock-more"]');
    const shell = vi.fn();
    document.addEventListener('keydown', shell);
    more.click();
    q('.dock-more [data-panel="extra"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(more.getAttribute('aria-expanded')).toBe('false');
    expect(shell).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(more);
    more.click();
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(more.getAttribute('aria-expanded')).toBe('false');
    document.removeEventListener('keydown', shell);
  });

  it('shows a dot on Thêm while a panel behind it has a count, and says so', () => {
    let n = 0;
    panels(() => n);
    const state = game();
    const h = mount(state);
    const dot = q('.dock [data-action="dock-more"] .dock-new');
    expect(dot.hidden).toBe(true);
    n = 2;
    h.update(state);
    expect(dot.hidden).toBe(false);
    expect(q('.dock [data-action="dock-more"]').textContent).toContain('có mục cần xem');
    // The count stays on its own button too, inside the sheet.
    expect(q('.dock-more [data-panel="extra"] .dock-badge').textContent).toBe('2');
  });

  it('on the phone, gives focus back to Thêm when a panel opened from the sheet closes', () => {
    stubMedia(true);
    panels(() => 0);
    const h = mount(game());
    const more = q<HTMLButtonElement>('.dock [data-action="dock-more"]');
    more.click();
    q('.dock-more [data-panel="extra"]').click();
    h.closePanel();
    expect(document.activeElement).toBe(more);
  });

  it('draws Thêm and the sheet only on a phone held upright (ui.css)', () => {
    expect(uiCss).toMatch(/\.dock-more\s*\{\s*display:\s*contents;/);
    expect(uiCss).toMatch(/\.dock-more-btn\s*\{\s*display:\s*none;/);
    const block = uiCss.slice(uiCss.indexOf(`@media ${RAIL_MEDIA} {\n  #ui {`));
    expect(block).toMatch(/grid-template-columns:\s*repeat\(5, minmax\(0, 1fr\)\)/);
    expect(block).toMatch(/\.dock-more-btn\s*\{\s*display:\s*flex;/);
  });
});

describe('#162 status bar', () => {
  it('writes "Ngày 1 · Mở cửa" under the clock for the phone, hidden from a screen reader', () => {
    const state = game();
    state.phase = 'opening';
    mount(state);
    const sub = q('.hud [data-stat="sub"]');
    expect(sub.textContent).toBe('Ngày 1 · Mở cửa');
    expect(sub.getAttribute('aria-hidden')).toBe('true');
  });

  it('fills the level ring by the XP share', () => {
    const state = game();
    mount(state);
    expect(q('.hud-level').style.getPropertyValue('--xp-pct')).toMatch(/^\d+%$/);
  });

  it('shows money compact from 1 tr on the phone only', () => {
    expect(formatMoneyTight(3_049_000)).toBe('3,0 tr');
    expect(formatMoneyTight(999_000)).toBe(formatMoneyShort(999_000));
    expect(formatMoneyTight(-2_500_000)).toBe(formatMoneyShort(-2_500_000));
    expect(formatMoneyTight(110_000_000)).toBe('110 tr');
    // Rounds at the half: 1_000_000 is the unit, not one đồng more.
    expect(formatMoneyTight(3_150_000)).toBe('3,2 tr');
    stubMedia(true);
    const state = game();
    state.money = 3_049_000;
    mount(state);
    expect(q('.hud [data-stat="money"]').textContent).toBe('3,0 tr');
  });

  it('keeps the full sum on a wide screen', () => {
    stubMedia(false);
    const state = game();
    state.money = 3_049_000;
    mount(state);
    expect(q('.hud [data-stat="money"]').textContent).toBe('3.049.000đ');
  });
});

describe('#165 Chơi tự do has no Tem', () => {
  it('hides Tem in a sandbox game and shows it in a normal one', () => {
    mount(game(true));
    expect(q('.hud [data-stat="tickets"]').closest<HTMLElement>('.hud-val')!.hidden).toBe(true);
    hud!.dispose();
    hud!.el.remove();
    mount(game(false));
    expect(q('.hud [data-stat="tickets"]').closest<HTMLElement>('.hud-val')!.hidden).toBe(false);
  });
});

describe('#162 one notice at a time on the phone', () => {
  it('keeps one toast on a phone held upright and up to three elsewhere', () => {
    stubMedia(true);
    const phone = new Toasts();
    phone.show({ level: 'warning', title: 'A' });
    phone.show({ level: 'warning', title: 'B' });
    expect(phone.count).toBe(1);
    expect(phone.el.textContent).toContain('B');
    vi.unstubAllGlobals();
    stubMedia(false);
    const wide = new Toasts();
    wide.show({ level: 'warning', title: 'A' });
    wide.show({ level: 'warning', title: 'B' });
    expect(wide.count).toBe(2);
  });
});

describe('#162 notices that wait on the phone', () => {
  it('brings back a warning with a button once the newer notice closes, and drops a plain info', () => {
    stubMedia(true);
    const toasts = new Toasts();
    const run = vi.fn();
    toasts.show({ level: 'warning', title: 'Hết lương Cao', action: { label: 'Đặt lại lương Cao', name: 'reset-wage', run } });
    toasts.show({ level: 'info', title: 'Tin 1' });
    expect(toasts.count).toBe(1);
    expect(toasts.el.textContent).toContain('Tin 1');
    toasts.show({ level: 'warning', title: 'Hết giá Cao' });
    // Tin 1 (info) is gone for good; the two warnings take turns, newest first.
    expect(toasts.el.textContent).toContain('Hết giá Cao');
    toasts.el.querySelector<HTMLButtonElement>('.toast-close')!.click();
    expect(toasts.el.textContent).toContain('Hết lương Cao');
    toasts.el.querySelector<HTMLButtonElement>('[data-action="reset-wage"]')!.click();
    expect(run).toHaveBeenCalledOnce();
    expect(toasts.count).toBe(0);
  });

  it('keeps a button that closes by itself (High ran out) when a newer info takes the line', () => {
    stubMedia(true);
    const toasts = new Toasts();
    toasts.show({ level: 'info', title: 'Giá Cao đã hết', visibleMs: 8000, action: { label: 'Đặt lại giá Cao', name: 'reset-price', run: () => {} } });
    toasts.show({ level: 'info', title: 'Ngày 2: mở khoá mới' });
    expect(toasts.el.querySelector('[data-action="reset-price"]')).toBeNull();
    toasts.el.querySelector<HTMLButtonElement>('.toast-close')!.click();
    expect(toasts.el.querySelector('[data-action="reset-price"]')).not.toBeNull();
  });

  it('shows the detail of a notice on ⌄ or a tap on the line, and keeps it open', () => {
    vi.useFakeTimers();
    stubMedia(true);
    const toasts = new Toasts();
    toasts.show({ level: 'warning', title: 'Sắp hết Sữa', text: 'Còn 2 phần. Nhập thêm trước khi món bị khoá.' });
    const toast = toasts.el.querySelector<HTMLElement>('.toast')!;
    const more = toast.querySelector<HTMLButtonElement>('.toast-more')!;
    expect(more.hidden).toBe(false);
    expect(more.getAttribute('aria-expanded')).toBe('false');
    expect(toast.classList.contains('is-open')).toBe(false);
    more.click();
    expect(toast.classList.contains('is-open')).toBe(true);
    expect(more.getAttribute('aria-expanded')).toBe('true');
    toast.querySelector<HTMLElement>('.toast-title')!.click();
    expect(toast.classList.contains('is-open')).toBe(false);
    toast.querySelector<HTMLElement>('.toast-title')!.click();
    expect(toast.classList.contains('is-open')).toBe(true);
    // An info that is open does not close by itself.
    toasts.show({ level: 'info', title: 'Đã nhập Sữa', text: '−100.000đ · Còn 1.900.000đ' });
    const info = toasts.el.querySelector<HTMLElement>('.toast')!;
    info.querySelector<HTMLButtonElement>('.toast-more')!.click();
    vi.advanceTimersByTime(60_000);
    expect(toasts.count).toBe(1);
    expect(toasts.el.textContent).toContain('Đã nhập Sữa');
    vi.useRealTimers();
  });

  it('opens an error with a detail at once, so it says how to fix it', () => {
    stubMedia(true);
    const toasts = new Toasts();
    toasts.show({ level: 'error', title: 'Không tự lưu được', text: 'Bộ nhớ trình duyệt đầy, chưa tự lưu. Về màn hình chính, xoá bớt bản trong Quán khác.' });
    expect(toasts.el.querySelector('.toast')!.classList.contains('is-open')).toBe(true);
  });

  it('has no ⌄ without a detail, and no tap-to-open on a wide screen', () => {
    stubMedia(true);
    const phone = new Toasts();
    phone.show({ level: 'warning', title: 'Hết giá Cao' });
    expect(phone.el.querySelector<HTMLButtonElement>('.toast-more')!.hidden).toBe(true);
    vi.unstubAllGlobals();
    stubMedia(false);
    const wide = new Toasts();
    wide.show({ level: 'error', title: 'Không tự lưu được', text: 'Xoá bớt bản trong Tải game.' });
    const toast = wide.el.querySelector<HTMLElement>('.toast')!;
    expect(toast.classList.contains('is-open')).toBe(false);
    toast.querySelector<HTMLElement>('.toast-title')!.click();
    expect(toast.classList.contains('is-open')).toBe(false);
  });

  it('hides the detail line only off the phone: CSS shows it when open', () => {
    const phone = uiCss.slice(uiCss.indexOf('@media (max-width: 640px) and (min-height: 501px)'));
    expect(uiCss).toMatch(/\.toast-more\s*\{\s*display:\s*none;/);
    expect(phone).toMatch(/\.toast\.is-open \.toast-text\s*\{[^}]*position:\s*static;[^}]*clip:\s*auto;/);
  });

  it('forgets waiting notices on clear and on dismiss of their key', () => {
    stubMedia(true);
    const toasts = new Toasts();
    toasts.show({ level: 'warning', title: 'A', key: 'a' });
    toasts.show({ level: 'warning', title: 'B', key: 'b' });
    toasts.dismiss('a');
    toasts.el.querySelector<HTMLButtonElement>('.toast-close')!.click();
    expect(toasts.count).toBe(0);
    toasts.show({ level: 'warning', title: 'C', key: 'c' });
    toasts.show({ level: 'warning', title: 'D', key: 'd' });
    toasts.clear();
    expect(toasts.count).toBe(0);
    toasts.show({ level: 'info', title: 'E' });
    toasts.el.querySelector<HTMLButtonElement>('.toast-close')!.click();
    expect(toasts.count).toBe(0);
  });

  it('drops the older toast on a wide screen, as before', () => {
    stubMedia(false);
    const toasts = new Toasts();
    for (const title of ['A', 'B', 'C', 'D']) toasts.show({ level: 'warning', title });
    expect(toasts.count).toBe(3);
    for (let i = 0; i < 3; i++) toasts.el.querySelector<HTMLButtonElement>('.toast-close')!.click();
    expect(toasts.count).toBe(0);
  });
});

describe('#162 Tua and the camera on the pause screen', () => {
  function pause(extra: Partial<PauseActions>): HTMLElement {
    const actions: PauseActions = {
      onResume() {},
      overwrite: () => null,
      onSave: () => null,
      onSettings() {},
      assist: () => false,
      setAssist() {},
      onMenu: () => null,
      subtitle: () => '',
      ...extra,
    };
    const screen = createPause(actions);
    document.body.append(screen.el);
    screen.onShow?.();
    return screen.el;
  }

  it('hides Tua while the shop is not open', () => {
    const el = pause({ skip: () => null, onSkip() {} });
    expect(el.querySelector<HTMLElement>('.pause-skip')!.hidden).toBe(true);
  });

  it('runs the skip when the day can be skipped', () => {
    const onSkip = vi.fn();
    const el = pause({ skip: () => ({ reason: null }), onSkip });
    const btn = el.querySelector<HTMLButtonElement>('[data-action="pause-skip"]')!;
    expect(btn.getAttribute('aria-disabled')).toBeNull();
    expect(el.querySelector<HTMLElement>('[data-skip-reason]')!.hidden).toBe(true);
    btn.click();
    expect(onSkip).toHaveBeenCalledOnce();
  });

  it('says in words why the day cannot be skipped, and a press does nothing', () => {
    const onSkip = vi.fn();
    const el = pause({ skip: () => ({ reason: 'Cần ít nhất một nhân viên.' }), onSkip });
    const btn = el.querySelector<HTMLButtonElement>('[data-action="pause-skip"]')!;
    const reason = el.querySelector<HTMLElement>('[data-skip-reason]')!;
    expect(reason.hidden).toBe(false);
    expect(reason.textContent).toBe('Cần ít nhất một nhân viên.');
    expect(btn.getAttribute('aria-disabled')).toBe('true');
    expect(btn.getAttribute('aria-describedby')).toBe(reason.id);
    btn.click();
    expect(onSkip).not.toHaveBeenCalled();
  });

  it('resets the camera and says so', () => {
    const onResetCamera = vi.fn();
    const el = pause({ onResetCamera });
    el.querySelector<HTMLButtonElement>('[data-action="pause-camera"]')!.click();
    expect(onResetCamera).toHaveBeenCalledOnce();
    expect(el.querySelector('.status-line')!.textContent).toContain('Đã đặt lại camera');
  });
});
