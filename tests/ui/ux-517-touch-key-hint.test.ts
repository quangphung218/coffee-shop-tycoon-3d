// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createMemoryStorage } from '../../src/save/storage';
import { DEFAULT_SETTINGS } from '../../src/save/settings';
import { createSettings } from '../../src/ui/screens/settings';

// UX-517 (rest of UX-412): on a touch screen Settings still said "Đổi nhanh
// bằng phím 1 / 2 / 3 trên HUD.". Every Settings text that names a key sits
// in an element the touch media query hides.

const FS_MODULE = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ FS_MODULE)) as { readFileSync(path: string, encoding: 'utf8'): string };
const UI_CSS = readFileSync('src/ui/styles/ui.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** Classes `display: none` inside the touch block `@media (hover: none), (pointer: coarse)`. */
function touchHidden(): string[] {
  const block = UI_CSS.match(/@media \(hover: none\), \(pointer: coarse\) \{([\s\S]*?)\n\}/)![1]!;
  return [...block.matchAll(/([^{}]+)\{[^}]*display:\s*none[^}]*\}/g)].flatMap((m) => m[1]!.split(',').map((s) => s.trim().replace(/^\./, '')));
}

describe('UX-517 key hints on touch', () => {
  it('hides every Settings text that names a key', () => {
    const screen = createSettings(createMemoryStorage(), { ...DEFAULT_SETTINGS }, { onChange: vi.fn(), onBack: vi.fn() });
    const hidden = touchHidden();
    const walker = document.createTreeWalker(screen.el, NodeFilter.SHOW_TEXT);
    const keyed: string[] = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!/\bphím\b/i.test(n.textContent ?? '')) continue;
      let el = n.parentElement;
      while (el && !hidden.some((c) => el!.classList.contains(c))) el = el.parentElement;
      if (!el) keyed.push(n.textContent!.trim());
    }
    expect(keyed).toEqual([]);
  });

  it('still shows the speed hint where there is a keyboard', () => {
    const screen = createSettings(createMemoryStorage(), { ...DEFAULT_SETTINGS }, { onChange: vi.fn(), onBack: vi.fn() });
    expect(screen.el.textContent).toContain('Đổi nhanh bằng phím 1 / 2 / 3 / 4 trên HUD.');
  });
});
