import { describe, expect, it } from 'vitest';
import { DB_NAME, DB_STORE_SCHEMAS, DB_VERSION, upgradeFrameReadDb } from '../storage/dbSchema';
import { DEFAULT_SETTINGS } from '../storage/bookStore';

describe('shared IndexedDB schema', () => {
  it('creates all expected object stores and indexes idempotently', () => {
    const createdStores = new Map<string, { keyPath: unknown; indexes: string[] }>();

    const mockDb = {
      objectStoreNames: {
        contains: (name: string) => createdStores.has(name),
      } as unknown as DOMStringList,
      createObjectStore: (name: string, options?: IDBObjectStoreParameters) => {
        const entry = { keyPath: options?.keyPath, indexes: [] as string[] };
        createdStores.set(name, entry);
        return {
          createIndex: (idxName: string) => {
            entry.indexes.push(idxName);
          },
        };
      },
    };

    upgradeFrameReadDb(mockDb);
    upgradeFrameReadDb(mockDb);

    expect(DB_NAME).toBe('frameread-db');
    expect(DB_VERSION).toBe(2);
    expect(createdStores.size).toBe(DB_STORE_SCHEMAS.length);
    expect(createdStores.get('books')?.indexes).toEqual(['by-signature', 'by-lastOpenedAt']);
    expect(createdStores.get('highlights')?.indexes).toEqual(['by-bookId']);
    expect(createdStores.get('savedWords')?.indexes).toEqual(['by-bookId']);
    expect(createdStores.get('pinnedScenes')?.indexes).toEqual(['by-bookId']);
    expect(createdStores.get('storyEntities')?.indexes).toEqual(['by-bookId']);
    expect(createdStores.get('sharedInbox')?.keyPath).toBe('id');
  });
});

describe('reader defaults', () => {
  it('defaults to paginated flow, paper theme, and X-Ray underlines off', () => {
    expect(DEFAULT_SETTINGS.theme).toBe('paper');
    expect(DEFAULT_SETTINGS.xrayEnabled).toBe(false);
    expect(DEFAULT_SETTINGS.typography.readingFlow).toBe('paginated');
  });
});
