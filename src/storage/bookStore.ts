import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  AppSettings,
  AudiobookPreferences,
  BookFileRecord,
  BookRecord,
  BookStoryBibleRecord,
  DictionaryEntry,
  HighlightRecord,
  LinkedFolderRecord,
  PinnedSceneRecord,
  SavedWordRecord,
  SharedFileInboxItem,
  StoryEntityRecord,
} from '../types';

export const DB_NAME = 'frameread-db';
export const DB_VERSION = 2;

interface StoredSettingsRecord extends AppSettings {
  id: 'app-settings';
}

interface FrameReadDB extends DBSchema {
  books: {
    key: string;
    value: BookRecord;
    indexes: {
      'by-signature': string;
      'by-lastOpenedAt': number;
    };
  };
  bookFiles: {
    key: string;
    value: BookFileRecord;
  };
  highlights: {
    key: string;
    value: HighlightRecord;
    indexes: {
      'by-bookId': string;
    };
  };
  savedWords: {
    key: string;
    value: SavedWordRecord;
    indexes: {
      'by-bookId': string;
    };
  };
  pinnedScenes: {
    key: string;
    value: PinnedSceneRecord;
    indexes: {
      'by-bookId': string;
    };
  };
  dictionaryCache: {
    key: string;
    value: DictionaryEntry;
  };
  handles: {
    key: string;
    value: LinkedFolderRecord;
  };
  sharedInbox: {
    key: string;
    value: SharedFileInboxItem;
  };
  settings: {
    key: string;
    value: StoredSettingsRecord;
  };
  storyBibles: {
    key: string;
    value: BookStoryBibleRecord;
  };
  storyEntities: {
    key: string;
    value: StoryEntityRecord;
    indexes: {
      'by-bookId': string;
    };
  };
}

export const DEFAULT_AUDIOBOOK_PREFS: AudiobookPreferences = {
  gender: 'female',
  rate: 1.0,
  musicVolume: 0.35,
  musicMode: 'auto',
  preferredEngine: 'cloud',
  cloudVoiceId: '',
  deviceVoiceUri: '',
};

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'paper',
  typography: {
    fontFamily: 'serif',
    fontSize: 19,
    lineHeight: 1.72,
    columnWidth: 68,
  },
  pdfDarkInvert: true,
  xrayEnabled: true,
  pollinationsApiKey: '',
  promptProvider: 'gemini',
  promptApiKey: '',
  starterSeeded: false,
  audiobook: { ...DEFAULT_AUDIOBOOK_PREFS },
};

let dbPromise: Promise<IDBPDatabase<FrameReadDB>> | null = null;

export function getDb(): Promise<IDBPDatabase<FrameReadDB>> {
  if (!dbPromise) {
    dbPromise = openDB<FrameReadDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('books')) {
          const books = db.createObjectStore('books', { keyPath: 'id' });
          books.createIndex('by-signature', 'signature', { unique: false });
          books.createIndex('by-lastOpenedAt', 'lastOpenedAt', { unique: false });
        }
        if (!db.objectStoreNames.contains('bookFiles')) {
          db.createObjectStore('bookFiles', { keyPath: 'bookId' });
        }
        if (!db.objectStoreNames.contains('highlights')) {
          const highlights = db.createObjectStore('highlights', { keyPath: 'id' });
          highlights.createIndex('by-bookId', 'bookId', { unique: false });
        }
        if (!db.objectStoreNames.contains('savedWords')) {
          const words = db.createObjectStore('savedWords', { keyPath: 'id' });
          words.createIndex('by-bookId', 'bookId', { unique: false });
        }
        if (!db.objectStoreNames.contains('pinnedScenes')) {
          const scenes = db.createObjectStore('pinnedScenes', { keyPath: 'id' });
          scenes.createIndex('by-bookId', 'bookId', { unique: false });
        }
        if (!db.objectStoreNames.contains('dictionaryCache')) {
          db.createObjectStore('dictionaryCache', { keyPath: 'lookupWord' });
        }
        if (!db.objectStoreNames.contains('handles')) {
          db.createObjectStore('handles', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('sharedInbox')) {
          db.createObjectStore('sharedInbox', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('storyBibles')) {
          db.createObjectStore('storyBibles', { keyPath: 'bookId' });
        }
        if (!db.objectStoreNames.contains('storyEntities')) {
          const entities = db.createObjectStore('storyEntities', { keyPath: 'id' });
          entities.createIndex('by-bookId', 'bookId', { unique: false });
        }
      },
    });
  }
  return dbPromise;
}

// ---- Books ----

export async function listBooks(): Promise<BookRecord[]> {
  const db = await getDb();
  const books = await db.getAll('books');
  return books.sort((a, b) => {
    const aTime = a.lastOpenedAt ?? a.addedAt;
    const bTime = b.lastOpenedAt ?? b.addedAt;
    return bTime - aTime;
  });
}

export async function getBook(bookId: string): Promise<BookRecord | undefined> {
  const db = await getDb();
  return db.get('books', bookId);
}

export async function findBookBySignature(signature: string): Promise<BookRecord | undefined> {
  const db = await getDb();
  return db.getFromIndex('books', 'by-signature', signature);
}

export async function saveBookWithBlob(book: BookRecord, blob: Blob): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['books', 'bookFiles'], 'readwrite');
  await Promise.all([
    tx.objectStore('books').put(book),
    tx.objectStore('bookFiles').put({ bookId: book.id, blob }),
    tx.done,
  ]);
}

export async function getBookBlob(bookId: string): Promise<Blob | null> {
  const db = await getDb();
  const record = await db.get('bookFiles', bookId);
  return record?.blob ?? null;
}

export async function updateBookProgress(
  bookId: string,
  patch: Partial<Pick<BookRecord, 'cfi' | 'pageNumber' | 'totalPages' | 'percentage' | 'lastOpenedAt'>>,
): Promise<BookRecord | null> {
  const db = await getDb();
  const existing = await db.get('books', bookId);
  if (!existing) return null;
  const updated: BookRecord = {
    ...existing,
    ...patch,
    lastOpenedAt: patch.lastOpenedAt ?? Date.now(),
  };
  await db.put('books', updated);
  return updated;
}

export async function deleteBook(bookId: string): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(
    ['books', 'bookFiles', 'highlights', 'savedWords', 'pinnedScenes', 'storyBibles', 'storyEntities'],
    'readwrite',
  );
  await tx.objectStore('books').delete(bookId);
  await tx.objectStore('bookFiles').delete(bookId);
  await tx.objectStore('storyBibles').delete(bookId);

  for (const storeName of ['highlights', 'savedWords', 'pinnedScenes', 'storyEntities'] as const) {
    const idx = tx.objectStore(storeName).index('by-bookId');
    let cursor = await idx.openCursor(bookId);
    while (cursor) {
      await cursor.delete();
      cursor = await cursor.continue();
    }
  }
  await tx.done;
}

// ---- Story Bible & Entities ----

export async function getStoryBible(bookId: string): Promise<BookStoryBibleRecord | undefined> {
  const db = await getDb();
  return db.get('storyBibles', bookId);
}

export async function saveStoryBible(record: BookStoryBibleRecord): Promise<void> {
  const db = await getDb();
  await db.put('storyBibles', record);
}

export async function listStoryEntities(bookId: string): Promise<StoryEntityRecord[]> {
  const db = await getDb();
  const items = await db.getAllFromIndex('storyEntities', 'by-bookId', bookId);
  return items.sort((a, b) => a.firstSeenChapter - b.firstSeenChapter || a.canonicalName.localeCompare(b.canonicalName));
}

export async function saveStoryEntity(entity: StoryEntityRecord): Promise<void> {
  const db = await getDb();
  await db.put('storyEntities', entity);
}

export async function saveStoryEntitiesBulk(entities: StoryEntityRecord[]): Promise<void> {
  if (entities.length === 0) return;
  const db = await getDb();
  const tx = db.transaction('storyEntities', 'readwrite');
  for (const entity of entities) {
    await tx.objectStore('storyEntities').put(entity);
  }
  await tx.done;
}

// ---- Highlights ----

export async function listHighlights(bookId: string): Promise<HighlightRecord[]> {
  const db = await getDb();
  const items = await db.getAllFromIndex('highlights', 'by-bookId', bookId);
  return items.sort((a, b) => b.createdAt - a.createdAt);
}

export async function saveHighlight(highlight: HighlightRecord): Promise<void> {
  const db = await getDb();
  await db.put('highlights', highlight);
}

export async function deleteHighlight(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('highlights', id);
}

// ---- Saved Words (Glossary) ----

export async function listSavedWords(bookId: string): Promise<SavedWordRecord[]> {
  const db = await getDb();
  const items = await db.getAllFromIndex('savedWords', 'by-bookId', bookId);
  return items.sort((a, b) => b.savedAt - a.savedAt);
}

export async function saveWord(record: SavedWordRecord): Promise<void> {
  const db = await getDb();
  await db.put('savedWords', record);
}

export async function deleteSavedWord(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('savedWords', id);
}

// ---- Pinned Scenes (Story Board) ----

export async function listPinnedScenes(bookId: string): Promise<PinnedSceneRecord[]> {
  const db = await getDb();
  const items = await db.getAllFromIndex('pinnedScenes', 'by-bookId', bookId);
  return items.sort((a, b) => b.createdAt - a.createdAt);
}

export async function savePinnedScene(scene: PinnedSceneRecord): Promise<void> {
  const db = await getDb();
  await db.put('pinnedScenes', scene);
}

export async function deletePinnedScene(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('pinnedScenes', id);
}

// ---- Dictionary Cache ----

export async function getCachedDictionaryEntry(lookupWord: string): Promise<DictionaryEntry | undefined> {
  const db = await getDb();
  return db.get('dictionaryCache', lookupWord.toLowerCase());
}

export async function putCachedDictionaryEntry(entry: DictionaryEntry): Promise<void> {
  const db = await getDb();
  await db.put('dictionaryCache', {
    ...entry,
    lookupWord: entry.lookupWord.toLowerCase(),
  });
}

// ---- Linked Folder Handle ----

export async function getLinkedFolder(): Promise<LinkedFolderRecord | undefined> {
  const db = await getDb();
  return db.get('handles', 'linked-books-folder');
}

export async function saveLinkedFolder(handle: FileSystemDirectoryHandle): Promise<LinkedFolderRecord> {
  const db = await getDb();
  const record: LinkedFolderRecord = {
    id: 'linked-books-folder',
    name: handle.name || 'Books Folder',
    handle,
    linkedAt: Date.now(),
    lastSyncedAt: Date.now(),
  };
  await db.put('handles', record);
  return record;
}

export async function touchLinkedFolderSync(): Promise<void> {
  const db = await getDb();
  const existing = await db.get('handles', 'linked-books-folder');
  if (!existing) return;
  await db.put('handles', { ...existing, lastSyncedAt: Date.now() });
}

export async function clearLinkedFolder(): Promise<void> {
  const db = await getDb();
  await db.delete('handles', 'linked-books-folder');
}

// ---- Shared Inbox (from Service Worker /share-target) ----

export async function listSharedInbox(): Promise<SharedFileInboxItem[]> {
  const db = await getDb();
  const items = await db.getAll('sharedInbox');
  return items.sort((a, b) => a.receivedAt - b.receivedAt);
}

export async function removeSharedInboxItem(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('sharedInbox', id);
}

// ---- Settings ----

export const THEME_CACHE_KEY = 'fr_theme';

export function readCachedTheme(): AppSettings['theme'] {
  try {
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(THEME_CACHE_KEY) : null;
    if (saved === 'paper' || saved === 'sepia' || saved === 'obsidian') return saved;
    const attr = typeof document !== 'undefined' ? document.documentElement.getAttribute('data-theme') : null;
    if (attr === 'paper' || attr === 'sepia' || attr === 'obsidian') return attr;
  } catch {
    // Ignore storage access errors
  }
  return 'paper';
}

export function writeCachedTheme(theme: AppSettings['theme']): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(THEME_CACHE_KEY, theme);
    }
  } catch {
    // Ignore storage access errors
  }
}

export async function getSettings(): Promise<AppSettings> {
  const db = await getDb();
  const saved = await db.get('settings', 'app-settings');
  if (!saved) {
    return {
      ...DEFAULT_SETTINGS,
      theme: readCachedTheme(),
      typography: { ...DEFAULT_SETTINGS.typography },
      audiobook: { ...DEFAULT_AUDIOBOOK_PREFS },
    };
  }
  const resolvedTheme = saved.theme ?? DEFAULT_SETTINGS.theme;
  writeCachedTheme(resolvedTheme);
  return {
    theme: resolvedTheme,
    typography: {
      ...DEFAULT_SETTINGS.typography,
      ...(saved.typography ?? {}),
    },
    pdfDarkInvert: saved.pdfDarkInvert ?? DEFAULT_SETTINGS.pdfDarkInvert,
    xrayEnabled: saved.xrayEnabled ?? DEFAULT_SETTINGS.xrayEnabled,
    pollinationsApiKey: saved.pollinationsApiKey ?? '',
    promptProvider: saved.promptProvider ?? DEFAULT_SETTINGS.promptProvider,
    promptApiKey: saved.promptApiKey ?? '',
    starterSeeded: saved.starterSeeded ?? false,
    audiobook: {
      ...DEFAULT_AUDIOBOOK_PREFS,
      ...(saved.audiobook ?? {}),
    },
  };
}

export async function getArtworkCacheStats(): Promise<{ portraitCount: number; totalBytes: number }> {
  const db = await getDb();
  const entities = await db.getAll('storyEntities');
  let portraitCount = 0;
  let totalBytes = 0;
  for (const ent of entities) {
    if (ent.imageBlob) {
      portraitCount += 1;
      totalBytes += ent.imageBlob.size;
    }
  }
  return { portraitCount, totalBytes };
}

export async function clearGeneratedArtworkCache(): Promise<number> {
  const db = await getDb();
  const tx = db.transaction('storyEntities', 'readwrite');
  const all = await tx.store.getAll();
  let cleared = 0;
  for (const ent of all) {
    if (ent.imageBlob) {
      cleared += 1;
      await tx.store.put({
        ...ent,
        imageBlob: null,
        imageStatus: 'idle',
      });
    }
  }
  await tx.done;
  return cleared;
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  writeCachedTheme(settings.theme);
  const db = await getDb();
  await db.put('settings', {
    id: 'app-settings',
    ...settings,
  });
}

// ---- Backup Export & Import (Highlights, Saved Words, Story Board) ----

interface SerializedPinnedScene extends Omit<PinnedSceneRecord, 'imageBlob'> {
  imageDataUrl: string | null;
}

export interface FrameReadBackupPayload {
  version: 1;
  exportedAt: number;
  highlights: HighlightRecord[];
  savedWords: SavedWordRecord[];
  pinnedScenes: SerializedPinnedScene[];
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function dataUrlToBlob(dataUrl: string): Promise<Blob | null> {
  try {
    const res = await fetch(dataUrl);
    return await res.blob();
  } catch {
    return null;
  }
}

export async function exportReaderBackup(): Promise<FrameReadBackupPayload> {
  const db = await getDb();
  const [highlights, savedWords, rawScenes] = await Promise.all([
    db.getAll('highlights'),
    db.getAll('savedWords'),
    db.getAll('pinnedScenes'),
  ]);

  const pinnedScenes: SerializedPinnedScene[] = await Promise.all(
    rawScenes.map(async ({ imageBlob, ...rest }) => ({
      ...rest,
      imageDataUrl: imageBlob ? await blobToDataUrl(imageBlob) : null,
    })),
  );

  return {
    version: 1,
    exportedAt: Date.now(),
    highlights,
    savedWords,
    pinnedScenes,
  };
}

export async function importReaderBackup(payload: FrameReadBackupPayload): Promise<{
  highlights: number;
  savedWords: number;
  pinnedScenes: number;
}> {
  if (!payload || payload.version !== 1) {
    throw new Error('Unrecognized FrameRead backup file.');
  }

  const db = await getDb();
  const highlights = Array.isArray(payload.highlights) ? payload.highlights : [];
  const savedWords = Array.isArray(payload.savedWords) ? payload.savedWords : [];
  const serializedScenes = Array.isArray(payload.pinnedScenes) ? payload.pinnedScenes : [];

  const scenesToStore: PinnedSceneRecord[] = await Promise.all(
    serializedScenes.map(async ({ imageDataUrl, ...rest }) => ({
      ...rest,
      imageBlob: imageDataUrl ? await dataUrlToBlob(imageDataUrl) : null,
    })),
  );

  const tx = db.transaction(['highlights', 'savedWords', 'pinnedScenes'], 'readwrite');
  for (const hl of highlights) {
    if (hl?.id && hl?.bookId) await tx.objectStore('highlights').put(hl);
  }
  for (const w of savedWords) {
    if (w?.id && w?.bookId) await tx.objectStore('savedWords').put(w);
  }
  for (const s of scenesToStore) {
    if (s?.id && s?.bookId) await tx.objectStore('pinnedScenes').put(s);
  }
  await tx.done;

  return {
    highlights: highlights.length,
    savedWords: savedWords.length,
    pinnedScenes: scenesToStore.length,
  };
}
