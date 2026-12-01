import { useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  BookOpen,
  FolderOpen,
  FolderSync,
  Loader2,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sun,
  Trash2,
} from 'lucide-react';
import { isDirectoryPickerSupported } from '../services/filePipeline';
import type { BookRecord, FolderPermissionState, ReaderTheme } from '../types';

interface LibraryViewProps {
  books: BookRecord[];
  theme: ReaderTheme;
  folderPermission: FolderPermissionState;
  linkedFolderName: string | null;
  syncing: boolean;
  statusBanner: string | null;
  onOpenBook: (book: BookRecord) => void;
  onDeleteBook: (bookId: string) => Promise<void>;
  onLinkFolder: () => Promise<void>;
  onSyncFolder: (requestPermission: boolean) => Promise<void>;
  onImportFiles: (files: FileList) => Promise<void>;
  onCycleTheme: () => void;
  onOpenSettings: () => void;
}

function CoverArtwork({ book }: { book: BookRecord }) {
  if (book.coverDataUrl) {
    return (
      <img
        src={book.coverDataUrl}
        alt={book.title}
        className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
      />
    );
  }

  // Editorial typographic cover fallback when an EPUB/PDF has no embedded cover
  const isPdf = book.format === 'pdf';
  return (
    <div
      className={`flex h-full w-full flex-col justify-between p-4 ${
        isPdf
          ? 'bg-gradient-to-b from-[#23252D] to-[#14151A] text-[#F4EFE4]'
          : 'bg-gradient-to-b from-[#2A231E] to-[#181411] text-[#F6EFE2]'
      }`}
    >
      <span className="font-mono text-[9px] uppercase tracking-[0.22em] opacity-60">
        {book.format.toUpperCase()} EDITION
      </span>
      <div className="space-y-1.5">
        <p className="line-clamp-3 font-serif text-base font-medium leading-snug">{book.title}</p>
        <div className="h-[1px] w-8 bg-[#8B74FF]" />
        <p className="line-clamp-1 text-[11px] opacity-75">{book.author}</p>
      </div>
    </div>
  );
}

export function LibraryView({
  books,
  theme,
  folderPermission,
  linkedFolderName,
  syncing,
  statusBanner,
  onOpenBook,
  onDeleteBook,
  onLinkFolder,
  onSyncFolder,
  onImportFiles,
  onCycleTheme,
  onOpenSettings,
}: LibraryViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pullStartY, setPullStartY] = useState<number | null>(null);
  const [pullDistance, setPullDistance] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [formatFilter, setFormatFilter] = useState<'all' | 'epub' | 'pdf'>('all');
  const [sortBy, setSortBy] = useState<'recent' | 'title'>('recent');

  const canPickFolder = isDirectoryPickerSupported();
  const continueBook = books.find((b) => b.lastOpenedAt !== null) ?? books[0] ?? null;

  const filteredBooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = books.filter((b) => {
      if (formatFilter !== 'all' && b.format !== formatFilter) return false;
      if (!q) return true;
      return b.title.toLowerCase().includes(q) || b.author.toLowerCase().includes(q);
    });
    if (sortBy === 'title') {
      return [...list].sort((a, b) => a.title.localeCompare(b.title));
    }
    return list;
  }, [books, searchQuery, formatFilter, sortBy]);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (window.scrollY <= 4 && e.touches.length === 1) {
      setPullStartY(e.touches[0].clientY);
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (pullStartY === null) return;
    const delta = e.touches[0].clientY - pullStartY;
    if (delta > 0) {
      setPullDistance(Math.min(84, delta * 0.55));
    }
  };

  const handleTouchEnd = () => {
    if (pullDistance >= 56 && linkedFolderName && !syncing) {
      void onSyncFolder(true);
    }
    setPullStartY(null);
    setPullDistance(0);
  };

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      className="min-h-screen bg-paper-bg text-paper-ink"
    >
      {/* Pull-to-refresh hairline indicator */}
      {pullDistance > 8 && (
        <div
          style={{ height: `${pullDistance}px` }}
          className="flex items-center justify-center overflow-hidden text-xs text-paper-muted transition-[height]"
        >
          <RefreshCw
            className={`mr-2 h-3.5 w-3.5 ${pullDistance >= 56 ? 'text-paper-accent' : ''}`}
          />
          <span className="font-mono text-[11px]">
            {pullDistance >= 56 ? 'Release to sync books folder' : 'Pull to sync new books'}
          </span>
        </div>
      )}

      {/* Editorial Masthead */}
      <header className="sticky top-0 z-30 border-b border-paper-hairline glass-surface pt-safe">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3.5 sm:px-8">
          <div className="flex items-baseline gap-2.5">
            <span className="font-serif text-2xl font-medium tracking-tight text-paper-ink">
              FrameRead
            </span>
            <span className="hidden font-mono text-[10px] uppercase tracking-[0.2em] text-paper-muted sm:inline">
              Offline Library
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            {canPickFolder && (
              <button
                type="button"
                onClick={() => void onLinkFolder()}
                disabled={syncing}
                className="inline-flex items-center gap-1.5 rounded-full border border-paper-hairline bg-paper-bg px-3 py-1.5 text-xs font-medium text-paper-ink transition hover:border-paper-accent"
              >
                <FolderOpen className="h-3.5 w-3.5 text-paper-accent" />
                <span className="hidden sm:inline">
                  {linkedFolderName ? `Folder: ${linkedFolderName}` : 'Link Downloads / Books Folder'}
                </span>
                <span className="sm:hidden">{linkedFolderName ? 'Folder' : 'Link Folder'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-full bg-paper-ink px-3.5 py-1.5 text-xs font-medium text-paper-bg transition hover:opacity-90"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Import</span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".epub,.pdf,application/epub+zip,application/pdf"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  void onImportFiles(e.target.files);
                  e.target.value = '';
                }
              }}
            />

            <button
              type="button"
              onClick={onCycleTheme}
              aria-label="Switch reading theme"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-paper-hairline text-paper-muted transition hover:border-paper-accent hover:text-paper-ink"
            >
              {theme === 'obsidian' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>

            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Open settings"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-paper-hairline text-paper-muted transition hover:border-paper-accent hover:text-paper-ink"
            >
              <Settings className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6 pb-20 sm:px-8 sm:py-10">
        {/* One-tap permission re-confirmation / sync pill */}
        {linkedFolderName && (folderPermission === 'prompt' || folderPermission === 'denied') && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            className="mb-6 flex justify-center sm:justify-start"
          >
            <button
              type="button"
              onClick={() => void onSyncFolder(true)}
              disabled={syncing}
              className="inline-flex items-center gap-2 rounded-full border border-paper-accent/40 bg-paper-accentSoft px-4 py-2 text-xs font-medium text-paper-accent transition hover:bg-paper-accent hover:text-white"
            >
              {syncing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FolderSync className="h-3.5 w-3.5" />
              )}
              <span>Tap to Sync New Books from &ldquo;{linkedFolderName}&rdquo;</span>
            </button>
          </motion.div>
        )}

        {/* Quiet sync status bar when linked and granted */}
        {linkedFolderName && folderPermission === 'granted' && (
          <div className="mb-6 flex items-center justify-between border-b border-paper-hairline pb-3 text-xs text-paper-muted">
            <span className="truncate font-mono text-[11px]">
              Linked folder · {linkedFolderName}
            </span>
            <button
              type="button"
              onClick={() => void onSyncFolder(false)}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 font-mono text-[11px] text-paper-ink transition hover:text-paper-accent"
            >
              <RefreshCw className={`h-3 w-3 ${syncing ? 'animate-spin text-paper-accent' : ''}`} />
              <span>{syncing ? 'Scanning...' : 'Sync now'}</span>
            </button>
          </div>
        )}

        {statusBanner && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            className="mb-6 rounded-xl border border-paper-hairline bg-paper-surface/75 px-4 py-2.5 font-mono text-[11px] text-paper-ink"
          >
            {statusBanner}
          </motion.div>
        )}

        {/* Continue Reading Editorial Feature */}
        {continueBook && (
          <section className="mb-10 border-b border-paper-hairline pb-10">
            <div className="mb-4 flex items-center justify-between">
              <span className="font-mono text-[10px] uppercase tracking-[0.22em] text-paper-muted">
                {continueBook.lastOpenedAt ? 'Continue Reading' : 'Ready on Your Desk'}
              </span>
              <span className="font-mono text-[11px] text-paper-muted">
                {continueBook.format.toUpperCase()} · {continueBook.percentage}%
              </span>
            </div>

            <div className="grid items-center gap-6 sm:grid-cols-[164px_1fr] sm:gap-8">
              <button
                type="button"
                onClick={() => onOpenBook(continueBook)}
                className="group relative mx-auto aspect-[2/3] w-40 overflow-hidden rounded-lg border border-paper-hairline shadow-book sm:mx-0 sm:w-full"
              >
                <CoverArtwork book={continueBook} />
                <div className="pointer-events-none absolute inset-y-0 left-0 w-2.5 bg-gradient-to-r from-black/25 to-transparent" />
              </button>

              <div className="space-y-4 text-center sm:text-left">
                <div>
                  {continueBook.isStarter && (
                    <span className="mb-2 inline-block rounded-full border border-paper-hairline bg-paper-surface px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-paper-muted">
                      Starter Classic · Pre-Loaded
                    </span>
                  )}
                  <h1 className="font-serif text-3xl font-medium tracking-tight text-paper-ink sm:text-4xl">
                    {continueBook.title}
                  </h1>
                  <p className="mt-1 text-sm text-paper-muted">{continueBook.author}</p>
                </div>

                {/* Progress hairline */}
                <div className="mx-auto max-w-sm sm:mx-0">
                  <div className="h-[2px] w-full overflow-hidden rounded-full bg-paper-hairline">
                    <div
                      style={{ width: `${Math.max(2, continueBook.percentage)}%` }}
                      className="h-full bg-paper-accent transition-all"
                    />
                  </div>
                  <p className="mt-1.5 font-mono text-[10px] text-paper-muted">
                    {continueBook.format === 'pdf' && continueBook.totalPages
                      ? `Page ${continueBook.pageNumber} of ${continueBook.totalPages}`
                      : continueBook.percentage > 0
                        ? `${continueBook.percentage}% completed`
                        : 'Select a word for context definitions · highlight a passage to visualize'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-3 sm:justify-start">
                  <button
                    type="button"
                    onClick={() => onOpenBook(continueBook)}
                    className="inline-flex items-center gap-2 rounded-full bg-paper-accent px-5 py-2.5 text-sm font-medium text-white transition hover:opacity-92"
                  >
                    <BookOpen className="h-4 w-4" />
                    <span>{continueBook.percentage > 0 ? 'Resume Reading' : 'Open Edition'}</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>

                  {canPickFolder && !linkedFolderName && (
                    <button
                      type="button"
                      onClick={() => void onLinkFolder()}
                      className="inline-flex items-center gap-2 rounded-full border border-paper-hairline px-4 py-2.5 text-xs font-medium text-paper-ink transition hover:border-paper-accent"
                    >
                      <FolderOpen className="h-3.5 w-3.5 text-paper-accent" />
                      <span>Link Downloads / Books Folder</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Shelf Header + Search/Filter */}
        <section>
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-serif text-xl font-medium tracking-tight">Library Shelf</h2>
            <span className="font-mono text-[11px] text-paper-muted">
              {filteredBooks.length} {filteredBooks.length === 1 ? 'volume' : 'volumes'}
            </span>
          </div>

          {books.length > 0 && (
            <div className="mb-6 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative flex-1 sm:max-w-xs">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-paper-muted" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search title or author..."
                  className="w-full rounded-full border border-paper-hairline bg-paper-surface/55 py-1.5 pl-9 pr-3 text-xs text-paper-ink outline-none focus:border-paper-accent"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(['all', 'epub', 'pdf'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setFormatFilter(fmt)}
                    className={`rounded-full px-3 py-1 font-mono text-[10px] uppercase tracking-wider transition ${
                      formatFilter === fmt
                        ? 'bg-paper-ink text-paper-bg'
                        : 'border border-paper-hairline text-paper-muted hover:text-paper-ink'
                    }`}
                  >
                    {fmt}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setSortBy((s) => (s === 'recent' ? 'title' : 'recent'))}
                  className="rounded-full border border-paper-hairline px-3 py-1 font-mono text-[10px] uppercase tracking-wider text-paper-muted transition hover:border-paper-accent hover:text-paper-ink"
                >
                  Sort: {sortBy}
                </button>
              </div>
            </div>
          )}

          {filteredBooks.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-paper-hairline px-6 py-14 text-center">
              <p className="font-serif text-xl text-paper-ink">
                {books.length === 0 ? 'Your shelf is quiet' : 'No matching volumes'}
              </p>
              <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-paper-muted">
                {books.length === 0
                  ? 'Import .epub or .pdf files, link your local Downloads or Books folder, or share any book directly to FrameRead from Android.'
                  : 'Try clearing your search or switching the format filter.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-x-5 gap-y-8 sm:grid-cols-3 md:grid-cols-4">
              {filteredBooks.map((book) => (
                <article key={book.id} className="group flex flex-col">
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => onOpenBook(book)}
                      className="relative block aspect-[2/3] w-full overflow-hidden rounded-lg border border-paper-hairline bg-paper-surface shadow-book transition duration-300 group-hover:-translate-y-0.5"
                    >
                      <CoverArtwork book={book} />
                      <div className="pointer-events-none absolute inset-y-0 left-0 w-2 bg-gradient-to-r from-black/25 to-transparent" />
                      <span className="absolute right-2 top-2 rounded-full bg-black/65 px-2 py-0.5 font-mono text-[9px] uppercase tracking-wider text-white backdrop-blur-sm">
                        {book.format}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void onDeleteBook(book.id);
                      }}
                      aria-label={`Remove ${book.title}`}
                      className="absolute bottom-2 right-2 inline-flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white opacity-0 backdrop-blur-sm transition hover:bg-red-600 group-hover:opacity-100 focus:opacity-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenBook(book)}
                    className="mt-3 text-left"
                  >
                    <h3 className="line-clamp-2 font-serif text-[15px] font-medium leading-snug text-paper-ink group-hover:text-paper-accent">
                      {book.title}
                    </h3>
                    <p className="mt-0.5 truncate text-xs text-paper-muted">{book.author}</p>
                    <div className="mt-2 flex items-center gap-2">
                      <div className="h-[2px] flex-1 overflow-hidden rounded-full bg-paper-hairline">
                        <div
                          style={{ width: `${book.percentage}%` }}
                          className="h-full bg-paper-accent"
                        />
                      </div>
                      <span className="font-mono text-[10px] text-paper-muted">
                        {book.percentage}%
                      </span>
                    </div>
                  </button>
                </article>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
