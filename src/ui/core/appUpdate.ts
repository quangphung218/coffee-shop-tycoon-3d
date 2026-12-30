/**
 * The page's side of the Service Worker (#193, src/sw/sw.js): registers it,
 * says when a newer build is ready, and moves to it when the player asks.
 * Nothing here reloads the page by itself. Part of the main chunk.
 */

/** Relative to the page, so it holds under any sub-path; its scope is the folder it is in. */
export const WORKER_URL = './sw.js';
/** An open tab asks for a new build this often, ms (a visit asks by itself). */
export const CHECK_EVERY_MS = 60 * 60_000;
/** The new worker did not take over in this long after the player's click: reload anyway, ms. */
export const TAKE_OVER_MS = 3000;
/** A worker that does not say in this long whether the page runs its build (an older one, the kill switch) is a newer build, ms. */
export const ASK_MS = 1000;
/** "Nhận hàng" waits this long at most to know that the newer build would open (#265), ms. */
export const REACH_MS = 3000;

/**
 * navigator.serviceWorker, or undefined where the page may not use it: reading
 * it throws a SecurityError in an iframe with `sandbox` and no allow-same-origin.
 */
export function workerContainer(nav: Pick<Navigator, 'serviceWorker'> = navigator): ServiceWorkerContainer | undefined {
  try {
    return nav.serviceWorker;
  } catch {
    return undefined;
  }
}

export interface UpdateHost {
  /** workerContainer(); undefined where the browser has none (http, some private windows, a sandboxed iframe). */
  container: ServiceWorkerContainer | undefined;
  doc: Pick<Document, 'hidden' | 'addEventListener'>;
  /** URL of the main chunk, which tells the worker what build this page runs. */
  entry: string;
  /** The 3D scene came up and the game is in: this build runs, so the worker may give up an older one for it (#235). */
  ran(): boolean;
  reload(): void;
  /** Whether the site answers for the page; stops asking at `signal`. */
  online(signal: AbortSignal): Promise<boolean>;
  /** A newer build is ready; called again for each later one. */
  onReady(): void;
}

export interface AppUpdate {
  /** Registers the worker and starts watching. */
  start(): Promise<void>;
  /** The player asked for the new build: lets it take over, then reloads this tab only. */
  apply(): void;
  /**
   * The player holds a save of a newer build and is told to reload the page:
   * asks for that build and lets it take over as soon as it is in, so any
   * reload opens it. Reloads nothing.
   */
  takeLatest(): void;
  /**
   * What the worker of the newer build carries about its versions (#265), as it
   * came; undefined with no answer in ASK_MS (an older worker, the kill switch).
   */
  notes(): Promise<unknown>;
  /** The newer build has its own cache, so it opens with no network (#235); undefined when its worker does not say. */
  kept(): Promise<boolean | undefined>;
  /** A reload would open the newer build: from its cache, or the site answers; false after REACH_MS. */
  reachable(): Promise<boolean>;
  /** A build from the cache failed to load though the site answers: drops the worker, then reloads from the network. */
  recover(): Promise<void>;
}

export function createAppUpdate(host: UpdateHost): AppUpdate {
  const { container } = host;
  let registration: ServiceWorkerRegistration | undefined;
  /** This page runs a build a worker already served or replaces: a new controller is then an update, not the first install. */
  let hadWorker = false;
  let applying = false;
  let takingLatest = false;
  let reloaded = false;
  let lastCheck = 0;

  function reloadOnce(): void {
    if (reloaded) return;
    reloaded = true;
    host.reload();
  }

  /**
   * Says that a newer build is ready, unless the page already runs the build of
   * `worker`: one that had no room for its cache opens the page from the network,
   * which may be a deploy ahead of it (#235).
   */
  async function tell(worker: ServiceWorker | null): Promise<void> {
    if ((await ask(worker, { type: 'RUNS', entry: host.entry })) !== true) host.onReady();
    clean(worker);
  }

  /**
   * Tells a worker which build this page runs and whether its scene came up. Every
   * worker of the game hears it: any of them may be the one that opens the next
   * page, and none may then open an older build on the saves of this one (#235).
   */
  const clean = (worker: ServiceWorker | null | undefined): void => worker?.postMessage({ type: 'CLEAN', entry: host.entry, ran: host.ran(), waits: worker === registration?.waiting });

  /** The answer of `worker`, or undefined when none comes in ASK_MS. */
  function ask(worker: ServiceWorker | null | undefined, message: object): Promise<unknown> {
    return new Promise((resolve) => {
      if (!worker) return resolve(undefined);
      const { port1, port2 } = new MessageChannel();
      const done = (answer: unknown): void => {
        clearTimeout(timer);
        port1.close();
        resolve(answer);
      };
      const timer = setTimeout(done, ASK_MS, undefined);
      port1.onmessage = (e) => done(e.data);
      worker.postMessage(message, [port2]);
    });
  }

  /**
   * Follows a worker being installed until it waits. The very first one (nothing active yet) is no update.
   * One that fails ('redundant') did not arrive, e.g. offline: nothing to say. Lack of room does not fail it (#235, sw.js).
   */
  function follow(worker: ServiceWorker | null): void {
    worker?.addEventListener('statechange', () => {
      if (worker.state !== 'installed' || !registration?.active) return;
      void tell(worker);
      if (takingLatest) letIn(worker);
    });
  }

  // No worker waits when another tab let it in: it is in charge then.
  const newest = (): ServiceWorker | null | undefined => registration?.waiting ?? container?.controller;
  async function kept(): Promise<boolean | undefined> {
    const answer = await ask(newest(), { type: 'KEPT' });
    return typeof answer === 'boolean' ? answer : undefined;
  }

  const letIn = (worker: ServiceWorker): void => worker.postMessage({ type: 'SKIP_WAITING' });

  function check(): void {
    lastCheck = Date.now();
    // Offline, or the worker was removed by the kill switch.
    registration?.update().catch(() => undefined);
  }

  return {
    async start() {
      if (!container) return;
      if (registration) {
        // Started again: the scene came up after "Thử lại".
        clean(registration.active);
        clean(registration.waiting);
        return;
      }
      hadWorker = container.controller !== null;
      container.addEventListener('controllerchange', () => {
        if (applying) reloadOnce();
        // Another tab moved to the new build: this one goes on as it is and says so.
        else if (hadWorker) void tell(container.controller);
        // The first worker, which may find the cache of an older build left by "Thử lại".
        else clean(container.controller);
        hadWorker = true;
      });
      try {
        // Undefined under Playwright's serviceWorkers: 'block'.
        registration = (await container.register(WORKER_URL)) as ServiceWorkerRegistration | undefined;
      } catch (err) {
        // The game plays on without it.
        console.warn('Service Worker not registered', err);
      }
      if (!registration) return;
      if (registration.active) hadWorker = true;
      if (registration.waiting && registration.active) {
        void tell(registration.waiting);
        if (takingLatest) letIn(registration.waiting);
      }
      follow(registration.installing);
      registration.addEventListener('updatefound', () => follow(registration!.installing));
      clean(registration.active);
      lastCheck = Date.now();
      setInterval(check, CHECK_EVERY_MS);
      host.doc.addEventListener('visibilitychange', () => {
        if (!host.doc.hidden && Date.now() - lastCheck >= CHECK_EVERY_MS) check();
      });
    },
    apply() {
      if (applying) return;
      applying = true;
      const waiting = registration?.waiting;
      // Already in charge (another tab let it in, or the kill switch): a reload is enough.
      if (!waiting) {
        reloadOnce();
        return;
      }
      letIn(waiting);
      setTimeout(reloadOnce, TAKE_OVER_MS);
    },
    takeLatest() {
      takingLatest = true;
      if (registration?.waiting && registration.active) letIn(registration.waiting);
      check();
    },
    notes: () => ask(newest(), { type: 'NOTES' }),
    kept,
    // Both are asked at once: one after the other took up to ASK_MS + REACH_MS.
    reachable: () =>
      new Promise((resolve) => {
        const stop = new AbortController();
        const end = (yes: boolean): void => {
          clearTimeout(timer);
          stop.abort();
          resolve(yes);
        };
        const timer = setTimeout(end, REACH_MS, false);
        const site = host.online(stop.signal);
        void site.then((yes) => yes && end(true));
        void kept().then((yes) => (yes ? end(true) : site.then(end)));
      }),
    async recover() {
      try {
        if (container?.controller) await (await container.getRegistration())?.unregister();
      } finally {
        reloadOnce();
      }
    },
  };
}
