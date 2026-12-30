import type { NamedGuestId } from '../../sim/types';
import { h } from './dom';

/**
 * Small drawings of the objects the named guests give the shop (#257), for
 * the toast and the rows of "Bạn của quán". Inline SVG on a 24×24 viewBox and
 * not cells of the 3D atlas: the atlas is at its size limit (BUDGET in
 * src/icon-studio/atlas.ts), and only these two places draw them. The colours
 * are classes in ui.css (`.object-icon`).
 */
const DRAWINGS: Record<NamedGuestId, string> = {
  // Pothos: two leaves, a pot and a vine over its edge
  suong:
    '<path class="o-leaf" d="M11 12C6.5 12 4.5 9 4.5 5.5 9 5.5 11 8 11 12z"/><path class="o-leaf" d="M11 12c0-5 2.5-8.5 7-9 .5 5-2 9-7 9z"/><path class="o-cream" d="M6 12h10l-1.2 8.5H7.2z"/><path d="M16 13.5c2.5 0 3.5 1.5 3.5 4"/><circle class="o-leaf" cx="19.5" cy="19" r="1.8"/>',
  // Café sign: a cup and two lines of paint
  thinh:
    '<rect class="o-blue" x="2.5" y="5" width="19" height="14" rx="1.5"/><path class="o-cream o-flat" d="M5.5 9.5h6v3a3 3 0 0 1-6 0z"/><path class="o-light" d="M11.5 10.5h1.5v2h-1.5M15.5 10.5h3M15.5 13.5h3"/>',
  // Name garland: three flags on a string
  khue: '<path d="M1.5 6.5c7 2 14 2 21 0"/><path class="o-coral" d="M3.5 7.5l5 .8v6.2h-5z"/><path class="o-honey" d="M9.5 8.3h5v6.7h-5z"/><path class="o-leaf" d="M15.5 8.3l5-.8v7h-5z"/>',
  // Desk lamp: a green shade on a stand
  luan: '<path class="o-leaf" d="M3.5 11C4 6.5 7.5 4 12 4s8 2.5 8.5 7z"/><path d="M12 11v9M7.5 20.5h9"/><path class="o-honey" d="M9.5 11h5v2h-5z"/>',
  // A child's drawing: a house and the sun on a sheet
  nguyet:
    '<rect class="o-cream" x="2.5" y="4" width="19" height="16" rx="1"/><path class="o-coral" d="M6 12l4.5-4 4.5 4z"/><path class="o-honey" d="M7.5 12h6v4.5h-6z"/><circle class="o-honey" cx="18" cy="8" r="1.4"/>',
  // Clay cat, sitting, one ear higher
  triet:
    '<path class="o-sky" d="M7 21.5c-1-5 .5-8 5-8s6 3 5 8z"/><path class="o-sky" d="M7 4l3 2.2h4L17.3 3l.2 7c0 2.5-2.5 4.5-5.5 4.5S6.8 12.5 6.8 10z"/><path d="M10 9.5v.4M14.3 9.5v.4M11.5 11.8h1"/>',
};

/** The drawing of the object this guest gave; decorative, the name stands beside it. */
export function objectIcon(id: NamedGuestId): HTMLElement {
  const box = h('span', { class: 'object-icon', attrs: { 'aria-hidden': 'true', 'data-object-icon': id } });
  box.innerHTML = `<svg viewBox="0 0 24 24" focusable="false">${DRAWINGS[id]}</svg>`;
  return box;
}
