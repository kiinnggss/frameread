import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowUp,
  BookOpen,
  FolderOpen,
  FolderSync,
  Loader2,
  Menu,
  Moon,
  MoreVertical,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import {
  handleTiltLeave,
  handleTiltMove,
  useScrollProgress,
} from '../hooks/useStudioMotion';
import { isDirectoryPickerSupported } from '../services/filePipeline';
import { loadReadingStreak, setDailyGoalMinutes } from '../services/readingAidService';
import type { BookRecord, FolderPermissionState, ReaderTheme } from '../types';

interface LibraryViewProps {
  books: BookRecord[];
  theme: ReaderTheme;
  folderPermission: FolderPermissionState;
  linkedFolderName: string | null;
  syncing: boolean;
  statusBanner: string | null;
  onOpenDossier: (book: BookRecord) => void;
  onOpenBook: (book: BookRecord) => void;
  onDeleteBook: (bookId: string) => Promise<void>;
  onLinkFolder: () => Promise<void>;
  onSyncFolder: (requestPermission: boolean) => Promise<void>;
  onImportFiles: (files: FileList) => Promise<void>;
  onCycleTheme: () => void;
  onOpenSettings: () => void;
}

const THEME_LABELS: Record<ReaderTheme, string> = {
  paper: 'Paper theme',
  sepia: 'Sepia theme',
  obsidian: 'Obsidian theme',
};

function CoverArtwork({ book, eager = false }: { book: BookRecord; eager?: boolean }) {
  if (book.coverDataUrl) {
    return (
      <img
        src={book.coverDataUrl}
        alt={book.title}
        decoding={eager ? 'sync' : 'async'}
        fetchPriority={eager ? 'high' : undefined}
        className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
      />
    );
  }

  const isPdf = book.format === 'pdf';
  return (
    <div
      className={`flex h-full w-full flex-col justify-between p-4 ${
        isPdf
          ? 'bg-gradient-to-b from-[#23252D] to-[#111217] text-[#F4EFE4]'
          : 'bg-gradient-to-b from-[#2B241E] to-[#14110E] text-[#F6EFE2]'
      }`}
    >
      <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#E8CA68]">
        {book.format.toUpperCase()}
      </span>
      <div className="space-y-1.5">
        <p className="line-clamp-3 font-serif text-base font-medium leading-snug">{book.title}</p>
        <div className="h-[1px] w-7 bg-[#E8CA68]" />
        <p className="line-clamp-1 text-xs opacity-75">{book.author}</p>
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
  onOpenDossier,
  onOpenBook,
  onDeleteBook,
  onLinkFolder,
  onSyncFolder,
  onImportFiles,
  onCycleTheme,
  onOpenSettings,
}: LibraryViewProps) {
  const { scrolled, progress, showBackToTop } = useScrollProgress(24);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [openCardMenuId, setOpenCardMenuId] = useState<string | null>(null);
  const [pendingDeleteBook, setPendingDeleteBook] = useState<BookRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [pullStartY, setPullStartY] = useState<number | null>(null);
  const [pullDistance, setPullDistance] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [formatFilter, setFormatFilter] = useState<'all' | 'epub' | 'pdf'>('all');
  const [sortBy, setSortBy] = useState<'recent' | 'title'>('recent');
  const [streak, setStreak] = useState(() => loadReadingStreak());

  const canPickFolder = isDirectoryPickerSupported();
  const continueBook = books.find((b) => b.lastOpenedAt !== null) ?? books[0] ?? null;

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (menuOpen && menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
      if (openCardMenuId && !(e.target as HTMLElement | null)?.closest('[data-card-menu]')) {
        setOpenCardMenuId(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setOpenCardMenuId(null);
        setPendingDeleteBook(null);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen, openCardMenuId]);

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

  const collageBooks = books.slice(0, 4);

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

  const confirmDelete = async () => {
    if (!pendingDeleteBook || deleting) return;
    setDeleting(true);
    try {
      await onDeleteBook(pendingDeleteBook.id);
      setPendingDeleteBook(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      className="relative flex min-h-[100dvh] flex-col overflow-x-hidden bg-paper-bg text-paper-ink"
    >
      {/* Pull-to-refresh indicator */}
      {pullDistance > 8 && (
        <div
          style={{ height: `${pullDistance}px` }}
          className="relative z-20 flex items-center justify-center overflow-hidden text-xs text-paper-muted"
        >
          <RefreshCw className={`mr-2 h-3.5 w-3.5 ${pullDistance >= 56 ? 'text-paper-accent' : ''}`} />
          <span className="font-mono text-xs">
            {pullDistance >= 56 ? 'Release to sync books folder' : 'Pull to sync new books'}
          </span>
        </div>
      )}

      {/* Shrinking Frosted-Glass Sticky Nav + Hairline Scroll Progress */}
      <header
        className={`sticky top-0 z-30 pt-safe transition-all duration-200 ${
          scrolled
            ? 'glass-surface border-b border-paper-hairline'
            : 'border-b border-transparent bg-transparent'
        }`}
      >
        <div
          className={`mx-auto flex max-w-5xl items-center justify-between px-4 transition-all duration-200 sm:px-8 ${
            scrolled ? 'py-2.5' : 'py-4'
          }`}
        >
          <div ref={menuRef} className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="Open library menu"
              aria-expanded={menuOpen}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-paper-hairline bg-paper-surface/70 text-paper-ink transition hover:border-paper-accent hover:text-paper-accent"
            >
              {menuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>

            <AnimatePresence>
              {menuOpen && (
                <motion.div
                  initial={{ opacity: 0, y: -6, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -4, scale: 0.96 }}
                  transition={{ duration: 0.16, ease: 'easeOut' }}
                  style={{ transformOrigin: 'top left' }}
                  className="glass-surface absolute left-0 top-12 z-40 w-64 rounded-2xl border border-paper-hairline p-2 shadow-popover"
                >
                  {canPickFolder && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        void onLinkFolder();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-medium text-paper-ink transition hover:bg-paper-surface"
                    >
                      <FolderOpen className="h-4 w-4 shrink-0 text-paper-accent" />
                      <span className="truncate">
                        {linkedFolderName ? `Folder: ${linkedFolderName}` : 'Link Downloads / Books Folder'}
                      </span>
                    </button>
                  )}

                  {linkedFolderName && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        void onSyncFolder(true);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-medium text-paper-ink transition hover:bg-paper-surface"
                    >
                      <RefreshCw className={`h-4 w-4 shrink-0 text-paper-accent ${syncing ? 'animate-spin' : ''}`} />
                      <span>Sync Linked Folder Now</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      fileInputRef.current?.click();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-medium text-paper-ink transition hover:bg-paper-surface"
                  >
                    <Plus className="h-4 w-4 shrink-0 text-paper-accent" />
                    <span>Import EPUB or PDF Files</span>
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <span className="font-sans text-sm font-semibold tracking-[0.24em] text-paper-ink">
            FRAMEREAD
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onCycleTheme}
              title={`Switch theme (current: ${THEME_LABELS[theme]})`}
              aria-label={`Switch reading theme. Current: ${THEME_LABELS[theme]}`}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-paper-hairline bg-paper-surface/70 text-paper-ink transition hover:border-paper-accent hover:text-paper-accent"
            >
              {theme === 'obsidian' ? (
                <Moon className="h-4 w-4" />
              ) : (
                <Sun className="h-4 w-4" />
              )}
            </button>

            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Open settings"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-paper-hairline bg-paper-surface/70 text-paper-ink transition hover:border-paper-accent hover:text-paper-accent"
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </div>
        {/* Hairline scroll progress bar */}
        <div
          aria-hidden="true"
          className="h-[1.5px] origin-left bg-paper-accent/80 transition-opacity duration-200"
          style={{
            transform: `scaleX(${progress})`,
            opacity: scrolled ? 1 : 0,
          }}
        />
      </header>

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

      {/* FEATURED CONTINUE READING STAGE */}
      <section className="relative z-10 mx-auto w-full max-w-5xl px-4 pb-8 pt-2 sm:px-8">
        {linkedFolderName && (folderPermission === 'prompt' || folderPermission === 'denied') && (
          <div className="mb-4 flex justify-center">
            <button
              type="button"
              onClick={() => void onSyncFolder(true)}
              disabled={syncing}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-full border border-paper-accent/45 bg-paper-accentSoft px-4 py-2 text-xs font-medium text-paper-accent transition hover:bg-paper-accent hover:text-paper-accentInk"
            >
              {syncing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FolderSync className="h-3.5 w-3.5" />}
              <span>Tap to Sync New Books from &ldquo;{linkedFolderName}&rdquo;</span>
            </button>
          </div>
        )}

        <div aria-live="polite" aria-atomic="true">
          {statusBanner && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              className="mx-auto mb-4 max-w-md rounded-full border border-paper-hairline bg-paper-surface px-4 py-2 text-center font-mono text-xs text-paper-ink shadow-editorial"
            >
              {statusBanner}
            </motion.div>
          )}
        </div>

        {continueBook && (
          <div className="mx-auto max-w-md sm:max-w-2xl">
            <div className="relative mx-auto flex min-h-[264px] items-center justify-center sm:min-h-[296px]">
              {collageBooks[1] ? (
                <button
                  type="button"
                  onClick={() => onOpenBook(collageBooks[1])}
                  aria-label={`Open ${collageBooks[1].title}`}
                  className="group absolute left-1 top-3 z-10 aspect-[2/3] w-[124px] -rotate-3 overflow-hidden rounded-2xl border border-paper-hairline bg-paper-surface shadow-book transition duration-300 hover:z-30 hover:scale-105 sm:left-16 sm:w-[152px]"
                >
                  <CoverArtwork book={collageBooks[1]} />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="absolute left-2 top-5 z-10 flex aspect-[2/3] w-[118px] -rotate-6 flex-col justify-between overflow-hidden rounded-2xl border border-dashed border-paper-hairline bg-paper-surface p-3.5 text-left transition hover:border-paper-accent sm:left-16 sm:w-[144px]"
                >
                  <span className="font-mono text-[11px] uppercase tracking-wider text-paper-accent">
                    + Add book
                  </span>
                  <p className="font-sans text-xs font-semibold leading-snug text-paper-ink">
                    Import EPUB or PDF
                  </p>
                </button>
              )}

              {collageBooks[2] ? (
                <button
                  type="button"
                  onClick={() => onOpenBook(collageBooks[2])}
                  aria-label={`Open ${collageBooks[2].title}`}
                  className="group absolute right-1 top-6 z-10 aspect-[2/3] w-[124px] rotate-3 overflow-hidden rounded-2xl border border-paper-hairline bg-paper-surface shadow-book transition duration-300 hover:z-30 hover:scale-105 sm:right-16 sm:w-[152px]"
                >
                  <CoverArtwork book={collageBooks[2]} />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => (canPickFolder ? void onLinkFolder() : fileInputRef.current?.click())}
                  className="absolute right-2 top-8 z-10 flex aspect-[2/3] w-[118px] rotate-6 flex-col justify-between overflow-hidden rounded-2xl border border-dashed border-paper-hairline bg-paper-surface p-3.5 text-left transition hover:border-paper-accent sm:right-16 sm:w-[144px]"
                >
                  <span className="font-mono text-[11px] uppercase tracking-wider text-paper-accent">
                    Folder sync
                  </span>
                  <p className="font-sans text-xs font-semibold leading-snug text-paper-ink">
                    {linkedFolderName ? linkedFolderName : 'Link Books Folder'}
                  </p>
                </button>
              )}

              {/* Featured Center Cover: opens book directly */}
              <button
                type="button"
                onClick={() => onOpenBook(continueBook)}
                onMouseMove={(e) => handleTiltMove(e, 6)}
                onMouseLeave={handleTiltLeave}
                aria-label={`Read ${continueBook.title}`}
                className="fr-tilt-card group relative z-20 aspect-[2/3] w-[166px] overflow-hidden rounded-2xl border border-paper-hairline bg-paper-surface shadow-book sm:w-[188px]"
              >
                <CoverArtwork book={continueBook} eager />
                <span className="absolute right-2.5 top-2.5 rounded-full bg-black/75 px-2.5 py-0.5 font-mono text-[11px] tabular-nums text-white backdrop-blur-sm">
                  {continueBook.percentage}%
                </span>
              </button>
            </div>

            <div className="mt-4 text-center">
              <h1 className="font-serif text-[clamp(1.5rem,3vw,2rem)] font-medium leading-tight tracking-tight text-paper-ink">
                {continueBook.title}
              </h1>
              <p className="mt-1 font-serif text-sm italic text-paper-muted">{continueBook.author}</p>

              <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => onOpenBook(continueBook)}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-full bg-paper-accent px-6 py-2.5 text-xs font-semibold uppercase tracking-wider text-paper-accentInk shadow-editorial transition hover:opacity-92 active:scale-[0.98]"
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  <span>{continueBook.percentage > 0 ? 'Resume Reading' : 'Start Reading'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onOpenDossier(continueBook)}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full px-4 py-2.5 text-xs font-medium text-paper-muted underline-offset-4 transition hover:text-paper-ink hover:underline"
                >
                  <Sparkles className="h-3.5 w-3.5 text-paper-accent" />
                  <span>Cast &amp; World</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* LOWER SHELF */}
      <section className="relative z-20 mt-auto flex-1 border-t border-paper-hairline bg-paper-surface/55 px-4 pb-16 pt-6 sm:px-8">
        <div className="mx-auto max-w-5xl">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-baseline gap-2.5">
              <h2 className="font-sans text-lg font-bold tracking-tight text-paper-ink sm:text-xl">
                Library Shelf
              </h2>
              <span className="font-mono text-xs tabular-nums text-paper-muted">
                {filteredBooks.length} {filteredBooks.length === 1 ? 'book' : 'books'}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const nextGoal = streak.dailyGoalMinutes === 5 ? 10 : streak.dailyGoalMinutes === 10 ? 15 : 5;
                  setStreak(setDailyGoalMinutes(nextGoal));
                }}
                title="Tap to change daily reading goal"
                className="inline-flex min-h-[38px] items-center rounded-full border border-paper-hairline bg-paper-bg px-3 py-1.5 font-mono text-[11px] tabular-nums text-paper-muted transition hover:border-paper-accent hover:text-paper-ink"
              >
                {streak.currentStreak > 0 ? `${streak.currentStreak}d · ` : ''}
                {Math.round(streak.todayMinutes)}/{streak.dailyGoalMinutes}m today
              </button>

              {canPickFolder && !linkedFolderName && (
                <button
                  type="button"
                  onClick={() => void onLinkFolder()}
                  className="hidden min-h-[38px] items-center gap-1.5 rounded-full border border-paper-hairline bg-paper-bg px-3.5 py-1.5 text-xs font-medium text-paper-ink transition hover:border-paper-accent sm:inline-flex"
                >
                  <FolderOpen className="h-3.5 w-3.5 text-paper-accent" />
                  <span>Link Folder</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-paper-ink px-4 py-1.5 text-xs font-semibold text-paper-bg transition hover:opacity-90"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Import</span>
              </button>
            </div>
          </div>

          {books.length > 0 && (
            <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative flex-1 sm:max-w-xs">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-paper-muted" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search title or author..."
                  className="w-full rounded-full border border-paper-hairline bg-paper-bg py-2 pl-9 pr-3.5 text-xs text-paper-ink placeholder:text-paper-muted focus:border-paper-accent"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(['all', 'epub', 'pdf'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setFormatFilter(fmt)}
                    className={`min-h-[34px] rounded-full px-3.5 py-1 font-mono text-[11px] uppercase tracking-wider transition ${
                      formatFilter === fmt
                        ? 'bg-paper-accent font-semibold text-paper-accentInk'
                        : 'border border-paper-hairline bg-paper-bg text-paper-muted hover:text-paper-ink'
                    }`}
                  >
                    {fmt}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setSortBy((s) => (s === 'recent' ? 'title' : 'recent'))}
                  className="min-h-[34px] rounded-full border border-paper-hairline bg-paper-bg px-3.5 py-1 font-mono text-[11px] uppercase tracking-wider text-paper-muted transition hover:border-paper-accent hover:text-paper-ink"
                >
                  Sort: {sortBy}
                </button>
              </div>
            </div>
          )}

          {/* Responsive 2-col mobile grid -> 3/4-col desktop grid */}
          {filteredBooks.length === 0 ? (
            <div className="mt-6 rounded-2xl border border-dashed border-paper-hairline bg-paper-bg/60 px-6 py-12 text-center">
              <p className="font-serif text-lg text-paper-ink">
                {books.length === 0 ? 'Your shelf is empty' : 'No matching books'}
              </p>
              <p className="mx-auto mt-1 max-w-[60ch] text-xs leading-relaxed text-paper-muted">
                {books.length === 0
                  ? 'Import .epub or .pdf files, link a local folder, or share a book to FrameRead.'
                  : 'Try clearing your search or format filter.'}
              </p>
            </div>
          ) : (
            <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-5 md:grid-cols-4">
              {filteredBooks.map((book) => {
                const isMenuOpen = openCardMenuId === book.id;
                return (
                  <article key={book.id} className="group flex flex-col">
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => onOpenBook(book)}
                        aria-label={`Open ${book.title}`}
                        className="relative block aspect-[2/3] w-full overflow-hidden rounded-2xl border border-paper-hairline bg-paper-bg shadow-sm transition duration-300 group-hover:-translate-y-0.5"
                      >
                        <CoverArtwork book={book} />
                        <span className="absolute left-2 top-2 rounded-full bg-black/75 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-white">
                          {book.format}
                        </span>
                      </button>

                      {/* Touch-accessible card menu */}
                      <div data-card-menu className="absolute right-1.5 top-1.5 z-10">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenCardMenuId(isMenuOpen ? null : book.id);
                          }}
                          aria-label={`Options for ${book.title}`}
                          aria-expanded={isMenuOpen}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-sm transition hover:bg-black/85"
                        >
                          <MoreVertical className="h-4 w-4" />
                        </button>

                        <AnimatePresence>
                          {isMenuOpen && (
                            <motion.div
                              initial={{ opacity: 0, y: -4, scale: 0.95 }}
                              animate={{ opacity: 1, y: 0, scale: 1 }}
                              exit={{ opacity: 0, y: -4, scale: 0.95 }}
                              transition={{ duration: 0.14, ease: 'easeOut' }}
                              style={{ transformOrigin: 'top right' }}
                              className="glass-surface absolute right-0 top-10 z-20 w-44 rounded-xl border border-paper-hairline p-1.5 shadow-popover"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenCardMenuId(null);
                                  onOpenDossier(book);
                                }}
                                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-paper-ink transition hover:bg-paper-surface"
                              >
                                <Sparkles className="h-3.5 w-3.5 text-paper-accent" />
                                <span>Cast &amp; World</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenCardMenuId(null);
                                  setPendingDeleteBook(book);
                                }}
                                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-red-600 transition hover:bg-red-500/10 dark:text-red-400"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span>Remove Book</span>
                              </button>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenBook(book)}
                      className="mt-2.5 text-left"
                    >
                      <h3 className="line-clamp-2 font-sans text-xs font-semibold leading-snug text-paper-ink transition group-hover:text-paper-accent sm:text-sm">
                        {book.title}
                      </h3>
                      <p className="mt-0.5 truncate text-xs text-paper-muted">
                        {book.author}
                      </p>
                      <div className="mt-1.5 flex items-center gap-2">
                        <div className="h-[3px] flex-1 overflow-hidden rounded-full bg-paper-hairline">
                          <div
                            style={{ width: `${book.percentage}%` }}
                            className="h-full rounded-full bg-paper-accent"
                          />
                        </div>
                        <span className="font-mono text-[11px] tabular-nums text-paper-muted">
                          {book.percentage}%
                        </span>
                      </div>
                    </button>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Delete Confirmation Modal */}
      <AnimatePresence>
        {pendingDeleteBook && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-book-title"
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !deleting && setPendingDeleteBook(null)}
              className="fixed inset-0 bg-black/45 backdrop-blur-[2px]"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.16, ease: 'easeOut' }}
              className="relative z-10 w-full max-w-sm rounded-2xl border border-paper-hairline bg-paper-bg p-5 text-paper-ink shadow-popover"
            >
              <h2 id="delete-book-title" className="font-serif text-lg font-medium">
                Remove book from library?
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-paper-muted">
                &ldquo;{pendingDeleteBook.title}&rdquo; and its saved highlights, words, and scenes will be removed from this device.
              </p>
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setPendingDeleteBook(null)}
                  className="inline-flex min-h-[40px] items-center justify-center rounded-full border border-paper-hairline px-4 text-xs font-medium text-paper-ink transition hover:bg-paper-surface"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => void confirmDelete()}
                  className="inline-flex min-h-[40px] items-center justify-center rounded-full bg-red-600 px-4 text-xs font-semibold text-white transition hover:bg-red-700 disabled:opacity-50"
                >
                  {deleting ? 'Removing...' : 'Remove'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Floating Back-to-Top button */}
      <AnimatePresence>
        {showBackToTop && (
          <motion.button
            type="button"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            aria-label="Back to top"
            className="glass-surface fixed bottom-5 right-5 z-30 inline-flex h-11 w-11 items-center justify-center rounded-full border border-paper-hairline text-paper-ink shadow-popover transition hover:border-paper-accent hover:text-paper-accent"
          >
            <ArrowUp className="h-4 w-4" />
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}
