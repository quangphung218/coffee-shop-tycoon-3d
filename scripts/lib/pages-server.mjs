// A small stand-in for GitHub Pages (#193), for check-sw.mjs and
// measure-repeat.mjs: serves a build under the game's sub-path with ETag, 304
// and `cache-control: max-age`, optionally with a round trip per response and
// a shared bandwidth. `dir` can be swapped while it runs (a deploy) and stop()
// really closes the port (the player is offline).
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { gzipSync } from 'node:zlib';

/** The path the game has on GitHub Pages. */
export const BASE = '/coffee-shop-tycoon-3d/';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.glb': 'model/gltf-binary',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};
/** Sent gzipped, as GitHub Pages does. */
const TEXT = new Set(['.html', '.js', '.css', '.json', '.svg', '.webmanifest', '.glb']);

/**
 * Starts the server on `port` (0 = any free one). `maxAge` in seconds, `rtt`
 * in ms per response, `mbps` shared by every response. `requests` lists the
 * paths asked for (from BASE). While `state.drop` is a RegExp, a request for a
 * path it matches loses its connection.
 */
export async function startPages({ dir, port = 0, maxAge = 600, rtt = 0, mbps = Infinity }) {
  const state = { dir, maxAge, rtt, mbps, requests: [], drop: null };
  /** When the shared link is free again, ms. */
  let free = 0;
  const packed = new Map();
  const file = (path) => {
    const st = statSync(path);
    const key = `${path}:${st.mtimeMs}:${st.size}`;
    let hit = packed.get(key);
    if (!hit) {
      const raw = readFileSync(path);
      const gzip = TEXT.has(extname(path));
      hit = { body: gzip ? gzipSync(raw) : raw, gzip, etag: `"${createHash('sha256').update(raw).digest('hex').slice(0, 20)}"` };
      packed.set(key, hit);
    }
    return hit;
  };
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const rel = path.startsWith(BASE) ? path.slice(BASE.length) || 'index.html' : null;
    state.requests.push({ method: req.method, path: rel ?? path });
    if (rel !== null && state.drop?.test(rel)) {
      req.socket.destroy();
      return;
    }
    if (state.rtt) await sleep(state.rtt);
    const full = rel === null ? '' : join(state.dir, normalize(rel));
    if (rel === null || !full.startsWith(state.dir) || !existsSync(full) || !statSync(full).isFile()) {
      res.writeHead(404, { 'content-type': 'text/plain' }).end('404');
      return;
    }
    const { body, gzip, etag } = file(full);
    const headers = { 'content-type': TYPES[extname(full)] ?? 'application/octet-stream', 'cache-control': `max-age=${state.maxAge}`, etag, vary: 'Accept-Encoding', 'access-control-allow-origin': '*' };
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, headers).end();
      return;
    }
    res.writeHead(200, { ...headers, 'content-length': body.length, ...(gzip ? { 'content-encoding': 'gzip' } : {}) });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    if (state.mbps === Infinity) {
      res.end(body);
      return;
    }
    // 16 kB pieces in turn on one link, so parallel files share it.
    const CHUNK = 16_384;
    for (let i = 0; i < body.length; i += CHUNK) {
      const piece = body.subarray(i, i + CHUNK);
      const now = performance.now();
      free = Math.max(free, now) + (piece.length * 8) / (state.mbps * 1000);
      await sleep(free - now);
      if (res.destroyed) return;
      res.write(piece);
    }
    res.end();
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  const at = server.address().port;
  return {
    state,
    port: at,
    url: `http://127.0.0.1:${at}${BASE}`,
    stop: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}
