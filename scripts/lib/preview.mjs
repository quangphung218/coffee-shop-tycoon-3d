// A `vite preview` started with --strictPort can lose its port to another
// worktree's preview: the spawned server exits, but the port still answers,
// with the other tree's build. Every script that waits for its own preview
// compares the page it gets with its own dist/index.html (#162).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** True when `html` (the page the port answered) is `distDir`/index.html. */
export function isOwnBuild(html, distDir) {
  return html === readFileSync(join(distDir, 'index.html'), 'utf8');
}

/** The error for a port that serves another build; `env` names the variable that picks the port. */
export function foreignBuildError(port, env) {
  return new Error(`port ${port} serves another build (another worktree's vite preview?): set ${env} to a free port`);
}

/**
 * Runs `use(browser)` with the server of `serve()` up and the browser of `open()`
 * open, and stops both whatever happens. A server left up keeps the script's
 * process alive: with no browser installed, check-layout.mjs never ended.
 */
export async function withPreview(serve, open, use) {
  const server = await serve();
  let browser = null;
  try {
    browser = await open();
    return await use(browser);
  } finally {
    try {
      await browser?.close();
    } finally {
      server?.kill();
    }
  }
}
