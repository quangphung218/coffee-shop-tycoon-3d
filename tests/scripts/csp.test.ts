// Node environment: vite.config.ts pulls in vite, whose esbuild refuses jsdom.
import { describe, expect, it } from 'vitest';
import { GOATCOUNTER_ENDPOINT, GOATCOUNTER_SCRIPT } from '../../src/ui/analytics';
import { contentSecurityPolicy, withCsp } from '../../vite.config';

const FS_MODULE = 'node:fs';
const fs = (await import(/* @vite-ignore */ FS_MODULE)) as { readFileSync(path: string, encoding: 'utf8'): string };

/** Directive name → its sources. */
function directives(csp: string): Map<string, string[]> {
  return new Map(
    csp.split(';').map((d) => {
      const [name = '', ...sources] = d.trim().split(/\s+/);
      return [name, sources];
    }),
  );
}

async function sha256(text: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return `'sha256-${btoa(String.fromCharCode(...digest))}'`;
}

/** index.html as `vite build` leaves it before the CSP step: lists filled, module script built. */
function builtLike(): string {
  return fs
    .readFileSync('index.html', 'utf8')
    .replace('/*CST_ASSETS*/ { boot: [], scene: [], game: [], en: [], fonts: [] }', '{"boot":[["assets/index-x.js",1000]],"scene":[]}')
    .replace('/*CST_BOOT*/ {}', '{"vi":{"opening":"Đang mở quán…","tips":["Mẹo: một"]},"en":{"opening":"Opening the shop…","tips":["Tip: one"]}}')
    .replace('<script type="module" src="/src/main.ts"></script>', '<script type="module" crossorigin src="./assets/index-x.js"></script>');
}

describe('Content-Security-Policy of the built page (#93)', () => {
  it('allows the inline boot script by the hash of its final text, and no other inline script', async () => {
    const html = builtLike();
    const boot = /<script>([\s\S]*?)<\/script>/.exec(html)![1]!;
    const script = directives(await contentSecurityPolicy(html)).get('script-src')!;
    expect(script).toContain(await sha256(boot));
    expect(script).not.toContain(await sha256(fs.readFileSync('index.html', 'utf8').match(/<script>([\s\S]*?)<\/script>/)![1]!));
    expect(script).not.toContain("'unsafe-inline'");
    expect(script).not.toContain("'unsafe-eval'");
    expect(script.filter((s) => s.startsWith("'sha256-"))).toHaveLength(1);
  });

  it('lets in only the game, the pinned GoatCounter script and its endpoint', async () => {
    const d = directives(await contentSecurityPolicy(builtLike()));
    const counter = new URL(GOATCOUNTER_ENDPOINT).origin;
    expect(d.get('default-src')).toEqual(["'self'"]);
    expect(d.get('script-src')).toContain(new URL(GOATCOUNTER_SCRIPT).origin);
    expect(d.get('script-src')!.filter((s) => !s.startsWith("'sha256-"))).toEqual(["'self'", 'https://gc.zgo.at']);
    expect(d.get('connect-src')).toEqual(["'self'", counter]);
    expect(d.get('img-src')).toEqual(["'self'", 'data:', 'blob:', counter]);
    expect(d.get('font-src')).toEqual(["'self'"]);
    expect(d.get('object-src')).toEqual(["'none'"]);
    expect(d.get('worker-src')).toEqual(["'self'"]); // ./sw.js (#193)
    expect(d.get('base-uri')).toEqual(["'self'"]);
    for (const [name, sources] of d) expect(sources, name).not.toContain('*');
  });

  it('puts the <meta> right after the charset, ahead of every script and stylesheet', async () => {
    const out = await withCsp(builtLike());
    const meta = out.indexOf('<meta http-equiv="Content-Security-Policy"');
    expect(meta).toBeGreaterThan(out.indexOf('<meta charset="UTF-8" />'));
    expect(out.indexOf('<meta charset="UTF-8" />')).toBeGreaterThan(out.indexOf('<head>'));
    expect(meta).toBeLessThan(out.indexOf('<script'));
    expect(meta).toBeLessThan(out.indexOf('<style'));
    expect(out.match(/Content-Security-Policy/g)).toHaveLength(1);
    // The hash still matches once the meta is in (the boot script text is untouched).
    const boot = /<script>([\s\S]*?)<\/script>/.exec(out)![1]!;
    expect(out).toContain(await sha256(boot));
  });

  it('a changed boot script gets a new hash, so a stale policy cannot ship', async () => {
    const a = await contentSecurityPolicy(builtLike());
    const b = await contentSecurityPolicy(builtLike().replace('Mẹo: một', 'Mẹo: khác'));
    expect(a).not.toBe(b);
  });
});
