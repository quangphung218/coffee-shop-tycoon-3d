// `npm run layout -- --changed` (scripts/lib/layout-parts.mjs), the 3D drawing the layout check skips, and its end without a browser.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { noDraw, skipDrawing } from '../../scripts/lib/browser.mjs';
import { pickJobs } from '../../scripts/lib/jobs.mjs';
import { PARTS_OF, UI_FILES, localeFor, partsFor } from '../../scripts/lib/layout-parts.mjs';
import { withPreview } from '../../scripts/lib/preview.mjs';

const FS_MODULE = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ FS_MODULE)) as { readFileSync(path: string, enc: 'utf8'): string };
const read = (path: string) => readFileSync(decodeURIComponent(new URL(`../../${path}`, import.meta.url).pathname), 'utf8');
const SCRIPT = read('scripts/check-layout.mjs');
const JOBS = [...SCRIPT.slice(SCRIPT.indexOf('\nconst JOBS = [')).matchAll(/^ {2}job\('([^']+)'/gm)].map((m) => ({ name: m[1]! }));
const FILES = Object.keys(import.meta.glob('../../src/{ui,i18n}/**/*.{ts,css}')).map((p) => p.replace('../../', ''));

describe('the parts of a changed file', () => {
  it('names parts and jobs that exist', () => {
    for (const [, names] of PARTS_OF) expect(() => pickJobs(JOBS, names)).not.toThrow();
  });

  it('every pattern still matches a file: a renamed screen must not fall out of the list', () => {
    for (const [pattern] of PARTS_OF) expect(FILES.filter((f) => pattern.test(f)), String(pattern)).not.toEqual([]);
  });

  it('runs every part for a file that may change any screen, also beside one that may not', () => {
    for (const f of ['src/ui/styles/ui.css', 'src/ui/styles/tokens.css', 'src/ui/core/toast.ts', 'src/ui/screens/game.ts', 'src/ui/new.ts', 'index.html', 'scripts/check-layout.mjs']) {
      expect(partsFor([f]), f).toBeUndefined();
      expect(partsFor(['src/ui/screens/sceneLost.ts', f]), f).toBeUndefined();
    }
  });

  it('joins the parts of several files and leaves out what draws no UI', () => {
    expect(partsFor(['src/ui/screens/sceneLost.ts', 'src/ui/hud/guestTags.ts', 'src/sim/day.ts', 'docs/media.md'])).toEqual(['lost', 'guests']);
    expect(partsFor(['src/sim/day.ts'])).toEqual([]);
    expect(partsFor(['src/ui/report/report.css'])).toEqual(expect.arrayContaining(['report', 'guests:report', 'landscape:report']));
  });

  // Each of these left a red part out once (review of #295).
  it.each([
    ['src/i18n/vi/hud.ts', 'guests:gift'],
    ['src/i18n/en/hud.ts', 'hire'],
    ['src/ui/hud/hud.ts', 'guests:gift'],
    ['src/ui/hud/panels.ts', 'hire'],
    ['src/ui/panels/menu.ts', 'small:panels'],
    ['src/ui/panels/widgets.ts', 'report'],
    ['src/ui/panels/widgets.ts', 'p25'],
  ])('%s runs %s', (file, part) => {
    expect(FILES).toContain(file);
    expect(partsFor([file])).toContain(part);
  });

  /** Left out on purpose: what the importer takes is no more than this. CI measures it. */
  const SHORT = {
    'src/ui/hud/hud.ts': 'names of events and weather, one line about debt',
    'src/ui/hud/events.ts': 'names of unlocked things',
    'src/ui/hud/panels.ts': 'registerPanel, which draws nothing',
    'src/ui/panels/menu.ts': 'one-line messages and the New badge',
    'src/ui/panels/staff.ts': 'one line: the high wage ended',
    'src/ui/panels/styles.ts': 'the id of the panel',
    'src/ui/panels/tasks.ts': 'the name and value of a mission',
    'src/ui/panels/street.ts': 'a number of days and a yes or no',
    'src/ui/screens/sceneLost.ts': 'a screen of its own, measured by lost',
  } as Record<string, string>;
  /** They import every screen to open it. */
  const OPENERS = ['src/ui/panels/index.ts', 'src/ui/screens/game.ts'];

  it('has the parts of every screen that draws with the file', () => {
    const missing: string[] = [];
    const used = new Set<string>();
    let pairs = 0;
    for (const user of FILES.filter((f) => f.startsWith('src/ui/') && f.endsWith('.ts') && !OPENERS.includes(f))) {
      const parts = partsFor([user]);
      if (!parts) continue;
      for (const [, path] of read(user).matchAll(/^(?:import|export) (?!type )[^;]*?from '(\.[^']+)';/gm)) {
        const file = `${new URL(path!, `http://x/${user}`).pathname.slice(1)}.ts`;
        if (!file.startsWith('src/ui/')) continue;
        expect(FILES, `${user} imports ${file}`).toContain(file);
        pairs += 1;
        const own = partsFor([file]);
        const left = own ? parts.filter((p) => !own.includes(p)) : [];
        if (!left.length) continue;
        if (SHORT[file]) used.add(file);
        else missing.push(`${file} is drawn by ${user}: add ${left.join(', ')}`);
      }
    }
    expect(missing).toEqual([]);
    expect(pairs).toBeGreaterThan(50);
    expect([...used].sort(), 'an exception nothing needs').toEqual(Object.keys(SHORT).sort());
  });

  it('measures the restock step before and after the restock, in the language it picked', () => {
    expect(SCRIPT).toContain("'Việc: Chuẩn bị ngày 1, đã nhập đủ'");
    expect(SCRIPT).toMatch(/^const LOCALE = ASKED_LOCALE \?\? TEXTS\.locale;$/m);
  });

  it('measures in the language of the changed texts, and says when the other one needs a run', () => {
    expect(localeFor(['src/i18n/en/report.ts', 'src/ui/report/report.ts'])).toEqual({ locale: 'en', both: false });
    expect(localeFor(['src/i18n/en.ts'])).toEqual({ locale: 'en', both: false });
    expect(localeFor(['src/i18n/vi/report.ts', 'src/i18n/en/report.ts'])).toEqual({ locale: 'vi', both: true });
    expect(localeFor(['src/i18n/viStreet.ts'])).toEqual({ locale: 'vi', both: false });
    expect(localeFor(['src/ui/report/report.ts'])).toEqual({ locale: 'vi', both: false });
  });

  it('stops the CI job when git cannot tell what changed', () => {
    expect(read('.github/workflows/check.yml')).toMatch(/^ {10}CHANGED=\$\(git diff --name-only "\$BASE" HEAD\)$/m);
  });

  it('measures the guests at every size of GUEST_VIEWPORTS', () => {
    const sizes = /const GUEST_VIEWPORTS = \[(.+)\];/.exec(SCRIPT)![1]!.match(/width:/g)!.length;
    const used = [...SCRIPT.matchAll(/runGuests\(browser, GUEST_VIEWPORTS\[(\d)\]/g)].map((m) => Number(m[1]));
    expect(used).toEqual(Array.from({ length: sizes }, (_, i) => i));
  });

  it('counts the same files as CI does', () => {
    const inCi = /grep -qE '([^']+)'/.exec(read('.github/workflows/check.yml'))?.[1];
    expect(inCi?.replaceAll('/', '\\/')).toBe(UI_FILES.source);
  });
});

describe('no 3D drawing', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is what every context gets, unless LAYOUT_DRAW or LAYOUT_SHOTS asks for the scene', async () => {
    const scripts: unknown[] = [];
    const browser = { newContext: async () => ({ addInitScript: async (s: unknown) => void scripts.push(s) }) };
    skipDrawing(browser as never);
    await browser.newContext();
    await browser.newContext();
    expect(scripts).toEqual([noDraw, noDraw]);
    expect(SCRIPT).toMatch(/const DRAW = process\.env\.LAYOUT_DRAW === '1' \|\| Boolean\(SHOTS\);/);
    expect(SCRIPT).toMatch(/if \(!DRAW\) skipDrawing\(browser\);/);
  });

  it('stops each draw call of WebGL2 and nothing else', () => {
    const calls: string[] = [];
    const draws = ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements'];
    class Gl {}
    for (const name of [...draws, 'clear', 'bufferData']) (Gl.prototype as Record<string, unknown>)[name] = () => void calls.push(name);
    vi.stubGlobal('WebGL2RenderingContext', Gl);
    noDraw();
    const gl = new Gl() as Record<string, () => void>;
    for (const name of [...draws, 'clear', 'bufferData']) gl[name]!();
    expect(calls).toEqual(['clear', 'bufferData']);
  });
});

describe('withPreview', () => {
  const setup = () => {
    const log: string[] = [];
    const serve = async () => ({ kill: () => void log.push('server stopped') });
    const open = async () => ({ close: async () => void log.push('browser closed') });
    return { log, serve, open };
  };

  it('stops the server when there is no browser, and passes the error on', async () => {
    const { log, serve } = setup();
    await expect(withPreview(serve, () => Promise.reject(new Error("Executable doesn't exist")), async () => 1)).rejects.toThrow("Executable doesn't exist");
    expect(log).toEqual(['server stopped']);
  });

  it('stops the server when the browser does not close', async () => {
    const { log, serve } = setup();
    await expect(withPreview(serve, async () => ({ close: () => Promise.reject(new Error('gone')) }), async () => 1)).rejects.toThrow('gone');
    expect(log).toEqual(['server stopped']);
  });

  it('stops both after the run, also after one that throws', async () => {
    const { log, serve, open } = setup();
    expect(await withPreview(serve, open, async () => 7)).toBe(7);
    await expect(withPreview(serve, open, () => Promise.reject(new Error('x')))).rejects.toThrow('x');
    expect(log).toEqual(['browser closed', 'server stopped', 'browser closed', 'server stopped']);
  });

  it('is how check-layout.mjs opens its server and its browser', () => {
    expect(SCRIPT).toMatch(/await withPreview\(startPreview, open, /);
    expect(SCRIPT.match(/startPreview\b/g)).toHaveLength(2);
  });
});

describe('guest tags', () => {
  const body = SCRIPT.slice(SCRIPT.indexOf('async function checkGuestTags('), SCRIPT.indexOf('async function checkGuestLine('));

  it('turns the camera by frames, not by the clock of the machine', () => {
    expect(body).toContain('(${steadyFrames})();');
    expect(body.match(/holdKey\(page, 'Key[QE]', \d+\)/g)).toHaveLength(2);
    expect(body).not.toMatch(/delay:|sleep\(/);
  });

  it('measures once the final font is in, and leaves it to the game to read the tags again', () => {
    const font = body.indexOf(".matches('.has-nunito, .nunito-late')");
    expect(font).toBeGreaterThan(0);
    expect(body.indexOf('guestTagFaults')).toBeGreaterThan(font);
    // A nudge from the script would hide a tag that keeps the size of the first font.
    expect(body).not.toContain('rereadTags');
  });
});
