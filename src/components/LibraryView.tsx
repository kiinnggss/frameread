import { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowUp,
  BookOpen,
  FolderOpen,
  FolderSync,
  Loader2,
  Menu,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import {
  handleSpotlightMove,
  handleTiltLeave,
  handleTiltMove,
  useHeroParallax,
  useMagneticPull,
  useScrollProgress,
} from '../hooks/useStudioMotion';
import { isDirectoryPickerSupported } from '../services/filePipeline';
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

function CoverArtwork({ book, eager = false }: { book: BookRecord; eager?: boolean }) {
  if (book.coverDataUrl) {
    return (
      <img
        src={book.coverDataUrl}
        alt={book.title}
        decoding={eager ? 'sync' : 'async'}
        className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.04]"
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
      <span className="font-mono text-[9px] uppercase tracking-[0.22em] text-[#E8CA68]">
        {book.format.toUpperCase()}
      </span>
      <div className="space-y-1.5">
        <p className="line-clamp-3 font-serif text-base font-medium leading-snug">{book.title}</p>
        <div className="h-[1px] w-7 bg-[#E8CA68]" />
        <p className="line-clamp-1 text-[11px] opacity-70">{book.author}</p>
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
  onOpenSettings,
}: LibraryViewProps) {
  const isDarkTray = theme === 'obsidian';
  const isSepiaTray = theme === 'sepia';
  const { scrolled, progress, showBackToTop } = useScrollProgress(24);
  const heroParallax = useHeroParallax();
  const primaryCtaMagnetic = useMagneticPull(5);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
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

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      className="relative flex min-h-[100dvh] flex-col bg-[#060608] text-white"
    >
      {/* Volumetric warm light shaft & subtle oversized architectural watermark */}
      <div
        aria-hidden="true"
        className="fr-light-shaft pointer-events-none fixed inset-x-0 top-0 h-[580px] transition-transform duration-300 ease-out"
        style={{
          transform: `translate3d(${(heroParallax.offset.x * -10).toFixed(1)}px, ${(heroParallax.offset.y * -8).toFixed(1)}px, 0)`,
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-14 flex justify-center overflow-hidden select-none"
        style={{
          transform: `translate3d(${(heroParallax.offset.x * -16).toFixed(1)}px, ${(heroParallax.offset.y * -10).toFixed(1)}px, 0)`,
          transition: 'transform 260ms ease-out',
        }}
      >
        <span className="whitespace-nowrap font-serif text-[128px] italic tracking-tight text-white/[0.03] sm:text-[184px]">
          FrameRead
        </span>
      </div>

      {/* Pull-to-refresh indicator */}
      {pullDistance > 8 && (
        <div
          style={{ height: `${pullDistance}px` }}
          className="relative z-20 flex items-center justify-center overflow-hidden text-xs text-white/75"
        >
          <RefreshCw className={`mr-2 h-3.5 w-3.5 ${pullDistance >= 56 ? 'text-[#E8CA68]' : ''}`} />
          <span className="font-mono text-[11px]">
            {pullDistance >= 56 ? 'Release to sync books folder' : 'Pull to sync new books'}
          </span>
        </div>
      )}

      {/* Shrinking Frosted-Glass Sticky Nav + Hairline Scroll Progress */}
      <header
        className={`sticky top-0 z-30 pt-safe transition-all duration-300 ${
          scrolled
            ? 'border-b border-white/10 bg-[#060608]/80 backdrop-blur-xl'
            : 'border-b border-transparent bg-transparent'
        }`}
      >
        <div
          className={`mx-auto flex max-w-5xl items-center justify-between px-4 transition-all duration-300 sm:px-8 ${
            scrolled ? 'py-2.5' : 'py-4'
          }`}
        >
          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="Open library menu"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-white/[0.04] text-white transition hover:border-[#E8CA68] hover:text-[#E8CA68]"
            >
              {menuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>

            <AnimatePresence>
              {menuOpen && (
                <motion.div
                  initial={{ opacity: 0, y: -8, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.96 }}
                  className="absolute left-0 top-12 z-40 w-64 rounded-2xl border border-white/15 bg-[#121216]/95 p-2 shadow-popover backdrop-blur-xl"
                >
                  {canPickFolder && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        void onLinkFolder();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-medium text-white transition hover:bg-white/10"
                    >
                      <FolderOpen className="h-4 w-4 text-[#E8CA68]" />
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
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-medium text-white transition hover:bg-white/10"
                    >
                      <RefreshCw className={`h-4 w-4 text-[#E8CA68] ${syncing ? 'animate-spin' : ''}`} />
                      <span>Sync Linked Folder Now</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      fileInputRef.current?.click();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-medium text-white transition hover:bg-white/10"
                  >
                    <Plus className="h-4 w-4 text-[#E8CA68]" />
                    <span>Import EPUB / PDF Files</span>
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <span className="font-sans text-sm font-semibold tracking-[0.26em] text-white">
            FRAMEREAD
          </span>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open settings"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-white/[0.06] text-white transition hover:border-white/50"
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>
        {/* Hairline scroll progress bar */}
        <div
          aria-hidden="true"
          className="h-[1.5px] origin-left bg-[#E8CA68]/80 transition-opacity duration-200"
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

      {/* UPPER DARK STAGE: Sync Pill + Overlapping Editorial Cover Collage with Desktop 3D Parallax */}
      <section
        ref={heroParallax.ref}
        onMouseMove={heroParallax.onMouseMove}
        onMouseLeave={heroParallax.onMouseLeave}
        className="relative z-10 mx-auto w-full max-w-5xl px-4 pb-8 pt-1 sm:px-8"
      >
        {/* One-tap permission re-confirmation pill */}
        {linkedFolderName && (folderPermission === 'prompt' || folderPermission === 'denied') && (
          <div className="mb-4 flex justify-center">
            <button
              type="button"
              onClick={() => void onSyncFolder(true)}
              disabled={syncing}
              className="inline-flex items-center gap-2 rounded-full border border-[#E8CA68]/45 bg-[#E8CA68]/15 px-4 py-1.5 text-xs font-medium text-[#E8CA68] transition hover:bg-[#E8CA68] hover:text-black"
            >
              {syncing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FolderSync className="h-3.5 w-3.5" />}
              <span>Tap to Sync New Books from &ldquo;{linkedFolderName}&rdquo;</span>
            </button>
          </div>
        )}

        {statusBanner && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            className="mx-auto mb-4 max-w-md rounded-full border border-white/15 bg-white/10 px-4 py-2 text-center font-mono text-[11px] text-white"
          >
            {statusBanner}
          </motion.div>
        )}

        {/* Asymmetric Overlapping Cover Collage matching Dribbble Screen 1 */}
        {continueBook && (
          <div className="mx-auto max-w-md sm:max-w-2xl">
            <div className="relative mx-auto flex min-h-[268px] items-center justify-center sm:min-h-[300px]">
              {/* Secondary overlapping covers when library has multiple books, or ambient poster cards on first run */}
              {collageBooks[1] ? (
                <button
                  type="button"
                  onClick={() => onOpenDossier(collageBooks[1])}
                  className="group absolute left-1 top-3 z-10 aspect-[2/3] w-[124px] -rotate-3 overflow-hidden rounded-2xl border border-white/15 bg-[#15151A] shadow-2xl transition duration-300 hover:z-30 hover:scale-105 sm:left-16 sm:w-[152px]"
                >
                  <CoverArtwork book={collageBooks[1]} />
                </button>
              ) : (
                <div
                  onClick={() => fileInputRef.current?.click()}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && fileInputRef.current?.click()}
                  className="absolute left-2 top-5 z-10 flex aspect-[2/3] w-[118px] -rotate-6 cursor-pointer flex-col justify-between overflow-hidden rounded-2xl border border-white/12 bg-gradient-to-br from-[#2B1F16] to-[#121015] p-3.5 opacity-80 transition hover:opacity-100 sm:left-16 sm:w-[144px]"
                >
                  <span className="font-mono text-[9px] uppercase tracking-widest text-[#E8CA68]">
                    + ADD BOOK
                  </span>
                  <p className="font-sans text-xs font-semibold uppercase leading-tight text-white/85">
                    Import EPUB or PDF
                  </p>
                </div>
              )}

              {collageBooks[2] ? (
                <button
                  type="button"
                  onClick={() => onOpenDossier(collageBooks[2])}
                  className="group absolute right-1 top-6 z-10 aspect-[2/3] w-[124px] rotate-3 overflow-hidden rounded-2xl border border-white/15 bg-[#15151A] shadow-2xl transition duration-300 hover:z-30 hover:scale-105 sm:right-16 sm:w-[152px]"
                >
                  <CoverArtwork book={collageBooks[2]} />
                </button>
              ) : (
                <div
                  onClick={() => (canPickFolder ? void onLinkFolder() : fileInputRef.current?.click())}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) =>
                    e.key === 'Enter' && (canPickFolder ? void onLinkFolder() : fileInputRef.current?.click())
                  }
                  className="absolute right-2 top-8 z-10 flex aspect-[2/3] w-[118px] rotate-6 cursor-pointer flex-col justify-between overflow-hidden rounded-2xl border border-white/12 bg-gradient-to-br from-[#2E2610] to-[#111114] p-3.5 opacity-80 transition hover:opacity-100 sm:right-16 sm:w-[144px]"
                >
                  <span className="font-mono text-[9px] uppercase tracking-widest text-[#E8CA68]">
                    AUTO-SYNC
                  </span>
                  <p className="font-sans text-xs font-semibold uppercase leading-tight text-white/85">
                    {linkedFolderName ? linkedFolderName : 'Link Books Folder'}
                  </p>
                </div>
              )}

              {/* Featured Center Poster Cover with 3D Tilt & Specular Glare */}
              <button
                type="button"
                onClick={() => onOpenDossier(continueBook)}
                onMouseMove={(e) => handleTiltMove(e, 6)}
                onMouseLeave={handleTiltLeave}
                className="fr-tilt-card group relative z-20 aspect-[2/3] w-[166px] overflow-hidden rounded-2xl border border-white/20 bg-[#15151A] shadow-[0_26px_65px_-12px_rgba(0,0,0,0.9)] sm:w-[188px]"
              >
                <CoverArtwork book={continueBook} eager />
                <span className="absolute right-2.5 top-2.5 rounded-full border border-white/15 bg-black/75 px-2 py-0.5 font-mono text-[9px] uppercase tracking-wider text-[#F3EEE3] backdrop-blur-sm">
                  {continueBook.percentage}%
                </span>
              </button>
            </div>

            {/* Featured Title & 2+1 Color Discipline Primary CTA */}
            <div className="mt-4 text-center">
              <h1 className="font-serif text-2xl font-medium tracking-tight text-[#F3EEE3] sm:text-3xl">
                {continueBook.title}
              </h1>
              <p className="mt-0.5 font-serif text-xs italic text-white/55">{continueBook.author}</p>

              <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onOpenBook(continueBook)}
                  onMouseMove={primaryCtaMagnetic.onMouseMove}
                  onMouseLeave={primaryCtaMagnetic.onMouseLeave}
                  style={primaryCtaMagnetic.style}
                  className="inline-flex items-center gap-2 rounded-full bg-[#E8CA68] px-6 py-2.5 text-xs font-semibold uppercase tracking-wider text-[#08080A] shadow-[0_10px_28px_-8px_rgba(232,202,104,0.45)] transition hover:bg-[#F2D982]"
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  <span>{continueBook.percentage > 0 ? 'Resume Reading' : 'Open Edition'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onOpenDossier(continueBook)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/[0.04] px-4 py-2.5 text-xs font-medium text-[#F3EEE3] transition hover:border-white/45 hover:bg-white/[0.08]"
                >
                  <span>Cast &amp; World</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* LOWER THEME-AWARE ROUNDED TRAY (Warm paper / sepia / obsidian dark) */}
      <section
        className={`relative z-20 mt-auto flex-1 rounded-t-[30px] px-5 pb-16 pt-6 shadow-[0_-18px_50px_rgba(0,0,0,0.45)] transition-colors sm:px-8 ${
          isDarkTray
            ? 'border-t border-white/10 bg-[#111115] text-[#F2EFE8]'
            : isSepiaTray
              ? 'bg-[#F4ECD8] text-[#2C241B]'
              : 'bg-[#FAF8F4] text-[#111114]'
        }`}
      >
        <div className="mx-auto max-w-5xl">
          {/* Tray Header */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-baseline gap-2.5">
              <h2 className="font-sans text-lg font-bold tracking-tight sm:text-xl">
                Library Shelf
              </h2>
              <span className={`font-mono text-[11px] ${isDarkTray ? 'text-white/50' : 'text-[#6E6A63]'}`}>
                {filteredBooks.length} {filteredBooks.length === 1 ? 'book' : 'books'}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {canPickFolder && !linkedFolderName && (
                <button
                  type="button"
                  onClick={() => void onLinkFolder()}
                  className={`hidden items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition sm:inline-flex ${
                    isDarkTray
                      ? 'border-white/15 text-white/85 hover:border-[#E8CA68] hover:text-[#E8CA68]'
                      : 'border-[#DFD8C8] text-[#111114] hover:border-[#B5841F]'
                  }`}
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  <span>Link Folder</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                  isDarkTray
                    ? 'border-white/20 bg-white/[0.06] text-[#F3EEE3] hover:border-white/45'
                    : 'border-[#111114] bg-[#111114] text-[#F3EEE3] hover:bg-[#2C2C32]'
                }`}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Import</span>
              </button>
            </div>
          </div>

          {/* Search & Format Filters */}
          {books.length > 0 && (
            <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative flex-1 sm:max-w-xs">
                <Search className={`pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 ${isDarkTray ? 'text-white/40' : 'text-[#7A766E]'}`} />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search title or author..."
                  className={`w-full rounded-full border py-1.5 pl-9 pr-3 text-xs outline-none ${
                    isDarkTray
                      ? 'border-white/15 bg-white/[0.05] text-white placeholder:text-white/40 focus:border-[#E8CA68]'
                      : 'border-[#DFD8C8] bg-white/70 text-[#111114] placeholder:text-[#8E8A82] focus:border-[#B5841F]'
                  }`}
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
                        ? isDarkTray
                          ? 'bg-[#E8CA68] font-semibold text-black'
                          : 'bg-[#111114] text-white'
                        : isDarkTray
                          ? 'border border-white/15 text-white/60 hover:text-white'
                          : 'border border-[#DFD8C8] text-[#6E6A63] hover:text-[#111114]'
                    }`}
                  >
                    {fmt}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setSortBy((s) => (s === 'recent' ? 'title' : 'recent'))}
                  className={`rounded-full border px-3 py-1 font-mono text-[10px] uppercase tracking-wider transition ${
                    isDarkTray
                      ? 'border-white/15 text-white/60 hover:border-[#E8CA68] hover:text-white'
                      : 'border-[#DFD8C8] text-[#6E6A63] hover:border-[#B5841F] hover:text-[#111114]'
                  }`}
                >
                  Sort: {sortBy}
                </button>
              </div>
            </div>
          )}

          {/* Horizontal Poster Strip on Mobile / Editorial Grid on Desktop */}
          {filteredBooks.length === 0 ? (
            <div
              className={`mt-6 rounded-2xl border border-dashed px-6 py-12 text-center ${
                isDarkTray ? 'border-white/15' : 'border-[#DFDCD4]'
              }`}
            >
              <p className="font-serif text-lg">
                {books.length === 0 ? 'Your shelf is quiet' : 'No matching volumes'}
              </p>
              <p className={`mx-auto mt-1 max-w-sm text-xs ${isDarkTray ? 'text-white/55' : 'text-[#6E6A63]'}`}>
                {books.length === 0
                  ? 'Import .epub or .pdf files, link your local Downloads folder, or share any book from Android.'
                  : 'Try clearing your search or format filter.'}
              </p>
            </div>
          ) : (
            <div className="mt-5 flex gap-4 overflow-x-auto pb-2 snap-x sm:grid sm:grid-cols-3 sm:gap-5 sm:overflow-visible md:grid-cols-4">
              {filteredBooks.map((book) => (
                <article
                  key={book.id}
                  className="group flex w-[138px] shrink-0 snap-start flex-col sm:w-auto"
                >
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => onOpenDossier(book)}
                      onMouseMove={isDarkTray ? handleSpotlightMove : undefined}
                      className={`relative block aspect-[2/3] w-full overflow-hidden rounded-2xl border transition duration-300 group-hover:-translate-y-0.5 ${
                        isDarkTray
                          ? 'fr-spotlight-card border-white/15 bg-[#191920]'
                          : 'border-black/10 bg-[#F2F0EB] shadow-sm'
                      }`}
                    >
                      <CoverArtwork book={book} />
                      <span className="absolute right-2 top-2 rounded-full bg-black/75 px-2 py-0.5 font-mono text-[9px] uppercase tracking-wider text-white">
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
                      className="absolute bottom-2 right-2 inline-flex h-7 w-7 items-center justify-center rounded-full bg-black/65 text-white opacity-0 backdrop-blur-sm transition hover:bg-red-600 group-hover:opacity-100 focus:opacity-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenDossier(book)}
                    className="mt-2.5 text-left"
                  >
                    <h3
                      className={`line-clamp-2 font-sans text-xs font-semibold leading-snug transition sm:text-sm ${
                        isDarkTray
                          ? 'text-[#F2EFE8] group-hover:text-[#E8CA68]'
                          : 'text-[#111114] group-hover:text-[#B5841F]'
                      }`}
                    >
                      {book.title}
                    </h3>
                    <p className={`mt-0.5 truncate text-[11px] ${isDarkTray ? 'text-white/50' : 'text-[#7A766E]'}`}>
                      {book.author}
                    </p>
                    <div className="mt-1.5 flex items-center gap-2">
                      <div
                        className={`h-[3px] flex-1 overflow-hidden rounded-full ${
                          isDarkTray ? 'bg-white/10' : 'bg-[#E6E0D4]'
                        }`}
                      >
                        <div
                          style={{ width: `${book.percentage}%` }}
                          className={`h-full rounded-full ${isDarkTray ? 'bg-[#E8CA68]' : 'bg-[#B5841F]'}`}
                        />
                      </div>
                      <span className={`font-mono text-[10px] ${isDarkTray ? 'text-white/50' : 'text-[#7A766E]'}`}>
                        {book.percentage}%
                      </span>
                    </div>
                  </button>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Floating Back-to-Top button */}
      <AnimatePresence>
        {showBackToTop && (
          <motion.button
            type="button"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            aria-label="Back to top"
            className="fixed bottom-5 right-5 z-30 inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-[#0B0B0E]/90 text-[#F3EEE3] shadow-popover backdrop-blur-md transition hover:border-[#E8CA68] hover:text-[#E8CA68]"
          >
            <ArrowUp className="h-4 w-4" />
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}
