/// <reference lib="webworker" />

import { clientsClaim } from 'workbox-core';
import { precacheAndRoute, cleanupOutdatedCaches } from 'workbox-precaching';
import { registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';
import { DB_NAME, DB_VERSION, upgradeFrameReadDb } from './storage/dbSchema';

declare let self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<{ url: string; revision: string | null }>;
};

const SHARED_INBOX_STORE = 'sharedInbox';

self.skipWaiting();
clientsClaim();

cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);

// Lazy-cache streamed audiobook mood loops on first play for offline listening
registerRoute(
  ({ url }) => url.pathname.includes('/audio/') && url.pathname.endsWith('.mp3'),
  new CacheFirst({
    cacheName: 'frameread-audio-loops',
  }),
);

function openFrameReadDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      upgradeFrameReadDb(request.result);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function saveSharedFileToDb(file: File): Promise<string> {
  const db = await openFrameReadDb();
  const id = `share-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  const item = {
    id,
    fileName: file.name || 'shared-book.epub',
    mimeType: file.type || 'application/octet-stream',
    size: file.size,
    lastModified: file.lastModified || Date.now(),
    blob: file,
    receivedAt: Date.now(),
  };

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(SHARED_INBOX_STORE, 'readwrite');
    tx.objectStore(SHARED_INBOX_STORE).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  return id;
}

// Offline Web Share Target handler: POST /share-target (supports root and subpath deployments)
self.addEventListener('fetch', (event: FetchEvent) => {
  const url = new URL(event.request.url);
  if (event.request.method === 'POST' && url.pathname.endsWith('/share-target')) {
    event.respondWith(
      (async () => {
        const scopeBase = self.registration?.scope || `${url.origin}/`;
        try {
          const formData = await event.request.formData();
          const candidates = [
            ...formData.getAll('book'),
            ...formData.getAll('file'),
            ...formData.getAll('files'),
          ];

          let storedId: string | null = null;
          for (const entry of candidates) {
            if (entry instanceof File && entry.size > 0) {
              storedId = await saveSharedFileToDb(entry);
            }
          }

          const redirectTarget = new URL(scopeBase);
          redirectTarget.searchParams.set('shared', storedId ?? '1');
          return Response.redirect(redirectTarget.toString(), 303);
        } catch {
          const redirectTarget = new URL(scopeBase);
          redirectTarget.searchParams.set('shared', 'error');
          return Response.redirect(redirectTarget.toString(), 303);
        }
      })(),
    );
  }
});
