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
  reload(): void;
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
   * Follows a worker being installed until it waits. The very first one (nothing active yet) is no update.
   * One that fails ('redundant') did not arrive, e.g. offline: nothing to say. Lack of room does not fail it (#235, sw.js).
   */
  function follow(worker: ServiceWorker | null): void {
    worker?.addEventListener('statechange', () => {
      if (worker.state !== 'installed' || !registration?.active) return;
      host.onReady();
      if (takingLatest) letIn(worker);
    });
  }

  const letIn = (worker: ServiceWorker): void => worker.postMessage({ type: 'SKIP_WAITING' });

  function check(): void {
    lastCheck = Date.now();
    // Offline, or the worker was removed by the kill switch.
    registration?.update().catch(() => undefined);
  }

  return {
    async start() {
      if (!container || registration) return;
      hadWorker = container.controller !== null;
      container.addEventListener('controllerchange', () => {
        if (applying) reloadOnce();
        // Another tab moved to the new build: this one goes on as it is and says so.
        else if (hadWorker) host.onReady();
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
        host.onReady();
        if (takingLatest) letIn(registration.waiting);
      }
      follow(registration.installing);
      registration.addEventListener('updatefound', () => follow(registration!.installing));
      registration.active?.postMessage({ type: 'CLEAN', entry: host.entry });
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
    async recover() {
      try {
        if (container?.controller) await (await container.getRegistration())?.unregister();
      } finally {
        reloadOnce();
      }
    },
  };
}
