/// <reference lib="webworker" />

import { clientsClaim } from 'workbox-core';
import { precacheAndRoute, cleanupOutdatedCaches } from 'workbox-precaching';
import { registerRoute } from 'workbox-routing';
import { CacheFirst, StaleWhileRevalidate } from 'workbox-strategies';

declare let self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<{ url: string; revision: string | null }>;
};

const DB_NAME = 'frameread-db';
const DB_VERSION = 2;
const SHARED_INBOX_STORE = 'sharedInbox';

self.skipWaiting();
clientsClaim();

cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);

// Cache Google Fonts stylesheets and font files for crisp offline typography
registerRoute(
  ({ url }) => url.origin === 'https://fonts.googleapis.com',
  new StaleWhileRevalidate({
    cacheName: 'frameread-google-fonts-css',
  }),
);

registerRoute(
  ({ url }) => url.origin === 'https://fonts.gstatic.com',
  new CacheFirst({
    cacheName: 'frameread-google-fonts-webfonts',
  }),
);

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
      const db = request.result;
      const storeNames = [
        'books',
        'bookFiles',
        'highlights',
        'savedWords',
        'pinnedScenes',
        'dictionaryCache',
        'handles',
        'sharedInbox',
        'settings',
        'storyBibles',
        'storyEntities',
      ];
      const keyPaths: Record<string, string> = {
        books: 'id',
        bookFiles: 'bookId',
        highlights: 'id',
        savedWords: 'id',
        pinnedScenes: 'id',
        dictionaryCache: 'lookupWord',
        handles: 'id',
        sharedInbox: 'id',
        settings: 'id',
        storyBibles: 'bookId',
        storyEntities: 'id',
      };
      for (const name of storeNames) {
        if (!db.objectStoreNames.contains(name)) {
          const store = db.createObjectStore(name, { keyPath: keyPaths[name] });
          if (name === 'books') {
            store.createIndex('by-signature', 'signature', { unique: false });
            store.createIndex('by-lastOpenedAt', 'lastOpenedAt', { unique: false });
          } else if (
            name === 'highlights' ||
            name === 'savedWords' ||
            name === 'pinnedScenes' ||
            name === 'storyEntities'
          ) {
            store.createIndex('by-bookId', 'bookId', { unique: false });
          }
        }
      }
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
