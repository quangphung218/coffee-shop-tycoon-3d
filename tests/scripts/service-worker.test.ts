// @vitest-environment node
// #193: dist/sw.js. The build step on a real `vite build`, and the worker's
// rules in a stand-in for its global scope. `npm run sw` runs the same worker
// in a real Chrome.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { NOTES_VERSIONS, precacheList, readPrecache, workerSource, writeServiceWorker, type PrecacheFile } from '../../scripts/lib/service-worker.mjs';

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

  it('carries the player notes, which are in no chunk of the game (#265)', () => {
    const notes = JSON.parse(fs.readFileSync('src/data/player-notes.json', 'utf8')) as { version: string; vi: string[] }[];
    expect(source).toContain(`const NOTES = ${JSON.stringify(notes.slice(0, NOTES_VERSIONS))};`);
    const chunks = files.map(([f]) => f).filter((f) => f.endsWith('.js'));
    expect(chunks.length).toBeGreaterThan(3);
    for (const f of chunks) expect(fs.readFileSync(`${dist}/${f}`, 'utf8'), f).not.toContain(notes.at(-1)!.vi[0]);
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
    // The Blender chair (#266).
    const plain = copy('plain');
    fs.rmSync(`${plain}/${files.find(([f]) => f.endsWith('.glb'))![0]}`, { recursive: false, force: true });
    expect(checkDist(plain)).toMatchObject({ status: 1, stderr: expect.stringContaining('expected one .glb file') });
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

/** A stored answer as browsers give it: a new one each time, not a clone(), whose body.cancel() waits for the stored one. */
const fresh = async (res: Response): Promise<Response> => new Response(await res.clone().arrayBuffer(), res);

/** CacheStorage as the worker uses it, on a Map: names in creation order, as in browsers. */
class FakeCaches {
  readonly all = new Map<string, Map<string, Response>>();
  /** False: a put throws, as with no room left. */
  room = (_url: string): boolean => true;
  keys = async (): Promise<string[]> => [...this.all.keys()];
  delete = async (name: string): Promise<boolean> => this.all.delete(name);
  open = async (name: string) => {
    if (!this.all.has(name)) this.all.set(name, new Map());
    const store = this.all.get(name)!;
    return {
      put: async (url: string, res: Response) => {
        if (!this.room(url)) throw new DOMException('Quota exceeded.', 'QuotaExceededError');
        store.set(url, res);
      },
      match: async (url: string) => (store.has(url) ? fresh(store.get(url)!) : undefined),
      delete: async (url: string) => store.delete(url),
      keys: async () => [...store.keys()],
    };
  };
  match = async (url: string, o: { cacheName?: string } = {}): Promise<Response | undefined> => {
    for (const [name, store] of this.all) if (store.has(url) && (o.cacheName ?? name) === name) return fresh(store.get(url)!);
    return undefined;
  };
}

interface Worker {
  /** Fires an event; resolves once its waitUntil and respondWith settle, with what respondWith got (undefined: left to the browser). */
  fire(type: string, props?: Record<string, unknown>): Promise<unknown>;
  scope: { skipWaiting: ReturnType<typeof vi.fn>; claim: ReturnType<typeof vi.fn>; unregister: ReturnType<typeof vi.fn> };
  registration: { installing: object | null; waiting: object | null };
  /** self.serviceWorker: what registration.waiting is while this worker waits. */
  me: object;
  cache: string;
}

/** Firefox has no self.serviceWorker. */
let knowsItself = true;
afterEach(() => void (knowsItself = true));

function run(source: string, caches: FakeCaches, fetch: (url: string | Request, init?: RequestInit) => Promise<Response>, windows: { id: string }[] = []): Worker {
  const listeners = new Map<string, Listener>();
  const scope = { skipWaiting: vi.fn(async () => undefined), claim: vi.fn(async () => undefined), unregister: vi.fn(async () => true) };
  const me = {};
  const registration = { scope: SCOPE, unregister: scope.unregister, installing: null, waiting: null };
  const self = {
    addEventListener: (type: string, fn: Listener) => listeners.set(type, fn),
    skipWaiting: scope.skipWaiting,
    clients: { claim: scope.claim, matchAll: async () => windows },
    registration,
    ...(knowsItself ? { serviceWorker: me } : {}),
  };
  new Function('self', 'caches', 'fetch', source)(self, caches, fetch);
  return {
    scope,
    me,
    registration,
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
    expect([...caches.all.get(w.cache)!.keys()]).toEqual([`${SCOPE}assets/index-1.js`, `${SCOPE}icons3d/atlas@1x.webp`, SCOPE]);
    expect(new Map(fetch.mock.calls.map(([, init]) => [init!.integrity, init!.cache]))).toEqual(new Map([['sha256-page', 'reload'], ['sha256-main', 'default'], ['sha256-atlas', 'reload']]));
    expect(w.scope.skipWaiting).not.toHaveBeenCalled();
  });

  it.each([
    ['a file fails its hash or the network drops', (url: string) => (url.endsWith('.webp') ? Promise.reject(new TypeError('integrity')) : Promise.resolve(new Response('x')))],
    ['a file answers 404', (url: string) => Promise.resolve(new Response('x', { status: url.endsWith('.webp') ? 404 : 200 }))],
  ])('install fails whole and leaves no cache when %s', async (_why, answer) => {
    // With room or without: the page must not hear of a build that did not arrive.
    for (const room of [true, false]) {
      const caches = new FakeCaches();
      await caches.open('cst3d-old');
      caches.room = () => room;
      const w = run(source, caches, (url) => answer(url as string));
      await expect(w.fire('install')).rejects.toThrow();
      expect(await caches.keys()).toEqual(['cst3d-old']);
    }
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
    // Page b still runs another build, whatever page a says again.
    await w.fire('message', { data, source: { id: 'a' } });
    expect(await caches.keys()).toEqual(['cst3d-old', w.cache]);
    await w.fire('message', { data, source: { id: 'b' } });
    expect(await caches.keys()).toEqual([w.cache]);
  });

  it('tells a page the notes of the last ten versions (NOTES)', async () => {
    const notes = Array.from({ length: 12 }, (_, i) => ({ version: `0.${20 - i}.0`, vi: [`v${i}`], en: [`e${i}`] }));
    const w = run(workerSource(template, FILES, notes), new FakeCaches(), network());
    const port = { postMessage: vi.fn() };
    await w.fire('message', { data: { type: 'NOTES' }, ports: [port] });
    expect(port.postMessage).toHaveBeenCalledExactlyOnceWith(notes.slice(0, 10));
    // Other notes make another cache name: the worker is another one.
    expect(w.cache).not.toBe(run(source, new FakeCaches(), network()).cache);
  });

  it('says whether it opens with no network: only with its whole build in its cache (KEPT)', async () => {
    const caches = new FakeCaches();
    const w = run(source, caches, network());
    const kept = async (): Promise<unknown> => {
      const port = { postMessage: vi.fn() };
      await w.fire('message', { data: { type: 'KEPT' }, ports: [port] });
      expect(port.postMessage).toHaveBeenCalledOnce();
      return port.postMessage.mock.calls[0]![0];
    };
    expect(await kept()).toBe(false);
    await w.fire('install');
    expect(await kept()).toBe(true);
    // Cut short: the page goes in last.
    caches.all.get(w.cache)!.delete(SCOPE);
    expect(await kept()).toBe(false);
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

  describe('with no room for a second cache (#235)', () => {
    const ENTRY = `${SCOPE}assets/index-1.js`;
    const clean = (id: string, waits = false) => ({ data: { type: 'CLEAN', entry: ENTRY, ran: true, waits }, source: { id } });
    const offline = (): Promise<Response> => Promise.reject(new TypeError('Failed to fetch'));
    const OLD: [string, string][] = [['', 'old page'], ['assets/index-0.js', 'old main'], ['icons3d/atlas@1x.webp', 'old atlas']];
    /** An older build in its cache, and this one installed and active without one. */
    const cramped = async (windows: { id: string }[] = []) => {
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const caches = new FakeCaches();
      const old = await caches.open('cst3d-old');
      for (const [f, body] of OLD) await old.put(SCOPE + f, new Response(body));
      caches.room = () => false;
      const fetch = network();
      const w = run(source, caches, fetch, windows);
      await w.fire('install');
      await w.fire('activate');
      fetch.mockClear();
      return { caches, fetch, w };
    };
    afterEach(() => vi.restoreAllMocks());

    it('installs all the same, so the page offers it, and keeps the older cache whole', async () => {
      const { caches } = await cramped();
      expect(await caches.keys()).toEqual(['cst3d-old']);
      expect(caches.all.get('cst3d-old')!.size).toBe(OLD.length);
    });

    it('fails the install when even the half-written cache cannot be removed', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const caches = new FakeCaches();
      caches.room = () => false;
      const w = run(source, caches, network());
      const del = caches.delete;
      caches.delete = async (n) => (caches.all.has(n) ? Promise.reject(new Error('disk')) : del(n));
      await expect(w.fire('install')).rejects.toThrow('disk');
    });

    it('opens the new build from the network, and makes no empty cache by answering', async () => {
      const { caches, w, fetch } = await cramped();
      expect(await text(await w.fire('fetch', get('', { mode: 'navigate' })))).toBe(`net:${SCOPE}`);
      // Asked of the site itself: the HTTP cache may hold the page without its chunks.
      expect(fetch.mock.calls.at(-1)![1]).toEqual({ cache: 'no-cache' });
      expect(await text(await w.fire('fetch', get('assets/index-1.js')))).toBe(`net:${ENTRY}`);
      expect(await text(await w.fire('fetch', get('icons3d/atlas@1x.webp')))).toBe(`net:${SCOPE}icons3d/atlas@1x.webp`);
      expect(await caches.keys()).toEqual(['cst3d-old']);
    });

    it.each([
      ['the network is down', offline],
      ['the site is down', async () => new Response('busy', { status: 503 })],
      ['the site answers 404', async () => new Response('404', { status: 404 })],
    ])('opens the older build when %s', async (_why, answer) => {
      const { w, fetch } = await cramped();
      fetch.mockImplementation(answer);
      expect(await text(await w.fire('fetch', get('', { mode: 'navigate' })))).toBe('old page');
      expect(await text(await w.fire('fetch', get('assets/index-0.js')))).toBe('old main');
      expect(await text(await w.fire('fetch', get('icons3d/atlas@1x.webp')))).toBe('old atlas');
    });

    it('knows a page of its own build, but not one an older cache served with the same main chunk', async () => {
      const { caches, w } = await cramped();
      const runs = async (entry: string): Promise<unknown> => {
        const port = { postMessage: vi.fn() };
        await w.fire('message', { data: { type: 'RUNS', entry }, ports: [port] });
        return port.postMessage.mock.calls[0]![0];
      };
      expect(await runs(ENTRY)).toBe(true);
      expect(await runs(`${SCOPE}assets/index-0.js`)).toBe(false);
      caches.room = () => true;
      await (await caches.open('cst3d-old')).put(ENTRY, new Response('main'));
      expect(await runs(ENTRY)).toBe(false);
    });

    it('leaves no answer of a cache unread: Chrome keeps the space of a deleted cache until it is', async () => {
      const { caches, w } = await cramped([{ id: 'a' }]);
      caches.room = () => true;
      const got: Response[] = [];
      const match = caches.match;
      caches.match = async (url, o) => {
        const res = await match(url, o);
        if (res) got.push(res);
        return res;
      };
      await w.fire('message', { data: { type: 'RUNS', entry: `${SCOPE}assets/index-0.js` }, ports: [] });
      await w.fire('message', clean('a'));
      await w.fire('message', clean('a'));
      expect(got.length).toBeGreaterThan(1);
      expect(got.every((r) => r.bodyUsed)).toBe(true);
    });

    it('of two older builds, opens the newer one', async () => {
      const { caches, w, fetch } = await cramped();
      caches.room = () => true;
      await (await caches.open('cst3d-old2')).put(SCOPE, new Response('old2 page'));
      fetch.mockImplementation(offline);
      expect(await text(await w.fire('fetch', get('', { mode: 'navigate' })))).toBe('old2 page');
    });

    it('a file no cache holds is still a network error offline', async () => {
      const { w, fetch } = await cramped();
      fetch.mockImplementation(offline);
      expect(((await w.fire('fetch', get('assets/unknown-9.js'))) as Response).type).toBe('error');
    });

    it('once its page runs, the older cache makes room for the new one: an older build never opens a newer save', async () => {
      const { caches, w, fetch } = await cramped([{ id: 'a' }]);
      // Room for one build, not for two.
      caches.room = () => !caches.all.has('cst3d-old');
      await w.fire('message', clean('a'));
      expect(await caches.keys()).toEqual([w.cache]);
      expect(caches.all.get(w.cache)!.size).toBe(FILES.length);
      fetch.mockClear();
      fetch.mockImplementation(offline);
      expect(await text(await w.fire('fetch', get('', { mode: 'navigate' })))).toBe(`net:${SCOPE}`);
      await w.fire('message', clean('a'));
      expect(fetch).not.toHaveBeenCalled();
    });

    it('with no room even then: no cache, the network goes on, and the next start tries again', async () => {
      const { caches, w } = await cramped([{ id: 'a' }]);
      await w.fire('message', clean('a'));
      expect(await caches.keys()).toEqual([]);
      expect(await text(await w.fire('fetch', get('', { mode: 'navigate' })))).toBe(`net:${SCOPE}`);
      caches.room = () => true;
      await w.fire('message', clean('a'));
      expect(await caches.keys()).toEqual([w.cache]);
    });

    it('the older build stays whole while the page has not shown that it runs', async () => {
      for (const windows of [[{ id: 'a' }], [{ id: 'a' }, { id: 'b' }]]) {
        const { caches, w, fetch } = await cramped(windows);
        caches.room = () => true;
        const msg = clean('a');
        await w.fire('message', { ...msg, data: { ...msg.data, ran: false } });
        // Of the older build itself: opened offline, or in a tab from before.
        await w.fire('message', { ...msg, data: { ...msg.data, entry: `${SCOPE}assets/index-0.js` } });
        expect(caches.all.get('cst3d-old')!.size).toBe(OLD.length);
        fetch.mockImplementation(offline);
        expect(await text(await w.fire('fetch', get('', { mode: 'navigate' })))).toBe('old page');
      }
    });

    describe.each([['', true], [' in a browser with no self.serviceWorker (Firefox)', false]])('once a newer page has run, the older build never opens on its saves%s', (_, knows) => {
      beforeEach(() => void (knowsItself = knows));

      const opens = async (w: Worker): Promise<string> => {
        const res = (await w.fire('fetch', get('', { mode: 'navigate' }))) as Response;
        return res.type === 'error' ? 'nothing' : res.text();
      };

      it('when a file of the new build does not arrive', async () => {
        const { caches, w, fetch } = await cramped([{ id: 'a' }]);
        caches.room = () => true;
        fetch.mockImplementation(offline);
        await w.fire('message', clean('a'));
        expect(await opens(w)).toBe('nothing');
      });

      it('when the browser stops the worker during the download', async () => {
        const { caches, w, fetch } = await cramped([{ id: 'a' }]);
        caches.room = () => true;
        fetch.mockImplementation(() => new Promise(() => undefined));
        void w.fire('message', clean('a'));
        await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
        fetch.mockImplementation(offline);
        expect(await opens(run(source, caches, fetch))).toBe('nothing');
      });

      it('when a tab of the older build is open: that tab still finds its chunks', async () => {
        const { caches, w, fetch } = await cramped([{ id: 'a' }, { id: 'b' }]);
        caches.room = () => true;
        await w.fire('message', clean('a'));
        fetch.mockImplementation(offline);
        expect(await opens(w)).toBe('nothing');
        expect(await text(await w.fire('fetch', get('assets/index-0.js')))).toBe('old main');
      });

      it.each([1, 2])('when the page came from the network, a deploy ahead of this worker, with %i open', async (n) => {
        const { caches, w, fetch } = await cramped([{ id: 'a' }, { id: 'b' }].slice(0, n));
        const msg = { ...clean('a'), data: { type: 'CLEAN', entry: `${SCOPE}assets/index-2.js`, ran: true } };
        await w.fire('message', { ...msg, data: { ...msg.data, ran: false } });
        expect(caches.all.get('cst3d-old')!.size).toBe(OLD.length);
        await w.fire('message', msg);
        fetch.mockImplementation(offline);
        expect(await opens(w)).toBe('nothing');
        // Alone, it makes room for the build on its way; else the other tab keeps its chunks.
        expect(await caches.keys()).toEqual(n === 1 ? [] : ['cst3d-old']);
      });

      it('and a build that waits keeps itself once its own page has run', async () => {
        const { caches, w, fetch } = await cramped([{ id: 'a' }]);
        caches.room = () => true;
        w.registration.waiting = w.me;
        await w.fire('message', clean('a', true));
        expect(await caches.keys()).toEqual([w.cache]);
        fetch.mockImplementation(offline);
        expect(await opens(w)).toBe(`net:${SCOPE}`);
      });
    });

    it('two pages that start together download it once', async () => {
      const { caches, w, fetch } = await cramped([{ id: 'a' }]);
      caches.room = () => true;
      await Promise.all([w.fire('message', clean('a')), w.fire('message', clean('a'))]);
      expect(fetch).toHaveBeenCalledTimes(FILES.length);
      expect(await caches.keys()).toEqual([w.cache]);
    });

    it('writes one file at a time, so none is still being written when a failed cache is deleted', async () => {
      const caches = new FakeCaches();
      let writing = 0;
      let most = 0;
      const open = caches.open;
      caches.open = async (name) => {
        const cache = await open(name);
        return {
          ...cache,
          put: async (url: string, res: Response) => {
            most = Math.max(most, ++writing);
            await new Promise((r) => setTimeout(r));
            await cache.put(url, res);
            writing--;
          },
        };
      };
      await run(source, caches, network()).fire('install');
      expect(most).toBe(1);
    });

    it('a cache cut short, as when the browser stops the worker, is not taken for the build', async () => {
      const { caches, w, fetch } = await cramped([{ id: 'a' }]);
      // As left by a worker stopped before the last file.
      caches.room = () => true;
      await (await caches.open(w.cache)).put(ENTRY, new Response('main'));
      fetch.mockImplementation(offline);
      const msg = clean('a');
      await w.fire('message', { ...msg, data: { ...msg.data, ran: false } });
      expect(await caches.keys()).toEqual(['cst3d-old', w.cache]);
      expect(await text(await w.fire('fetch', get('', { mode: 'navigate' })))).toBe('old page');
    });

    it.each(['installing', 'waiting'] as const)('leaves the cache of a newer build alone while it is %s', async (state) => {
      const { caches, w, fetch } = await cramped([{ id: 'a' }]);
      caches.room = () => true;
      const newer = await caches.open('cst3d-newer');
      // One that installs has no page yet; one that waits is whole.
      await newer.put(`${SCOPE}assets/index-9.js`, new Response('new main'));
      if (state === 'waiting') await newer.put(SCOPE, new Response('new page'));
      const files = caches.all.get('cst3d-newer')!.size;
      w.registration[state] = {};
      await w.fire('message', clean('a'));
      expect(await caches.keys()).toEqual(['cst3d-old', 'cst3d-newer']);
      expect(caches.all.get('cst3d-newer')!.size).toBe(files);
      // Nor a download of a build about to be replaced.
      expect(fetch).not.toHaveBeenCalled();
    });

    it('does not write its cache after that of a newer build found during the download', async () => {
      const { caches, w, fetch } = await cramped([{ id: 'a' }]);
      caches.room = () => true;
      const net = fetch.getMockImplementation()!;
      fetch.mockImplementation((url, init) => {
        w.registration.installing = {};
        return net(url, init);
      });
      await w.fire('message', clean('a'));
      expect(await caches.keys()).toEqual([]);
    });

    it('a whole build keeps its cache when a page skips it for the network (a hard reload)', async () => {
      const caches = new FakeCaches();
      const w = run(source, caches, network(), [{ id: 'a' }]);
      await w.fire('install');
      await w.fire('message', { data: { type: 'CLEAN', entry: `${SCOPE}assets/index-2.js`, ran: true }, source: { id: 'a' } });
      expect(caches.all.get(w.cache)!.size).toBe(FILES.length);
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
