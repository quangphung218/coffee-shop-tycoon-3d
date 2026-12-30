/*
 * The kill switch (#193): the sw.js of a build made with the Service Worker
 * off (SERVICE_WORKER in vite.config.ts, docs/deploy.md). A browser that has
 * a worker of the game asks for sw.js at the next visit, gets this one, and it
 * takes over at once, deletes the game's caches and unregisters itself. It
 * has no fetch handler, so every file comes from the network again. Open
 * pages are not reloaded: they show "Có hàng mới về" as for any new build.
 */
const PREFIX = 'cst3d-';

self.addEventListener('install', () => self.skipWaiting());

// "Nhận hàng" of an open page. Chrome sometimes leaves this worker waiting when it
// arrives right after the first worker was installed, and a reload then hung.
self.addEventListener('message', (e) => {
  if (e.data?.type === 'SKIP_WAITING') e.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      const names = (await caches.keys()).filter((n) => n.startsWith(PREFIX));
      await Promise.all(names.map((n) => caches.delete(n)));
      await self.registration.unregister();
    })(),
  );
});
