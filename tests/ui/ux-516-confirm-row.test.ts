// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createPause } from '../../src/ui/screens/pause';

// UX-516: in the Ghi đè question "Huỷ" sat top right beside the question and
// "Ghi đè" wrapped to the next line on the left, so the reading order flipped.
// The question takes its own line; the buttons share the next one, Huỷ first.

// Vitest stubs .css imports to '', so read the file through a dynamically named node:fs import.
const FS_MODULE = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ FS_MODULE)) as { readFileSync(path: string, encoding: 'utf8'): string };
const UI_CSS = readFileSync('src/ui/styles/ui.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** Declarations of the top-level rule whose selector is exactly `selector`. */
function rule(css: string, selector: string): string {
  const m = [...css.matchAll(/(?<=^|\})\s*([^{}]+)\{([^{}]*)\}/g)].filter((r) => r[1]!.trim() === selector);
  return m.map((r) => r[2]).join(';');
}

describe('UX-516 confirm rows', () => {
  it('gives the question a full line so both buttons share the next one', () => {
    expect(rule(UI_CSS, '.confirm p')).toMatch(/flex:\s*1 1 100%/);
  });

  it('puts Huỷ before Ghi đè in the Tạm dừng question', () => {
    const screen = createPause({
      onResume: () => {},
      overwrite: () => ({ question: 'Ô lưu 1 đang giữ ván Quán Q (ngày 4). Ghi đè?', text: 'x' }),
      onSave: () => null,
      onSettings: () => {},
      assist: () => false,
      setAssist: () => {},
      onMenu: () => null,
      subtitle: () => '',
    });
    document.body.append(screen.el);
    screen.el.hidden = false;
    screen.onShow?.();
    screen.el.querySelector<HTMLButtonElement>('[data-save-slot="1"]')!.click();
    const box = screen.el.querySelector('.confirm')!;
    expect([...box.children].map((c) => c.tagName + ':' + c.textContent!.trim())).toEqual(['P:Ô lưu 1 đang giữ ván Quán Q (ngày 4). Ghi đè?', 'BUTTON:Huỷ', 'BUTTON:Ghi đè']);
  });
});
