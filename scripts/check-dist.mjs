// Checks the built page after `vite build` (#93): the CSP <meta> that the
// loadingScreen plugin adds must be in dist/index.html, before any script, and
// every inline script must be allowed by a sha256 hash in script-src. Unit
// tests cover contentSecurityPolicy()/withCsp() on hand-made HTML only, so a
// plugin change that drops the CSP would otherwise pass every test.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const file = process.argv[2] ?? 'dist/index.html';
const html = readFileSync(file, 'utf8');
const fail = (msg) => {
  console.error(`check-dist: ${file}: ${msg}`);
  process.exit(1);
};

const metas = [...html.matchAll(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]*)"/gi)];
if (metas.length !== 1) fail(`expected exactly one Content-Security-Policy <meta>, found ${metas.length}`);
const firstScript = html.search(/<script\b/i);
if (firstScript !== -1 && metas[0].index > firstScript) fail('the CSP <meta> comes after the first <script>');

const scriptSrc = metas[0][1].split(';').map((d) => d.trim()).find((d) => d.startsWith('script-src '));
if (!scriptSrc) fail('CSP has no script-src');
for (const m of html.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)) {
  const hash = `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`;
  if (!scriptSrc.includes(hash)) fail(`inline script is not allowed by script-src (missing ${hash})`);
}
console.log('check-dist: CSP ok');
