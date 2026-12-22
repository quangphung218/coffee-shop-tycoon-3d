/**
 * Keyboard hints (keycaps and texts that name a key) and the one rule that
 * hides them on a touch screen (#202): mark each hint with keyHint(), and
 * the touch block of ui.css (`.key-hint, kbd`) does the rest.
 */

/** A phone or tablet. The same query as the touch block in ui.css and the boot script in index.html. */
export const TOUCH_MEDIA = '(hover: none), (pointer: coarse)';

/** True on a touch screen; false where matchMedia is missing. For texts picked in code, not hidden by CSS. */
export function isTouchScreen(): boolean {
  return typeof matchMedia === 'function' && matchMedia(TOUCH_MEDIA).matches;
}

/** Marks an element that only makes sense with a keyboard, and returns it: keyHint(h('kbd', { text: 'Space' })). */
export function keyHint<T extends Element>(el: T): T {
  el.classList.add('key-hint');
  return el;
}
