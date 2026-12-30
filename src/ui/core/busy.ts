import { h } from './dom';
import { icon } from './icons';

/** A pressed button that waits for a page reload (#265): locked, at the same size, with the busy icon; `label` is read out. */
export function showBusy(btn: HTMLButtonElement, label: string): void {
  const { width, height } = btn.getBoundingClientRect();
  btn.style.minWidth = `${width}px`;
  btn.style.minHeight = `${height}px`;
  btn.disabled = true;
  btn.setAttribute('aria-busy', 'true');
  btn.replaceChildren(icon('i-busy', { size: 16 }), h('span', { class: 'sr-only', text: label }));
}
