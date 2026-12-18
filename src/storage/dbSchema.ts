export const DB_NAME = 'frameread-db';
export const DB_VERSION = 2;

export interface StoreSchemaDef {
  name: string;
  keyPath: string;
  indexes?: Array<{ name: string; keyPath: string; unique?: boolean }>;
}

export const DB_STORE_SCHEMAS: ReadonlyArray<StoreSchemaDef> = [
  {
    name: 'books',
    keyPath: 'id',
    indexes: [
      { name: 'by-signature', keyPath: 'signature', unique: false },
      { name: 'by-lastOpenedAt', keyPath: 'lastOpenedAt', unique: false },
    ],
  },
  { name: 'bookFiles', keyPath: 'bookId' },
  {
    name: 'highlights',
    keyPath: 'id',
    indexes: [{ name: 'by-bookId', keyPath: 'bookId', unique: false }],
  },
  {
    name: 'savedWords',
    keyPath: 'id',
    indexes: [{ name: 'by-bookId', keyPath: 'bookId', unique: false }],
  },
  {
    name: 'pinnedScenes',
    keyPath: 'id',
    indexes: [{ name: 'by-bookId', keyPath: 'bookId', unique: false }],
  },
  { name: 'dictionaryCache', keyPath: 'lookupWord' },
  { name: 'handles', keyPath: 'id' },
  { name: 'sharedInbox', keyPath: 'id' },
  { name: 'settings', keyPath: 'id' },
  { name: 'storyBibles', keyPath: 'bookId' },
  {
    name: 'storyEntities',
    keyPath: 'id',
    indexes: [{ name: 'by-bookId', keyPath: 'bookId', unique: false }],
  },
];

/**
 * Shared IndexedDB upgrade routine used by both the main thread (`bookStore.ts`)
 * and the Service Worker (`sw.ts`) so both always agree on stores and indexes.
 */
export function upgradeFrameReadDb(db: {
  objectStoreNames: DOMStringList;
  createObjectStore: (
    name: string,
    options?: IDBObjectStoreParameters,
  ) => { createIndex: (name: string, keyPath: string, options?: IDBIndexParameters) => unknown };
}): void {
  for (const schema of DB_STORE_SCHEMAS) {
    if (!db.objectStoreNames.contains(schema.name)) {
      const store = db.createObjectStore(schema.name, { keyPath: schema.keyPath });
      if (schema.indexes) {
        for (const idx of schema.indexes) {
          store.createIndex(idx.name, idx.keyPath, { unique: idx.unique ?? false });
        }
      }
    }
  }
}
