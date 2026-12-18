import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig } from 'framer-motion';
import { Loader2 } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LibraryView } from './components/LibraryView';
import { SettingsDrawer } from './components/SettingsDrawer';
import { createStarterBook } from './data/starterBook';
import {
  checkLinkedFolderPermission,
  consumeSharedInbox,
  ingestSelectedFiles,
  linkBooksFolderAndSync,
  registerLaunchQueueConsumer,
  syncLinkedFolder,
} from './services/filePipeline';
import {
  DEFAULT_AUDIOBOOK_PREFS,
  DEFAULT_SETTINGS,
  clearLinkedFolder,
  deleteBook,
  getSettings,
  listBooks,
  readCachedTheme,
  saveBookWithBlob,
  saveSettings,
  updateBookProgress,
} from './storage/bookStore';
import type {
  AppSettings,
  AudiobookPreferences,
  BookRecord,
  FolderPermissionState,
  ReaderTheme,
  TypographySettings,
} from './types';

// Code-split heavy document engines & Story Bible Dossier out of initial Library load
const ReaderView = lazy(() =>
  import('./components/ReaderView').then((mod) => ({ default: mod.ReaderView })),
);
const BookDossierView = lazy(() =>
  import('./components/BookDossierView').then((mod) => ({ default: mod.BookDossierView })),
);

const THEME_META_COLORS: Record<ReaderTheme, string> = {
  paper: '#F8F5EE',
  sepia: '#EFE6D5',
  obsidian: '#0D0D0F',
};

const THEME_CYCLE: ReaderTheme[] = ['paper', 'sepia', 'obsidian'];

export function App() {
  const [settings, setSettings] = useState<AppSettings>(() => ({
    ...DEFAULT_SETTINGS,
    theme: readCachedTheme(),
    typography: { ...DEFAULT_SETTINGS.typography },
    audiobook: { ...DEFAULT_AUDIOBOOK_PREFS },
  }));
  const [bootReady, setBootReady] = useState(false);
  const [books, setBooks] = useState<BookRecord[]>([]);
  const [dossierBook, setDossierBook] = useState<BookRecord | null>(null);
  const [activeBook, setActiveBook] = useState<BookRecord | null>(null);
  const [showSettings, setShowSettings] = useState(false);

  const [folderPermission, setFolderPermission] = useState<FolderPermissionState>('unlinked');
  const [linkedFolderName, setLinkedFolderName] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const booksRef = useRef<BookRecord[]>([]);
  booksRef.current = books;

  const showTransientBanner = useCallback((message: string) => {
    setStatusBanner(message);
    window.setTimeout(() => {
      setStatusBanner((curr) => (curr === message ? null : curr));
    }, 4500);
  }, []);

  // Apply reading theme to <html> and mobile status bar <meta name="theme-color">
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
    const meta = document.getElementById('meta-theme-color');
    if (meta) {
      meta.setAttribute('content', THEME_META_COLORS[settings.theme]);
    }
  }, [settings.theme]);

  const refreshLibrary = useCallback(async () => {
    const all = await listBooks();
    setBooks(all);
    return all;
  }, []);

  // Clean 4-level Android Back history stack: library -> dossier -> reader -> reader-overlay
  useEffect(() => {
    if (!window.history.state?.frView) {
      window.history.replaceState({ frView: 'library' }, '');
    }

    const onPopState = (e: PopStateEvent) => {
      const view = e.state?.frView as string | undefined;
      if (!view || view === 'library') {
        setShowSettings(false);
        setActiveBook(null);
        setDossierBook(null);
        void refreshLibrary();
      } else if (view === 'settings') {
        setActiveBook(null);
        setDossierBook(null);
        setShowSettings(true);
      } else if (view === 'dossier' && typeof e.state?.bookId === 'string') {
        setShowSettings(false);
        setActiveBook(null);
        const match = booksRef.current.find((b) => b.id === e.state.bookId) ?? null;
        setDossierBook(match);
      } else if (view === 'reader' && typeof e.state?.bookId === 'string') {
        setShowSettings(false);
        setActiveBook((curr) => {
          if (curr?.id === e.state.bookId) return curr;
          return booksRef.current.find((b) => b.id === e.state.bookId) ?? curr;
        });
      }
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [refreshLibrary]);

  const handleOpenDossier = useCallback((book: BookRecord) => {
    if (window.history.state?.frView !== 'dossier' || window.history.state?.bookId !== book.id) {
      window.history.pushState({ frView: 'dossier', bookId: book.id }, '');
    }
    setShowSettings(false);
    setActiveBook(null);
    setDossierBook(book);
  }, []);

  const handleOpenBook = useCallback(async (book: BookRecord) => {
    const updated = (await updateBookProgress(book.id, { lastOpenedAt: Date.now() })) ?? book;
    if (window.history.state?.frView !== 'reader' || window.history.state?.bookId !== updated.id) {
      window.history.pushState({ frView: 'reader', bookId: updated.id }, '');
    }
    setShowSettings(false);
    setActiveBook(updated);
    setBooks((prev) => {
      const rest = prev.filter((b) => b.id !== updated.id);
      return [updated, ...rest];
    });
  }, []);

  const handleReturnFromReader = useCallback(() => {
    const view = window.history.state?.frView;
    if (view === 'reader') {
      window.history.back();
    } else if (view === 'reader-overlay') {
      window.history.go(-2);
    } else {
      setActiveBook(null);
      void refreshLibrary();
    }
  }, [refreshLibrary]);

  const handleReturnFromDossier = useCallback(() => {
    if (window.history.state?.frView === 'dossier') {
      window.history.back();
    } else {
      setDossierBook(null);
      void refreshLibrary();
    }
  }, [refreshLibrary]);

  const handleOpenSettings = useCallback(() => {
    if (window.history.state?.frView !== 'settings') {
      window.history.pushState({ frView: 'settings' }, '');
    }
    setShowSettings(true);
  }, []);

  const handleCloseSettings = useCallback(() => {
    if (window.history.state?.frView === 'settings') {
      window.history.back();
    } else {
      setShowSettings(false);
    }
  }, []);

  // Boot pipeline: load settings, seed starter noir book once, consume Share Target inbox & launchQueue, check linked folder
  useEffect(() => {
    let active = true;

    const boot = async () => {
      const loadedSettings = await getSettings();
      if (!active) return;
      setSettings(loadedSettings);

      let currentBooks = await listBooks();
      if (!loadedSettings.starterSeeded && currentBooks.length === 0) {
        const starter = await createStarterBook();
        await saveBookWithBlob(starter.record, starter.blob);
        const nextSettings: AppSettings = { ...loadedSettings, starterSeeded: true };
        await saveSettings(nextSettings);
        if (active) setSettings(nextSettings);
        currentBooks = await listBooks();
      }
      if (!active) return;
      setBooks(currentBooks);
      setBootReady(true);

      const sharedBooks = await consumeSharedInbox();
      if (sharedBooks.length > 0 && active) {
        await refreshLibrary();
        const latestShared = sharedBooks[sharedBooks.length - 1];
        await handleOpenBook(latestShared);
        if (window.location.search.includes('shared=')) {
          window.history.replaceState(
            { frView: 'reader', bookId: latestShared.id },
            '',
            import.meta.env.BASE_URL,
          );
        }
        return;
      }

      const folderStatus = await checkLinkedFolderPermission();
      if (!active) return;
      setFolderPermission(folderStatus.state);
      setLinkedFolderName(folderStatus.folderName);

      if (folderStatus.state === 'granted') {
        setSyncing(true);
        try {
          const { syncResult } = await syncLinkedFolder(false);
          if (active && syncResult && syncResult.addedBooks.length > 0) {
            await refreshLibrary();
            showTransientBanner(
              `Synced ${syncResult.addedBooks.length} new ${
                syncResult.addedBooks.length === 1 ? 'book' : 'books'
              } from ${folderStatus.folderName}.`,
            );
          }
        } finally {
          if (active) setSyncing(false);
        }
      }
    };

    void boot();

    registerLaunchQueueConsumer((launchedBook) => {
      void refreshLibrary();
      void handleOpenBook(launchedBook);
    });

    return () => {
      active = false;
    };
  }, [handleOpenBook, refreshLibrary, showTransientBanner]);

  const handleUpdateSettings = useCallback(async (patch: Partial<AppSettings>) => {
    let nextSettings: AppSettings | null = null;
    setSettings((prev) => {
      nextSettings = { ...prev, ...patch };
      return nextSettings;
    });
    if (nextSettings) {
      await saveSettings(nextSettings);
    }
  }, []);

  const handleUpdateTypography = useCallback((nextTypography: TypographySettings) => {
    setSettings((prev) => {
      const next: AppSettings = { ...prev, typography: nextTypography };
      void saveSettings(next);
      return next;
    });
  }, []);

  const handleUpdateAudiobookPrefs = useCallback((patch: Partial<AudiobookPreferences>) => {
    setSettings((prev) => {
      const next: AppSettings = {
        ...prev,
        audiobook: {
          ...DEFAULT_AUDIOBOOK_PREFS,
          ...(prev.audiobook ?? {}),
          ...patch,
        },
      };
      void saveSettings(next);
      return next;
    });
  }, []);

  const handleCycleTheme = useCallback(() => {
    setSettings((prev) => {
      const idx = THEME_CYCLE.indexOf(prev.theme);
      const nextTheme = THEME_CYCLE[(idx + 1) % THEME_CYCLE.length];
      const next: AppSettings = { ...prev, theme: nextTheme };
      void saveSettings(next);
      return next;
    });
  }, []);

  const handleLinkFolder = useCallback(async () => {
    setSyncing(true);
    try {
      const { folderName, syncResult } = await linkBooksFolderAndSync();
      setLinkedFolderName(folderName);
      setFolderPermission('granted');
      await refreshLibrary();
      if (syncResult.addedBooks.length > 0) {
        showTransientBanner(
          `Linked "${folderName}" · added ${syncResult.addedBooks.length} new ${
            syncResult.addedBooks.length === 1 ? 'book' : 'books'
          }.`,
        );
      } else {
        showTransientBanner(
          `Linked "${folderName}" · scanned ${syncResult.scannedFiles} file(s), library up to date.`,
        );
      }
    } catch (err) {
      if ((err as DOMException)?.name === 'AbortError') return;
      showTransientBanner(err instanceof Error ? err.message : 'Could not link folder.');
    } finally {
      setSyncing(false);
    }
  }, [refreshLibrary, showTransientBanner]);

  const handleSyncFolder = useCallback(
    async (requestPermission: boolean) => {
      setSyncing(true);
      try {
        const { permissionState, syncResult } = await syncLinkedFolder(requestPermission);
        setFolderPermission(permissionState);
        if (syncResult) {
          await refreshLibrary();
          showTransientBanner(
            syncResult.addedBooks.length > 0
              ? `Added ${syncResult.addedBooks.length} new ${
                  syncResult.addedBooks.length === 1 ? 'book' : 'books'
                } (${syncResult.skippedDuplicates} already on shelf).`
              : `Folder scanned (${syncResult.scannedFiles} file(s)) · no new books.`,
          );
        }
      } catch (err) {
        showTransientBanner(err instanceof Error ? err.message : 'Folder sync failed.');
      } finally {
        setSyncing(false);
      }
    },
    [refreshLibrary, showTransientBanner],
  );

  const handleUnlinkFolder = useCallback(async () => {
    await clearLinkedFolder();
    setLinkedFolderName(null);
    setFolderPermission('unlinked');
    showTransientBanner('Unlinked local books folder.');
  }, [showTransientBanner]);

  const handleImportFiles = useCallback(
    async (files: FileList) => {
      setSyncing(true);
      try {
        const result = await ingestSelectedFiles(files);
        await refreshLibrary();
        if (result.addedBooks.length === 1) {
          await handleOpenBook(result.addedBooks[0]);
        } else if (result.addedBooks.length > 1) {
          showTransientBanner(`Imported ${result.addedBooks.length} books to your offline library.`);
        } else if (result.skippedDuplicates > 0) {
          showTransientBanner('Selected book(s) are already in your library.');
        } else {
          showTransientBanner('Please choose valid .epub or .pdf files.');
        }
      } finally {
        setSyncing(false);
      }
    },
    [handleOpenBook, refreshLibrary, showTransientBanner],
  );

  const handleDeleteBook = useCallback(async (bookId: string) => {
    await deleteBook(bookId);
    setBooks((prev) => prev.filter((b) => b.id !== bookId));
    setActiveBook((curr) => (curr?.id === bookId ? null : curr));
    setDossierBook((curr) => (curr?.id === bookId ? null : curr));
  }, []);

  const handleBookUpdated = useCallback((updated: BookRecord) => {
    setBooks((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
    setDossierBook((curr) => (curr?.id === updated.id ? updated : curr));
  }, []);

  return (
    <MotionConfig reducedMotion="user">
    <div className="paper-grain min-h-screen bg-paper-bg text-paper-ink">
      {!bootReady ? (
        <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-3.5 bg-paper-bg text-paper-ink">
          <img
            src={`${import.meta.env.BASE_URL}favicon.svg`}
            alt="FrameRead"
            className="h-14 w-14 rounded-2xl border border-paper-hairline shadow-editorial"
          />
          <span className="font-sans text-sm font-semibold tracking-[0.26em] text-paper-ink">
            FRAMEREAD
          </span>
        </div>
      ) : activeBook ? (
        <ErrorBoundary
          fallbackTitle="Could not open reader"
          onReset={() => {
            setActiveBook(null);
            void refreshLibrary();
          }}
        >
          <Suspense
            fallback={
              <div className="flex h-[100dvh] flex-col items-center justify-center gap-3 bg-paper-bg text-paper-ink">
                <Loader2 className="h-5 w-5 animate-spin text-paper-accent" />
                <p className="font-mono text-xs uppercase tracking-widest text-paper-muted">
                  Opening Reader...
                </p>
              </div>
            }
          >
            <ReaderView
              book={activeBook}
              theme={settings.theme}
              typography={settings.typography}
              pdfDarkInvert={settings.pdfDarkInvert}
              xrayEnabled={settings.xrayEnabled}
              pollinationsApiKey={settings.pollinationsApiKey}
              promptProvider={settings.promptProvider}
              promptApiKey={settings.promptApiKey}
              audiobookPrefs={settings.audiobook}
              onThemeChange={(theme) => void handleUpdateSettings({ theme })}
              onTypographyChange={handleUpdateTypography}
              onAudiobookPrefsChange={handleUpdateAudiobookPrefs}
              onPdfDarkInvertChange={(pdfDarkInvert) => void handleUpdateSettings({ pdfDarkInvert })}
              onXrayEnabledChange={(xrayEnabled) => void handleUpdateSettings({ xrayEnabled })}
              onBookUpdated={handleBookUpdated}
              onOpenSettings={handleOpenSettings}
              onBack={handleReturnFromReader}
            />
          </Suspense>
        </ErrorBoundary>
      ) : dossierBook ? (
        <ErrorBoundary
          fallbackTitle="Could not open book details"
          onReset={() => {
            setDossierBook(null);
            void refreshLibrary();
          }}
        >
          <Suspense
            fallback={
              <div className="flex h-[100dvh] flex-col items-center justify-center gap-3 bg-paper-bg text-paper-ink">
                <Loader2 className="h-5 w-5 animate-spin text-paper-accent" />
                <p className="font-mono text-xs uppercase tracking-widest text-paper-muted">
                  Loading Book Details...
                </p>
              </div>
            }
          >
            <BookDossierView
              book={dossierBook}
              pollinationsApiKey={settings.pollinationsApiKey}
              promptProvider={settings.promptProvider}
              promptApiKey={settings.promptApiKey}
              onStartReading={() => void handleOpenBook(dossierBook)}
              onBack={handleReturnFromDossier}
            />
          </Suspense>
        </ErrorBoundary>
      ) : (
        <LibraryView
          books={books}
          theme={settings.theme}
          folderPermission={folderPermission}
          linkedFolderName={linkedFolderName}
          syncing={syncing}
          statusBanner={statusBanner}
          onOpenDossier={handleOpenDossier}
          onOpenBook={(b) => void handleOpenBook(b)}
          onDeleteBook={handleDeleteBook}
          onLinkFolder={handleLinkFolder}
          onSyncFolder={handleSyncFolder}
          onImportFiles={handleImportFiles}
          onCycleTheme={handleCycleTheme}
          onOpenSettings={handleOpenSettings}
        />
      )}

      <AnimatePresence>
        {showSettings && (
          <SettingsDrawer
            settings={settings}
            linkedFolderName={linkedFolderName}
            onUpdateSettings={handleUpdateSettings}
            onUnlinkFolder={handleUnlinkFolder}
            onClose={handleCloseSettings}
          />
        )}
      </AnimatePresence>
    </div>
    </MotionConfig>
  );
}

export default App;
