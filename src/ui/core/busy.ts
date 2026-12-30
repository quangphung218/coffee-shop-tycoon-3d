import { h } from './dom';
import { icon } from './icons';

/**
 * A pressed button that waits for a page reload (#265): locked, at the same size, with the busy icon; `label` is read out.
 * Returns what gives it back as it was, for a reload that does not come.
 */
export function showBusy(btn: HTMLButtonElement, label: string): () => void {
  const { width, height } = btn.getBoundingClientRect();
  const inside = [...btn.childNodes];
  btn.style.minWidth = `${width}px`;
  btn.style.minHeight = `${height}px`;
  btn.disabled = true;
  btn.setAttribute('aria-busy', 'true');
  btn.replaceChildren(icon('i-busy', { size: 16 }), h('span', { class: 'sr-only', text: label }));
  return () => {
    btn.style.minWidth = btn.style.minHeight = '';
    btn.disabled = false;
    btn.removeAttribute('aria-busy');
    btn.replaceChildren(...inside);
  };
}
