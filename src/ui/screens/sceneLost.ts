import { h, setChildren, uid } from '../core/dom';
import { t } from '../core/i18n';
import { icon } from '../core/icons';
import { screenLayer, type Screen } from '../core/screens';

export interface SceneLostActions {
  /** A game is running and "Tải lại trang" autosaves it: the notice says so. */
  saves(): boolean;
  /**
   * Autosaves the running game and reloads the page. Returns why the save was
   * not kept (the page stays, the notice asks first), else null. `force`
   * reloads without saving.
   */
  onReload(force?: boolean): string | null;
}

/**
 * Notice while the browser has taken the WebGL context away (#205): the 3D
 * scene stopped, the game is paused, and "Tải lại trang" when it does not
 * come back. It closes by itself once the context is restored (menuShell.ts);
 * Esc does nothing, as there is no shop to go back to.
 */
export function createSceneLost(actions: SceneLostActions): Screen {
  const titleId = uid('scene-lost-t');
  const textId = uid('scene-lost-d');
  // Focus starts on the title, not the button: the Space of a player about to
  // pause must not reload the page.
  const title = h('h2', { id: titleId, attrs: { tabindex: '-1' } }, icon('i-warning', { size: 32 }), t('screens.sceneLost.title'));
  // trapFocus() only knows the buttons: Shift+Tab from the title would leave the notice.
  title.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab' || !e.shiftKey) return;
    e.preventDefault();
    const buttons = row.querySelectorAll<HTMLElement>('button');
    buttons[buttons.length - 1]?.focus();
  });
  const saved = h('p', { class: 'card-sub', attrs: { 'data-scene-lost': 'saves' } }, t('screens.sceneLost.saves'));
  const reloadBtn = h(
    'button',
    { class: 'btn btn-primary btn-block', attrs: { type: 'button', 'data-action': 'reload-page' } },
    icon('i-retry'),
    t('screens.sceneLost.reload'),
  );
  const row = h('div', { attrs: { style: 'margin-top:var(--space-6)' } }, reloadBtn);
  reloadBtn.addEventListener('click', () => {
    const error = actions.onReload();
    if (error !== null) confirmReload(error);
  });
  /** The save before reloading failed: ask in place (focus on "Huỷ"), as the pause screen does before leaving. */
  function confirmReload(error: string): void {
    const cancel = h('button', { class: 'btn btn-secondary', attrs: { type: 'button' } }, t('screens.common.cancel'));
    const anyway = h('button', { class: 'btn btn-danger', attrs: { type: 'button', 'data-action': 'reload-anyway' } }, icon('i-retry'), t('screens.sceneLost.anyway'));
    cancel.addEventListener('click', () => {
      setChildren(row, reloadBtn);
      reloadBtn.focus();
    });
    anyway.addEventListener('click', () => actions.onReload(true));
    setChildren(
      row,
      h(
        'div',
        { class: 'confirm', attrs: { role: 'group', 'aria-label': t('screens.sceneLost.confirm') } },
        h('p', {}, icon('i-warning'), t('screens.sceneLost.loss', { error })),
        cancel,
        anyway,
      ),
    );
    cancel.focus();
  }
  const text = h('div', { class: 'stack', id: textId, attrs: { style: 'margin-top:var(--space-3)' } }, h('p', { class: 'card-sub', text: t('screens.sceneLost.text') }), saved);
  const card = h('div', { class: 'card w-lost' }, title, text, row);
  const el = screenLayer(card, { variant: 'scrim', modal: true, label: t('screens.sceneLost.title') });
  el.setAttribute('data-screen', 'scene-lost');
  el.setAttribute('aria-labelledby', titleId);
  el.setAttribute('aria-describedby', textId);
  el.removeAttribute('aria-label');
  return {
    el,
    onShow: () => {
      saved.hidden = !actions.saves();
      setChildren(row, reloadBtn);
    },
    initialFocus: () => title,
  };
}
