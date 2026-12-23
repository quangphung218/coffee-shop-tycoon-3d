// @vitest-environment node
// #193: dist/sw.js. The build step on a real `vite build`, and the worker's
// rules in a stand-in for its global scope. `npm run sw` runs the same worker
// in a real Chrome.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { precacheList, readPrecache, workerSource, writeServiceWorker, type PrecacheFile } from '../../scripts/lib/service-worker.mjs';

const load = <T>(name: string): Promise<T> => import(/* @vite-ignore */ name) as Promise<T>;
const fs = await load<{
  cpSync(from: string, to: string, o: { recursive: boolean }): void;
  existsSync(path: string): boolean;
  mkdtempSync(prefix: string): string;
  readdirSync(path: string): string[];
  readFileSync(path: string, encoding: 'utf8'): string;
  rmSync(path: string, o: { recursive: boolean; force: boolean }): void;
  writeFileSync(path: string, text: string): void;
}>('node:fs');
const { tmpdir } = await load<{ tmpdir(): string }>('node:os');
const { spawnSync } = await load<{ spawnSync(cmd: string, args: string[], o: object): { status: number; stdout: string; stderr: string } }>('node:child_process');
const proc = (globalThis as unknown as { process: { env: Record<string, string | undefined>; execPath: string } }).process;

const tmp = fs.mkdtempSync(`${tmpdir()}/cst-sw-test-`);
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

const vite = (out: string, env: Record<string, string> = {}) =>
  spawnSync(proc.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', out, '--emptyOutDir', '--logLevel', 'error'], { encoding: 'utf8', env: { ...proc.env, NODE_ENV: 'production', ...env } });
const checkDist = (dir: string) => spawnSync(proc.execPath, ['scripts/check-dist.mjs', `${dir}/index.html`], { encoding: 'utf8' });

describe('dist/sw.js of a real build', () => {
  const dist = `${tmp}/dist`;
  let source = '';
  let files: PrecacheFile[] = [];
  beforeAll(() => {
    // Named, so the test holds while SERVICE_WORKER is 'off' in vite.config.ts (docs/deploy.md).
    const r = vite(dist, { CST_SW: 'on' });
    expect(r.status, r.stderr).toBe(0);
    source = fs.readFileSync(`${dist}/sw.js`, 'utf8');
    files = readPrecache(source)!;
  });

  it('precaches the page and every file in assets/ and icons3d/, the English chunk included', () => {
    const names = files.map(([f]) => f);
    expect(names).toContain('');
    for (const dir of ['assets', 'icons3d']) for (const f of fs.readdirSync(`${dist}/${dir}`)) expect(names).toContain(`${dir}/${f}`);
    for (const chunk of ['en', 'confetti', 'weekCard', 'three', 'game', 'scene']) expect(names.some((f) => new RegExp(`^assets/${chunk}-[\\w-]+\\.js$`).test(f)), chunk).toBe(true);
    expect(names).toContain('manifest.webmanifest');
    expect(names).not.toContain('sw.js');
    expect(source).not.toMatch(/__CST_CACHE__|CST_FILES/);
    expect(source).toMatch(/^const CACHE = 'cst3d-[0-9a-f]{12}';$/m);
  });

  it("the page's CSP lets the worker in", () => {
    expect(fs.readFileSync(`${dist}/index.html`, 'utf8')).toContain("worker-src 'self'");
  });

  it('check-dist.mjs (part of npm run check) passes, and fails when the list and the build differ', () => {
    expect(checkDist(dist).status).toBe(0);
    const copy = (name: string): string => {
      fs.cpSync(dist, `${tmp}/${name}`, { recursive: true });
      return `${tmp}/${name}`;
    };
    // A chunk, and a file outside assets/ and icons3d/.
    for (const [i, name] of [/^assets\/en-/, /^manifest/].entries()) {
      const gone = files.find(([f]) => name.test(f))!;
      const missing = copy(`missing${i}`);
      fs.writeFileSync(`${missing}/sw.js`, source.replace(`${JSON.stringify(gone)},`, '').replace(`,${JSON.stringify(gone)}]`, ']'));
      expect(checkDist(missing)).toMatchObject({ status: 1, stderr: expect.stringContaining(`does not precache ${gone[0]}`) });
    }
    const added = copy('added');
    fs.writeFileSync(`${added}/assets/late-abc.js`, '1');
    expect(checkDist(added)).toMatchObject({ status: 1, stderr: expect.stringContaining('assets/late-abc.js') });
    const changed = copy('changed');
    fs.writeFileSync(`${changed}/index.html`, `${fs.readFileSync(`${changed}/index.html`, 'utf8')}\n`);
    expect(checkDist(changed)).toMatchObject({ status: 1, stderr: expect.stringContaining('old hash for index.html') });
    const none = copy('none');
    fs.rmSync(`${none}/sw.js`, { recursive: false, force: true });
    expect(checkDist(none).status).toBe(1);
  });

  it('CST_SW=off builds the kill switch, and check-dist.mjs says so', () => {
    const off = `${tmp}/off`;
    const r = vite(off, { CST_SW: 'off' });
    expect(r.status, r.stderr).toBe(0);
    const kill = fs.readFileSync(`${off}/sw.js`, 'utf8');
    expect(kill).toContain('registration.unregister()');
    expect(readPrecache(kill)).toBeNull();
    const check = checkDist(off);
    expect(check.status, check.stderr).toBe(0);
    expect(check.stdout).toContain('KILL SWITCH');
  });
});

describe('the cache name', () => {
  const template = fs.readFileSync('src/sw/sw.js', 'utf8');
  const name = (src: string): string => /^const CACHE = '(.*)';$/m.exec(src)![1]!;

  it('changes with any file and with the worker itself, so no two builds share a cache', () => {
    const a = name(workerSource(template, [['', 'sha256-a']]));
    expect(name(workerSource(template, [['', 'sha256-a']]))).toBe(a);
    expect(name(workerSource(template, [['', 'sha256-b']]))).not.toBe(a);
    expect(name(workerSource(`${template}\n// changed`, [['', 'sha256-a']]))).not.toBe(a);
  });

  it('refuses a template that lost a placeholder', () => {
    expect(() => workerSource('const FILES = [];', [])).toThrow(/placeholder/);
  });
});

/* ---- the worker's rules ---- */

const SCOPE = 'https://game.test/shop/';
type Listener = (e: Record<string, unknown>) => void;

/** CacheStorage as the worker uses it, on a Map: names in creation order, as in browsers. */
class FakeCaches {
  readonly all = new Map<string, Map<string, Response>>();
  failPut = false;
  keys = async (): Promise<string[]> => [...this.all.keys()];
  delete = async (name: string): Promise<boolean> => this.all.delete(name);
  open = async (name: string) => {
    if (!this.all.has(name)) this.all.set(name, new Map());
    const store = this.all.get(name)!;
    return {
      put: async (url: string, res: Response) => {
        if (this.failPut) throw new Error('QuotaExceededError');
        store.set(url, res);
      },
      match: async (url: string) => store.get(url)?.clone(),
      keys: async () => [...store.keys()],
    };
  };
  match = async (url: string): Promise<Response | undefined> => {
    for (const store of this.all.values()) if (store.has(url)) return store.get(url)!.clone();
    return undefined;
  };
}

interface Worker {
  /** Fires an event; resolves once its waitUntil and respondWith settle, with what respondWith got (undefined: left to the browser). */
  fire(type: string, props?: Record<string, unknown>): Promise<unknown>;
  scope: { skipWaiting: ReturnType<typeof vi.fn>; claim: ReturnType<typeof vi.fn>; unregister: ReturnType<typeof vi.fn> };
  cache: string;
}

function run(source: string, caches: FakeCaches, fetch: (url: string | Request, init?: RequestInit) => Promise<Response>, windows: { id: string }[] = []): Worker {
  const listeners = new Map<string, Listener>();
  const scope = { skipWaiting: vi.fn(async () => undefined), claim: vi.fn(async () => undefined), unregister: vi.fn(async () => true) };
  const self = {
    addEventListener: (type: string, fn: Listener) => listeners.set(type, fn),
    skipWaiting: scope.skipWaiting,
    clients: { claim: scope.claim, matchAll: async () => windows },
    registration: { scope: SCOPE, unregister: scope.unregister },
  };
  new Function('self', 'caches', 'fetch', source)(self, caches, fetch);
  return {
    scope,
    cache: /^const CACHE = '(.*)';$/m.exec(source)?.[1] ?? '',
    async fire(type, props = {}) {
      let waited: unknown;
      let response: unknown;
      listeners.get(type)?.({ ...props, waitUntil: (p: unknown) => (waited = p), respondWith: (p: unknown) => (response = p) });
      await waited;
      return response;
    },
  };
}

describe('src/sw/sw.js', () => {
  const template = fs.readFileSync('src/sw/sw.js', 'utf8');
  const FILES: PrecacheFile[] = [['', 'sha256-page'], ['assets/index-1.js', 'sha256-main'], ['icons3d/atlas@1x.webp', 'sha256-atlas']];
  const source = workerSource(template, FILES);
  const network = () => vi.fn(async (url: string | Request, _init?: RequestInit) => new Response(`net:${typeof url === 'string' ? url : url.url}`));
  const get = (path: string, init: { method?: string; mode?: string } = {}) => ({ request: { method: 'GET', mode: 'no-cors', url: new URL(path, SCOPE).href, ...init } });
  const sha256 = async (s: string): Promise<string> => `sha256-${btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))))}`;
  const text = async (r: unknown): Promise<string> => (await (r as Promise<Response>)).text();

  it('install downloads every file, checks each against its hash and skips the HTTP cache for names without a hash', async () => {
    const caches = new FakeCaches();
    const fetch = network();
    const w = run(source, caches, fetch);
    await w.fire('install');
    expect([...caches.all.get(w.cache)!.keys()]).toEqual([SCOPE, `${SCOPE}assets/index-1.js`, `${SCOPE}icons3d/atlas@1x.webp`]);
    expect(new Map(fetch.mock.calls.map(([, init]) => [init!.integrity, init!.cache]))).toEqual(new Map([['sha256-page', 'reload'], ['sha256-main', 'default'], ['sha256-atlas', 'reload']]));
    expect(w.scope.skipWaiting).not.toHaveBeenCalled();
  });

  it.each([
    ['a file fails its hash or the network drops', (url: string) => (url.endsWith('.webp') ? Promise.reject(new TypeError('integrity')) : Promise.resolve(new Response('x'))), false],
    ['a file answers 404', (url: string) => Promise.resolve(new Response('x', { status: url.endsWith('.webp') ? 404 : 200 })), false],
    ['the storage is full', () => Promise.resolve(new Response('x')), true],
  ])('install fails whole and leaves no cache when %s', async (_why, answer, failPut) => {
    const caches = new FakeCaches();
    await caches.open('cst3d-old');
    caches.failPut = failPut;
    const w = run(source, caches, (url) => answer(url as string));
    await expect(w.fire('install')).rejects.toThrow();
    expect(await caches.keys()).toEqual(['cst3d-old']);
  });

  it('copies a hashed file an older build holds instead of downloading it, never one without a hash', async () => {
    const source = workerSource(template, [FILES[0]!, ['assets/index-1.js', await sha256('old:assets/index-1.js')], FILES[2]!]);
    const caches = new FakeCaches();
    const old = await caches.open('cst3d-old');
    for (const f of ['assets/index-1.js', 'icons3d/atlas@1x.webp']) await old.put(SCOPE + f, new Response(`old:${f}`));
    const fetch = network();
    const w = run(source, caches, fetch);
    await w.fire('install');
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([SCOPE, `${SCOPE}icons3d/atlas@1x.webp`]);
    expect(await caches.all.get(w.cache)!.get(`${SCOPE}assets/index-1.js`)!.text()).toBe('old:assets/index-1.js');
  });

  it('downloads a hashed file again when the copy an older build holds is damaged', async () => {
    const source = workerSource(template, [FILES[0]!, ['assets/index-1.js', await sha256('the real chunk')], FILES[2]!]);
    const caches = new FakeCaches();
    await (await caches.open('cst3d-old')).put(`${SCOPE}assets/index-1.js`, new Response('damaged'));
    const w = run(source, caches, network());
    await w.fire('install');
    expect(await caches.all.get(w.cache)!.get(`${SCOPE}assets/index-1.js`)!.text()).toBe(`net:${SCOPE}assets/index-1.js`);
  });

  it('activate claims the pages and deletes older caches only when no window is open', async () => {
    for (const open of [[], [{ id: 'a' }]]) {
      const caches = new FakeCaches();
      for (const n of ['other-app', 'cst3d-old']) await caches.open(n);
      const w = run(source, caches, network(), open);
      await w.fire('install');
      await w.fire('activate');
      expect(w.scope.claim).toHaveBeenCalledOnce();
      expect(await caches.keys()).toEqual(open.length === 0 ? ['other-app', w.cache] : ['other-app', 'cst3d-old', w.cache]);
    }
  });

  it('CLEAN deletes older caches for the only open page of this build, and never a newer one', async () => {
    const entry = `${SCOPE}assets/index-1.js`;
    const after = async (data: object, windows: { id: string }[]): Promise<string[]> => {
      const caches = new FakeCaches();
      await caches.open('cst3d-old');
      const w = run(source, caches, network(), windows);
      await w.fire('install');
      await caches.open('cst3d-newer');
      await w.fire('message', { data, source: { id: 'a' } });
      return (await caches.keys()).map((n) => (n === w.cache ? 'own' : n));
    };
    expect(await after({ type: 'CLEAN', entry }, [{ id: 'a' }])).toEqual(['own', 'cst3d-newer']);
    // Another tab may still run the old build.
    expect(await after({ type: 'CLEAN', entry }, [{ id: 'a' }, { id: 'b' }])).toEqual(['cst3d-old', 'own', 'cst3d-newer']);
    // The page itself runs another build.
    expect(await after({ type: 'CLEAN', entry: `${SCOPE}assets/index-0.js` }, [{ id: 'a' }])).toEqual(['cst3d-old', 'own', 'cst3d-newer']);
  });

  it('CLEAN deletes older caches once every open page runs this build', async () => {
    const caches = new FakeCaches();
    await caches.open('cst3d-old');
    const w = run(source, caches, network(), [{ id: 'a' }, { id: 'b' }]);
    await w.fire('install');
    const data = { type: 'CLEAN', entry: `${SCOPE}assets/index-1.js` };
    await w.fire('message', { data, source: { id: 'a' } });
    await w.fire('message', { data: { ...data, entry: `${SCOPE}assets/index-0.js` }, source: { id: 'b' } });
    expect(await caches.keys()).toEqual(['cst3d-old', w.cache]);
    await w.fire('message', { data, source: { id: 'b' } });
    expect(await caches.keys()).toEqual([w.cache]);
  });

  it('takes over only when the page asks (SKIP_WAITING)', async () => {
    const w = run(source, new FakeCaches(), network());
    await w.fire('message', { data: null });
    expect(w.scope.skipWaiting).not.toHaveBeenCalled();
    await w.fire('message', { data: { type: 'SKIP_WAITING' } });
    expect(w.scope.skipWaiting).toHaveBeenCalledOnce();
  });

  describe('fetch', () => {
    const ready = async () => {
      const caches = new FakeCaches();
      const old = await caches.open('cst3d-old');
      await old.put(`${SCOPE}assets/confetti-0.js`, new Response('old confetti'));
      await old.put(`${SCOPE}icons3d/tiers.json`, new Response('old tiers'));
      const fetch = network();
      const w = run(source, caches, fetch);
      await w.fire('install');
      fetch.mockClear();
      return { w, fetch };
    };

    it('serves the page and the files of the build from the cache, whatever the query', async () => {
      const { w, fetch } = await ready();
      for (const path of ['', 'index.html', '?utm_source=x']) expect(await text(await w.fire('fetch', get(path, { mode: 'navigate' })))).toBe(`net:${SCOPE}`);
      expect(await text(await w.fire('fetch', get('icons3d/atlas@1x.webp')))).toBe(`net:${SCOPE}icons3d/atlas@1x.webp`);
      expect(fetch).not.toHaveBeenCalled();
    });

    it("finds an older tab's chunk in the older cache, and asks the network for one no cache holds", async () => {
      const { w, fetch } = await ready();
      expect(await text(await w.fire('fetch', get('assets/confetti-0.js')))).toBe('old confetti');
      expect(fetch).not.toHaveBeenCalled();
      expect(await text(await w.fire('fetch', get('assets/unknown-9.js')))).toContain('net:');
    });

    it('leaves the rest to the browser: HEAD (is the site up?), other pages, other origins, unlisted files', async () => {
      const { w } = await ready();
      expect(await w.fire('fetch', get('', { method: 'HEAD' }))).toBeUndefined();
      expect(await w.fire('fetch', get('icons3d/index.html', { mode: 'navigate' }))).toBeUndefined();
      expect(await w.fire('fetch', get('https://gc.zgo.at/count.js'))).toBeUndefined();
      // Not in this build: an old copy without a hash in its name must not come back.
      expect(await w.fire('fetch', get('icons3d/tiers.json'))).toBeUndefined();
    });
  });
});

describe('src/sw/kill.js', () => {
  it("takes over at once, deletes the game's caches only, unregisters, and answers no request", async () => {
    const dir = fs.mkdtempSync(`${tmp}/kill-`);
    writeServiceWorker(dir, false);
    const caches = new FakeCaches();
    for (const n of ['cst3d-a', 'other-app', 'cst3d-b']) await caches.open(n);
    const w = run(fs.readFileSync(`${dir}/sw.js`, 'utf8'), caches, vi.fn());
    await w.fire('install');
    expect(w.scope.skipWaiting).toHaveBeenCalledOnce();
    await w.fire('activate');
    expect(await caches.keys()).toEqual(['other-app']);
    expect(w.scope.unregister).toHaveBeenCalledOnce();
    expect(await w.fire('fetch', { request: { method: 'GET', mode: 'navigate', url: SCOPE } })).toBeUndefined();
    // Left waiting by the browser, it still lets "Tải lại" in.
    await w.fire('message', { data: { type: 'SKIP_WAITING' } });
    expect(w.scope.skipWaiting).toHaveBeenCalledTimes(2);
  });

  it('the worker writes its list from the folder, with the page as the address players open', () => {
    const dir = fs.mkdtempSync(`${tmp}/list-`);
    fs.writeFileSync(`${dir}/index.html`, '<!doctype html>');
    fs.writeFileSync(`${dir}/og.jpg`, 'x');
    writeServiceWorker(dir, true);
    expect(precacheList(dir).map(([f]) => f)).toEqual(['']);
    expect(readPrecache(fs.readFileSync(`${dir}/sw.js`, 'utf8'))!.map(([f]) => f)).toEqual(['']);
  });
});
