import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  findBookBySignature,
  getLinkedFolder,
  listSharedInbox,
  removeSharedInboxItem,
  saveBookWithBlob,
  saveLinkedFolder,
  touchLinkedFolderSync,
} from '../storage/bookStore';
import type {
  BookFormat,
  BookRecord,
  ExtendedDirectoryHandle,
  FolderPermissionState,
  SyncResult,
} from '../types';

export function buildFileSignature(file: { name: string; size: number; lastModified: number }): string {
  return `${file.name.toLowerCase()}::${file.size}::${file.lastModified}`;
}

export function detectBookFormat(fileName: string, mimeType?: string): BookFormat | null {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.epub') || mimeType === 'application/epub+zip') return 'epub';
  if (lower.endsWith('.pdf') || mimeType === 'application/pdf') return 'pdf';
  return null;
}

function cleanTitleFromFilename(fileName: string): string {
  return fileName
    .replace(/\.(epub|pdf)$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function resolveRelativePath(baseDir: string, relative: string): string {
  const stack = baseDir ? baseDir.split('/').filter(Boolean) : [];
  for (const part of relative.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') stack.pop();
    else stack.push(part);
  }
  return stack.join('/');
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function extractEpubMetadata(blob: Blob, fallbackTitle: string): Promise<{
  title: string;
  author: string;
  coverDataUrl: string | null;
}> {
  try {
    const { default: JSZip } = await import('jszip');
    const zip = await JSZip.loadAsync(blob);
    const containerXml = await zip.file('META-INF/container.xml')?.async('string');
    if (!containerXml) {
      return { title: fallbackTitle, author: 'Unknown Author', coverDataUrl: null };
    }

    const parser = new DOMParser();
    const containerDoc = parser.parseFromString(containerXml, 'application/xml');
    const opfPath = containerDoc.querySelector('rootfile')?.getAttribute('full-path');
    if (!opfPath) {
      return { title: fallbackTitle, author: 'Unknown Author', coverDataUrl: null };
    }

    const opfXml = await zip.file(opfPath)?.async('string');
    if (!opfXml) {
      return { title: fallbackTitle, author: 'Unknown Author', coverDataUrl: null };
    }

    const opfDoc = parser.parseFromString(opfXml, 'application/xml');
    const titleNode =
      opfDoc.querySelector('metadata title') ||
      opfDoc.getElementsByTagNameNS('http://purl.org/dc/elements/1.1/', 'title')[0];
    const authorNode =
      opfDoc.querySelector('metadata creator') ||
      opfDoc.getElementsByTagNameNS('http://purl.org/dc/elements/1.1/', 'creator')[0];

    const title = titleNode?.textContent?.trim() || fallbackTitle;
    const author = authorNode?.textContent?.trim() || 'Unknown Author';

    // Locate cover image via EPUB3 properties="cover-image" or EPUB2 <meta name="cover" content="id">
    let coverHref: string | null = null;
    let coverMime = 'image/jpeg';

    const manifestItems = Array.from(opfDoc.querySelectorAll('manifest > item'));
    const epub3Cover = manifestItems.find((item) =>
      (item.getAttribute('properties') || '').split(/\s+/).includes('cover-image'),
    );
    if (epub3Cover) {
      coverHref = epub3Cover.getAttribute('href');
      coverMime = epub3Cover.getAttribute('media-type') || coverMime;
    }

    if (!coverHref) {
      const metaCover = Array.from(opfDoc.querySelectorAll('metadata meta')).find(
        (m) => m.getAttribute('name') === 'cover',
      );
      const coverId = metaCover?.getAttribute('content');
      if (coverId) {
        const item = manifestItems.find((i) => i.getAttribute('id') === coverId);
        if (item) {
          coverHref = item.getAttribute('href');
          coverMime = item.getAttribute('media-type') || coverMime;
        }
      }
    }

    if (!coverHref) {
      const heuristic = manifestItems.find(
        (item) =>
          (item.getAttribute('media-type') || '').startsWith('image/') &&
          /cover/i.test(`${item.getAttribute('id') || ''} ${item.getAttribute('href') || ''}`),
      );
      if (heuristic) {
        coverHref = heuristic.getAttribute('href');
        coverMime = heuristic.getAttribute('media-type') || coverMime;
      }
    }

    let coverDataUrl: string | null = null;
    if (coverHref) {
      const baseDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/')) : '';
      const resolvedPath = resolveRelativePath(baseDir, decodeURIComponent(coverHref));
      const coverFile = zip.file(resolvedPath);
      if (coverFile) {
        const rawBlob = await coverFile.async('blob');
        const coverBlob = rawBlob.type ? rawBlob : new Blob([rawBlob], { type: coverMime });
        coverDataUrl = await blobToDataUrl(coverBlob);
      }
    }

    return { title, author, coverDataUrl };
  } catch {
    return { title: fallbackTitle, author: 'Unknown Author', coverDataUrl: null };
  }
}

async function extractPdfMetadata(blob: Blob, fallbackTitle: string): Promise<{
  title: string;
  author: string;
  totalPages: number | null;
  coverDataUrl: string | null;
}> {
  let doc: PDFDocumentProxy | null = null;
  try {
    const [pdfjsLib, workerMod] = await Promise.all([
      import('pdfjs-dist'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    ]);
    pdfjsLib.GlobalWorkerOptions.workerSrc = workerMod.default;
    const buffer = await blob.arrayBuffer();
    const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
    doc = await loadingTask.promise;

    let title = fallbackTitle;
    let author = 'PDF Document';

    try {
      const meta = await doc.getMetadata();
      const info = meta.info as Record<string, unknown> | undefined;
      if (typeof info?.Title === 'string' && info.Title.trim().length > 0) {
        title = info.Title.trim();
      }
      if (typeof info?.Author === 'string' && info.Author.trim().length > 0) {
        author = info.Author.trim();
      }
    } catch {
      // Ignore missing PDF metadata
    }

    let coverDataUrl: string | null = null;
    try {
      const page = await doc.getPage(1);
      const baseViewport = page.getViewport({ scale: 1 });
      const scale = Math.min(1, 360 / baseViewport.width);
      const viewport = page.getViewport({ scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      const ctx = canvas.getContext('2d');
      if (ctx) {
        await page.render({ canvasContext: ctx, viewport }).promise;
        coverDataUrl = canvas.toDataURL('image/jpeg', 0.78);
      }
    } catch {
      // Skip thumbnail if first page fails to rasterize
    }

    return {
      title,
      author,
      totalPages: doc.numPages,
      coverDataUrl,
    };
  } catch {
    return {
      title: fallbackTitle,
      author: 'PDF Document',
      totalPages: null,
      coverDataUrl: null,
    };
  } finally {
    if (doc) {
      await doc.destroy().catch(() => {});
    }
  }
}

export async function ingestBookFile(
  file: File | { name: string; type: string; size: number; lastModified: number; blob: Blob },
  sourcePath?: string,
): Promise<{ book: BookRecord; isDuplicate: boolean } | null> {
  const format = detectBookFormat(file.name, file.type);
  if (!format) return null;

  const signature = buildFileSignature(file);
  const existing = await findBookBySignature(signature);
  if (existing) {
    return { book: existing, isDuplicate: true };
  }

  const blob: Blob = file instanceof File ? file : file.blob;
  const fallbackTitle = cleanTitleFromFilename(file.name) || 'Untitled Book';

  let title = fallbackTitle;
  let author = 'Unknown Author';
  let coverDataUrl: string | null = null;
  let totalPages: number | null = null;

  if (format === 'epub') {
    const meta = await extractEpubMetadata(blob, fallbackTitle);
    title = meta.title;
    author = meta.author;
    coverDataUrl = meta.coverDataUrl;
  } else {
    const meta = await extractPdfMetadata(blob, fallbackTitle);
    title = meta.title;
    author = meta.author;
    coverDataUrl = meta.coverDataUrl;
    totalPages = meta.totalPages;
  }

  const record: BookRecord = {
    id: `book-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    signature,
    title,
    author,
    format,
    fileName: file.name,
    fileSize: file.size,
    lastModified: file.lastModified || Date.now(),
    coverDataUrl,
    addedAt: Date.now(),
    lastOpenedAt: null,
    cfi: null,
    pageNumber: 1,
    totalPages,
    percentage: 0,
    sourcePath,
  };

  await saveBookWithBlob(record, blob);
  return { book: record, isDuplicate: false };
}

export function isDirectoryPickerSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';
}

export async function checkLinkedFolderPermission(): Promise<{
  state: FolderPermissionState;
  folderName: string | null;
  lastSyncedAt: number | null;
}> {
  if (!isDirectoryPickerSupported()) {
    return { state: 'unsupported', folderName: null, lastSyncedAt: null };
  }

  const record = await getLinkedFolder();
  if (!record) {
    return { state: 'unlinked', folderName: null, lastSyncedAt: null };
  }

  const handle = record.handle as ExtendedDirectoryHandle;
  try {
    const perm = (await handle.queryPermission?.({ mode: 'read' })) ?? 'prompt';
    return {
      state: perm,
      folderName: record.name,
      lastSyncedAt: record.lastSyncedAt,
    };
  } catch {
    return {
      state: 'prompt',
      folderName: record.name,
      lastSyncedAt: record.lastSyncedAt,
    };
  }
}

async function collectFilesRecursively(
  dirHandle: ExtendedDirectoryHandle,
  prefix = '',
  depth = 0,
): Promise<Array<{ file: File; path: string }>> {
  if (depth > 5) return [];
  const results: Array<{ file: File; path: string }> = [];

  for await (const entry of dirHandle.values()) {
    const entryPath = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.kind === 'file') {
      if (detectBookFormat(entry.name)) {
        try {
          const file = await (entry as FileSystemFileHandle).getFile();
          results.push({ file, path: entryPath });
        } catch {
          // Skip unreadable files
        }
      }
    } else if (entry.kind === 'directory' && !entry.name.startsWith('.')) {
      try {
        const nested = await collectFilesRecursively(entry as ExtendedDirectoryHandle, entryPath, depth + 1);
        results.push(...nested);
      } catch {
        // Skip restricted subfolders
      }
    }
  }
  return results;
}

export async function linkBooksFolderAndSync(): Promise<{
  folderName: string;
  syncResult: SyncResult;
}> {
  if (!window.showDirectoryPicker) {
    throw new Error('Folder linking is not supported in this browser. Use Import Files instead.');
  }

  const handle = await window.showDirectoryPicker({
    id: 'frameread-books',
    mode: 'read',
    startIn: 'downloads',
  });

  await saveLinkedFolder(handle);
  const syncResult = await scanDirectoryHandle(handle);
  return { folderName: handle.name || 'Books', syncResult };
}

export async function syncLinkedFolder(requestPermissionIfNeeded: boolean): Promise<{
  permissionState: FolderPermissionState;
  syncResult: SyncResult | null;
}> {
  if (!isDirectoryPickerSupported()) {
    return { permissionState: 'unsupported', syncResult: null };
  }

  const record = await getLinkedFolder();
  if (!record) {
    return { permissionState: 'unlinked', syncResult: null };
  }

  const handle = record.handle as ExtendedDirectoryHandle;
  let perm: PermissionState = (await handle.queryPermission?.({ mode: 'read' })) ?? 'prompt';

  if (perm !== 'granted' && requestPermissionIfNeeded && handle.requestPermission) {
    perm = await handle.requestPermission({ mode: 'read' });
  }

  if (perm !== 'granted') {
    return { permissionState: perm, syncResult: null };
  }

  const syncResult = await scanDirectoryHandle(handle);
  await touchLinkedFolderSync();
  return { permissionState: 'granted', syncResult };
}

async function scanDirectoryHandle(handle: ExtendedDirectoryHandle): Promise<SyncResult> {
  const discovered = await collectFilesRecursively(handle);
  const addedBooks: BookRecord[] = [];
  let skippedDuplicates = 0;

  for (const item of discovered) {
    const ingested = await ingestBookFile(item.file, item.path);
    if (!ingested) continue;
    if (ingested.isDuplicate) {
      skippedDuplicates += 1;
    } else {
      addedBooks.push(ingested.book);
    }
  }

  return {
    addedBooks,
    scannedFiles: discovered.length,
    skippedDuplicates,
  };
}

export async function ingestSelectedFiles(fileList: FileList | File[]): Promise<SyncResult> {
  const files = Array.from(fileList);
  const addedBooks: BookRecord[] = [];
  let skippedDuplicates = 0;

  for (const file of files) {
    const ingested = await ingestBookFile(file);
    if (!ingested) continue;
    if (ingested.isDuplicate) {
      skippedDuplicates += 1;
    } else {
      addedBooks.push(ingested.book);
    }
  }

  return {
    addedBooks,
    scannedFiles: files.length,
    skippedDuplicates,
  };
}

/**
 * Consume pending files written to IndexedDB by the offline /share-target Service Worker.
 */
export async function consumeSharedInbox(): Promise<BookRecord[]> {
  const pending = await listSharedInbox();
  if (pending.length === 0) return [];

  const books: BookRecord[] = [];
  for (const item of pending) {
    try {
      const result = await ingestBookFile({
        name: item.fileName,
        type: item.mimeType,
        size: item.size,
        lastModified: item.lastModified,
        blob: item.blob,
      });
      if (result) {
        books.push(result.book);
      }
    } finally {
      await removeSharedInboxItem(item.id);
    }
  }
  return books;
}

/**
 * Register OS "Open With" launchQueue handler so opening .epub/.pdf from Android Files
 * or desktop OS launches directly into the reader.
 */
export function registerLaunchQueueConsumer(onBookReady: (book: BookRecord) => void): void {
  if (typeof window === 'undefined' || !window.launchQueue) return;

  window.launchQueue.setConsumer(async (launchParams) => {
    if (!launchParams.files || launchParams.files.length === 0) return;
    let lastBook: BookRecord | null = null;
    for (const fileHandle of launchParams.files) {
      try {
        const file = await fileHandle.getFile();
        const result = await ingestBookFile(file);
        if (result) {
          lastBook = result.book;
        }
      } catch {
        // Ignore individual launch errors
      }
    }
    if (lastBook) {
      onBookReady(lastBook);
    }
  });
}
