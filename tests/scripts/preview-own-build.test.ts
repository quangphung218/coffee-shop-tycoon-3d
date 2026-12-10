// #162: a script that starts `vite preview --strictPort` and waits for the port
// to answer must check that the page is its own build (scripts/lib/preview.mjs).
// Without it, another worktree's preview on the same port is measured instead,
// and layout, media and perf numbers come from the wrong code.
import { describe, expect, it } from 'vitest';
import { foreignBuildError } from '../../scripts/lib/preview.mjs';

const SCRIPTS = Object.entries(import.meta.glob<string>('../../scripts/**/*.mjs', { query: '?raw', import: 'default', eager: true })).map(
  ([path, src]) => [path.replace('../../', ''), src] as const,
);

/** Spawns `vite preview` with --strictPort: the port can answer with another server after this one exits. */
const STRICT_PREVIEW = /['"]preview['"][^\n]*['"]--strictPort['"]/;

describe('every strict vite preview checks it serves its own build', () => {
  const starters = SCRIPTS.filter(([, src]) => STRICT_PREVIEW.test(src));

  it('finds the preview starters (check-layout, lib/capture)', () => {
    expect(starters.map(([p]) => p)).toEqual(expect.arrayContaining(['scripts/check-layout.mjs', 'scripts/lib/capture.mjs']));
  });

  it.each(starters)('%s compares the page with its dist/index.html', (_path, src) => {
    expect(src).toMatch(/\bisOwnBuild\(/);
    expect(src).toMatch(/\bforeignBuildError\(/);
  });

  it('names the port variable in the error', () => {
    expect(foreignBuildError(4173, 'LAYOUT_PORT').message).toMatch(/port 4173 serves another build.*LAYOUT_PORT/);
  });
});
