// #137: `LAYOUT_TEXT_SIZE=large npm run layout` must measure every screen at 130 %.
import { describe, expect, it } from 'vitest';

const FS_MODULE = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ FS_MODULE)) as { readFileSync(path: string, enc: 'utf8'): string };
const SCRIPT = readFileSync(decodeURIComponent(new URL('../../scripts/check-layout.mjs', import.meta.url).pathname), 'utf8');

/** Each `context.addInitScript(…)` call with its argument list, up to the matching close paren. */
function initScripts(src: string): string[] {
  const out: string[] = [];
  let at = src.indexOf('addInitScript(');
  while (at >= 0) {
    let depth = 0;
    let i = at + 'addInitScript'.length;
    for (; i < src.length; i++) {
      if (src[i] === '(') depth++;
      else if (src[i] === ')' && --depth === 0) break;
    }
    out.push(src.slice(at, i + 1));
    at = src.indexOf('addInitScript(', i);
  }
  return out;
}

describe('check-layout text size', () => {
  it('writes the settings, with LAYOUT_TEXT_SIZE in them, in every browser context', () => {
    const scripts = initScripts(SCRIPT);
    expect(scripts.length).toBeGreaterThanOrEqual(9);
    for (const s of scripts) {
      // Beside the settings, not in their place: it only looks at the 3D scene.
      if (s === 'addInitScript(observeThree)') continue;
      expect(s).toContain("localStorage.setItem('cst3d:settings'");
      expect(s).toMatch(/settings: (QUIET_SETTINGS|TEXT_SIZE_SETTINGS)\b/);
    }
    // #134: LAYOUT_LOCALE too, so a context never falls back to the browser's language.
    expect(SCRIPT).toMatch(/const QUIET_SETTINGS = \{[^}]*textSize: TEXT_SIZE, language: LOCALE \}/);
    // Low quality: a CI runner draws WebGL on the CPU, and a slow page moves while it is measured.
    expect(SCRIPT).toMatch(/const TEXT_SIZE_SETTINGS = \{ quality: 'low', textSize: TEXT_SIZE, language: LOCALE \}/);
    // No settings literal left that would skip the text size.
    expect(SCRIPT).not.toMatch(/settings: \{ musicVolume/);
  });
});
