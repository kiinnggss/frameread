import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  Bookmark,
  BookMarked,
  ChevronLeft,
  ChevronRight,
  Headphones,
  List,
  Loader2,
  MoreVertical,
  ScanEye,
  Search,
  Type,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useEpubEngine, type EpubLocationState } from '../engines/epubEngine';
import { usePdfEngine } from '../engines/pdfEngine';
import {
  collectBookEvidenceForTerm,
  deepAnalyzeEntityFromBook,
  findStoryEntityByText,
  getCachedBookChapters,
  indexBookStoryBibleUpTo,
  renderStoryEntityVisual,
  type ChapterTextSlice,
} from '../services/storyBibleService';
import { findNarrationPositionForText } from '../services/audiobookService';
import { inferBookWorldCue } from '../services/visualizerService';
import {
  deleteHighlight,
  deletePinnedScene,
  deleteSavedWord,
  getBookBlob,
  getStoryBible,
  listHighlights,
  listPinnedScenes,
  listSavedWords,
  listStoryEntities,
  saveHighlight,
  savePinnedScene,
  saveWord,
  updateBookProgress,
} from '../storage/bookStore';
import type {
  AudiobookPreferences,
  BookRecord,
  BookStoryBibleRecord,
  DictionaryEntry,
  HighlightRecord,
  PinnedSceneRecord,
  PromptProvider,
  ReaderTheme,
  SavedWordRecord,
  SearchMatch,
  SelectionContext,
  StoryEntityRecord,
  TocItem,
  TypographySettings,
} from '../types';
import {
  AudiobookPlayerBar,
  NARRATION_BLOCK_CHARS,
  type AudiobookStartTarget,
} from './AudiobookPlayerBar';
import { CompanionDrawer, type CompanionTab } from './CompanionDrawer';
import { DictionaryPopover } from './DictionaryPopover';
import { EntityXRaySheet } from './EntityXRaySheet';
import { PdfScrollViewer, type PdfScrollViewerHandle } from './PdfScrollViewer';
import { SelectionPill } from './SelectionPill';
import { TypographyPill } from './TypographyPill';
import { VisualizeSceneSheet } from './VisualizeSceneSheet';

interface ReaderViewProps {
  book: BookRecord;
  theme: ReaderTheme;
  typography: TypographySettings;
  pdfDarkInvert: boolean;
  xrayEnabled: boolean;
  pollinationsApiKey: string;
  promptProvider: PromptProvider;
  promptApiKey: string;
  audiobookPrefs?: AudiobookPreferences;
  onThemeChange: (theme: ReaderTheme) => void;
  onTypographyChange: (next: TypographySettings) => void;
  onAudiobookPrefsChange?: (patch: Partial<AudiobookPreferences>) => void;
  onPdfDarkInvertChange: (invert: boolean) => void;
  onXrayEnabledChange: (enabled: boolean) => void;
  onBookUpdated: (book: BookRecord) => void;
  onBack: () => void;
}

export function ReaderView({
  book,
  theme,
  typography,
  pdfDarkInvert,
  xrayEnabled,
  pollinationsApiKey,
  promptProvider,
  promptApiKey,
  audiobookPrefs,
  onThemeChange,
  onTypographyChange,
  onAudiobookPrefsChange,
  onPdfDarkInvertChange,
  onXrayEnabledChange,
  onBookUpdated,
  onBack,
}: ReaderViewProps) {
  const [blob, setBlob] = useState<Blob | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [chromeVisible, setChromeVisible] = useState(true);
  const [showTypography, setShowTypography] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showToc, setShowToc] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [showAudiobook, setShowAudiobook] = useState(false);
  const [audioStartTarget, setAudioStartTarget] = useState<AudiobookStartTarget | null>(null);
  const [bookmarkToast, setBookmarkToast] = useState<string | null>(null);
  const [companionTab, setCompanionTab] = useState<CompanionTab | null>(null);
  const [bookChapters, setBookChapters] = useState<ChapterTextSlice[]>([]);
  const latestCfiRef = useRef<string | null>(book.cfi);

  const [selection, setSelection] = useState<SelectionContext | null>(null);
  const [visualizeExcerpt, setVisualizeExcerpt] = useState<string | null>(null);

  const [savedWords, setSavedWords] = useState<SavedWordRecord[]>([]);
  const [pinnedScenes, setPinnedScenes] = useState<PinnedSceneRecord[]>([]);
  const [highlights, setHighlights] = useState<HighlightRecord[]>([]);

  // Living Story Bible & Entity X-Ray state
  const [storyBible, setStoryBible] = useState<BookStoryBibleRecord | null>(null);
  const [storyEntities, setStoryEntities] = useState<StoryEntityRecord[]>([]);
  const [activeEntity, setActiveEntity] = useState<StoryEntityRecord | null>(null);
  const [currentChapter, setCurrentChapter] = useState(0);
  const [deepAnalyzing, setDeepAnalyzing] = useState(false);
  const [deepStatusText, setDeepStatusText] = useState<string | null>(null);

  const chaptersRef = useRef<ChapterTextSlice[]>([]);
  const lastSelectionRef = useRef<SelectionContext | null>(null);

  // In-book search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchMatch[]>([]);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);

  // Location & scrubber state
  const [percentage, setPercentage] = useState(book.percentage);
  const [chapterLabel, setChapterLabel] = useState('');
  const [pdfZoom, setPdfZoom] = useState(1);

  const epubContainerRef = useRef<HTMLDivElement | null>(null);
  const pdfViewerRef = useRef<PdfScrollViewerHandle | null>(null);

  const hasActiveOverlay = Boolean(
    visualizeExcerpt ||
      activeEntity ||
      companionTab ||
      showToc ||
      showSearch ||
      showTypography ||
      selection,
  );

  // Push a single `reader-overlay` history state whenever an overlay opens
  // so Android Back closes the overlay instead of exiting the reader.
  useEffect(() => {
    if (hasActiveOverlay && window.history.state?.frView !== 'reader-overlay') {
      window.history.pushState({ frView: 'reader-overlay', bookId: book.id }, '');
    }
  }, [hasActiveOverlay, book.id]);

  // Listen for Android Back popping `reader-overlay` back to `reader`
  useEffect(() => {
    const onPopState = (e: PopStateEvent) => {
      if (e.state?.frView === 'reader') {
        setVisualizeExcerpt(null);
        setActiveEntity(null);
        setCompanionTab(null);
        setShowToc(false);
        setShowSearch(false);
        setShowTypography(false);
        setSelection(null);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const closeOverlayCleanly = useCallback((clearFn: () => void) => {
    clearFn();
    if (window.history.state?.frView === 'reader-overlay') {
      window.history.back();
    }
  }, []);

  // Load book binary + companion records from IndexedDB
  useEffect(() => {
    let active = true;
    setBlob(null);
    setLoadError(null);
    setSelection(null);
    setSearchQuery('');
    setSearchResults([]);
    setHasSearched(false);

    Promise.all([
      getBookBlob(book.id),
      listSavedWords(book.id),
      listPinnedScenes(book.id),
      listHighlights(book.id),
      getStoryBible(book.id),
      listStoryEntities(book.id),
    ])
      .then(([fileBlob, words, scenes, hls, existingBible, existingEntities]) => {
        if (!active) return;
        if (!fileBlob) {
          setLoadError('Book binary could not be found in offline storage.');
          return;
        }
        setBlob(fileBlob);
        setSavedWords(words);
        setPinnedScenes(scenes);
        setHighlights(hls);
        setStoryBible(existingBible ?? null);
        setStoryEntities(existingEntities);
        chaptersRef.current = [];
        setBookChapters([]);
        void getCachedBookChapters(book.id, fileBlob, book.format)
          .then((slices) => {
            if (active) {
              chaptersRef.current = slices;
              setBookChapters(slices);
            }
          })
          .catch(() => {});
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'Failed to open book.');
      });

    return () => {
      active = false;
    };
  }, [book.id]);

  // Progressively index Story Bible as the reader advances through chapters (spoiler-safe)
  useEffect(() => {
    if (!blob) return;
    let active = true;
    void indexBookStoryBibleUpTo({
      book,
      targetChapterIndex: currentChapter,
      promptProvider,
      promptApiKey,
    }).then((result) => {
      if (!active || !result) return;
      setStoryBible(result.bible);
      setStoryEntities(result.entities);
    });
    return () => {
      active = false;
    };
  }, [blob, book, currentChapter, promptProvider, promptApiKey]);

  const handleGenerateEntityVisual = useCallback(
    async (entity: StoryEntityRecord, customNote?: string) => {
      const world = storyBible?.world ?? {
        genre: 'Literary Fiction',
        eraAndTimeline: inferBookWorldCue(book.title, book.author, entity.physicalTraits || entity.role) || 'Period matching the book',
        regions: [],
        toneAndLighting: 'Natural atmospheric lighting matching the scene',
        wardrobeRules: 'Period-accurate clothing faithful to the text',
        architectureRules: 'Authentic setting architecture from the text',
        artDirectionLock: '35mm cinematic editorial film still, rich texture, cohesive palette',
      };
      const updated = await renderStoryEntityVisual({
        entity,
        world,
        currentChapter,
        pollinationsApiKey,
        customNote,
        onStatusChange: (next) => {
          setStoryEntities((prev) => prev.map((e) => (e.id === next.id ? next : e)));
          setActiveEntity((curr) => (curr?.id === next.id ? next : curr));
        },
      });
      setStoryEntities((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
      setActiveEntity((curr) => (curr?.id === updated.id ? updated : curr));
    },
    [storyBible, book.title, book.author, currentChapter, pollinationsApiKey],
  );

  const handleDeepAnalyzeTerm = useCallback(
    async (
      term: string,
      existingEntity?: StoryEntityRecord | null,
      fallbackSelection?: SelectionContext | null,
    ) => {
      const cleanTerm = term.trim().replace(/^[^a-zA-Z0-9'-]+|[^a-zA-Z0-9'-]+$/g, '');
      if (!cleanTerm) return;

      const placeholder: StoryEntityRecord = existingEntity ?? {
        id: `${book.id}::pending::${cleanTerm.toLowerCase()}`,
        bookId: book.id,
        type: 'character',
        canonicalName: cleanTerm.charAt(0).toUpperCase() + cleanTerm.slice(1),
        aliases: [],
        role: 'Scanning book chapters...',
        firstSeenChapter: currentChapter,
        biosByChapter: [
          {
            chapter: currentChapter,
            summary: `Searching mentions of "${cleanTerm}" across Chapters 1-${Math.max(currentChapter + 1, 1)}...`,
          },
        ],
        physicalTraits: '',
        wardrobeTimeline: [],
        relationships: [],
        visualPrompt: '',
        imageBlob: null,
        imageStatus: 'idle',
        updatedAt: Date.now(),
      };

      setSelection(null);
      setShowTypography(false);
      setActiveEntity(placeholder);
      setDeepAnalyzing(true);
      setDeepStatusText(
        `Reading all mentions of "${cleanTerm}" across Chapters 1-${Math.max(currentChapter + 1, 1)}...`,
      );

      try {
        const result = await deepAnalyzeEntityFromBook({
          book,
          term: cleanTerm,
          currentChapter,
          world: storyBible?.world ?? null,
          existingEntity: existingEntity ?? null,
          promptProvider,
          promptApiKey,
        });

        if (result.entity) {
          const resolved = result.entity;
          setStoryEntities((prev) => {
            const exists = prev.some((e) => e.id === resolved.id);
            return exists ? prev.map((e) => (e.id === resolved.id ? resolved : e)) : [resolved, ...prev];
          });
          setActiveEntity(resolved);
        } else if (fallbackSelection) {
          setActiveEntity(null);
          setSelection(fallbackSelection);
        } else {
          setActiveEntity(null);
        }
      } finally {
        setDeepAnalyzing(false);
        setDeepStatusText(null);
      }
    },
    [book, currentChapter, storyBible?.world, promptProvider, promptApiKey],
  );

  const handleToggleChrome = useCallback(() => {
    setShowTypography(false);
    setChromeVisible((prev) => !prev);
  }, []);

  const handleScrollDown = useCallback(() => {
    setChromeVisible(false);
    setShowTypography(false);
  }, []);

  const handleEpubLocation = useCallback(
    (loc: EpubLocationState) => {
      latestCfiRef.current = loc.cfi;
      setPercentage(loc.percentage);
      setCurrentChapter(loc.chapterIndex);
      if (loc.chapterLabel) setChapterLabel(loc.chapterLabel);
      void updateBookProgress(book.id, {
        cfi: loc.cfi,
        percentage: loc.percentage,
        lastOpenedAt: Date.now(),
      }).then((updated) => {
        if (updated) onBookUpdated(updated);
      });
    },
    [book.id, onBookUpdated],
  );

  const handlePdfPageChange = useCallback(
    (page: number, total: number) => {
      const pct = total > 0 ? Math.round((page / total) * 100) : 0;
      setPercentage(pct);
      setCurrentChapter(Math.floor(Math.max(0, page - 1) / 5));
      setChapterLabel(`Page ${page} / ${total}`);
      void updateBookProgress(book.id, {
        pageNumber: page,
        totalPages: total,
        percentage: pct,
        lastOpenedAt: Date.now(),
      }).then((updated) => {
        if (updated) onBookUpdated(updated);
      });
    },
    [book.id, onBookUpdated],
  );

  const handleSelection = useCallback(
    (sel: SelectionContext | null) => {
      if (sel && sel.isSingleWord) {
        lastSelectionRef.current = sel;
        // 1) Check Story Bible first so tapping/selecting a Character or Place opens its X-Ray card
        const entityHit = findStoryEntityByText(storyEntities, sel.text);
        if (entityHit) {
          setSelection(null);
          setShowTypography(false);
          setActiveEntity(entityHit);
          return;
        }
        // 2) Instant local check across Chapters 1..N for proper-noun characters/places (even word-like names like "Freckles")
        if (chaptersRef.current.length > 0) {
          const evidence = collectBookEvidenceForTerm(
            chaptersRef.current,
            sel.text,
            Math.max(currentChapter, Math.min(chaptersRef.current.length - 1, 2)),
          );
          if (evidence.isLikelyBookEntity) {
            void handleDeepAnalyzeTerm(sel.text, null, sel);
            return;
          }
        }
      }
      setSelection(sel);
      if (sel) {
        setShowTypography(false);
      }
    },
    [storyEntities, currentChapter, handleDeepAnalyzeTerm],
  );

  const handleEntityTap = useCallback(
    (entityId: string) => {
      const found = storyEntities.find((e) => e.id === entityId);
      if (found) {
        setSelection(null);
        setShowTypography(false);
        setActiveEntity(found);
      }
    },
    [storyEntities],
  );

  const epub = useEpubEngine({
    containerRef: epubContainerRef,
    blob: book.format === 'epub' ? blob : null,
    initialCfi: book.cfi,
    theme,
    typography,
    highlights,
    entities: storyEntities,
    xrayEnabled,
    onLocationChange: handleEpubLocation,
    onSelect: handleSelection,
    onEntityTap: handleEntityTap,
    onCenterTap: handleToggleChrome,
    onScrollDown: handleScrollDown,
  });

  const pdf = usePdfEngine({
    blob: book.format === 'pdf' ? blob : null,
    initialPage: book.pageNumber,
    onPageChange: handlePdfPageChange,
  });

  const jumpToPdfPage = useCallback(
    (page: number) => {
      pdfViewerRef.current?.scrollToPage(page);
      pdf.reportVisiblePage(page);
    },
    [pdf],
  );

  // Keyboard navigation on desktop
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.key === 'Escape') {
        closeOverlayCleanly(() => {
          setSelection(null);
          setActiveEntity(null);
          setShowTypography(false);
          setShowToc(false);
          setShowSearch(false);
          setVisualizeExcerpt(null);
          setCompanionTab(null);
        });
      } else if (e.key === 'ArrowRight' && !hasActiveOverlay) {
        if (book.format === 'epub') epub.nextPage();
        else jumpToPdfPage(pdf.pageNumber + 1);
      } else if (e.key === 'ArrowLeft' && !hasActiveOverlay) {
        if (book.format === 'epub') epub.prevPage();
        else jumpToPdfPage(pdf.pageNumber - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [book.format, epub, pdf.pageNumber, jumpToPdfPage, hasActiveOverlay, closeOverlayCleanly]);

  // In-book search handler
  const handleRunSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (q.length < 2) return;
    setSearching(true);
    setHasSearched(true);
    try {
      const hits = book.format === 'epub' ? await epub.searchBook(q) : await pdf.searchBook(q);
      setSearchResults(hits);
    } finally {
      setSearching(false);
    }
  };

  // Companion CRUD handlers
  const isWordSaved = useCallback(
    (word: string) => savedWords.some((w) => w.word.toLowerCase() === word.toLowerCase()),
    [savedWords],
  );

  const handleSaveWord = useCallback(
    async (entry: DictionaryEntry, sentence: string) => {
      const topSense = entry.senses[0];
      if (!topSense) return;
      const record: SavedWordRecord = {
        id: `word-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        bookId: book.id,
        bookTitle: book.title,
        word: entry.word,
        phonetic: entry.phonetic,
        partOfSpeech: topSense.partOfSpeech,
        definition: topSense.definition,
        example: topSense.example ?? null,
        sentence,
        savedAt: Date.now(),
      };
      await saveWord(record);
      setSavedWords((prev) => [record, ...prev]);
    },
    [book.id, book.title],
  );

  const handleDeleteWord = useCallback(async (id: string) => {
    await deleteSavedWord(id);
    setSavedWords((prev) => prev.filter((w) => w.id !== id));
  }, []);

  const handlePinScene = useCallback(async (scene: PinnedSceneRecord) => {
    await savePinnedScene(scene);
    setPinnedScenes((prev) => [scene, ...prev]);
  }, []);

  const handleDeleteScene = useCallback(async (id: string) => {
    await deletePinnedScene(id);
    setPinnedScenes((prev) => prev.filter((s) => s.id !== id));
  }, []);

  const handleHighlightSelection = useCallback(
    async (color: HighlightRecord['color'] = 'amber', note?: string) => {
      if (!selection) return;
      const record: HighlightRecord = {
        id: `hl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        bookId: book.id,
        quote: selection.text,
        format: book.format,
        cfiRange: selection.cfiRange,
        pageNumber: selection.pageNumber,
        rects: selection.pdfRects,
        color,
        note,
        createdAt: Date.now(),
      };
      await saveHighlight(record);
      setHighlights((prev) => [record, ...prev]);
      closeOverlayCleanly(() => setSelection(null));
      if (book.format === 'epub') epub.clearSelection();
      else pdf.clearSelection();
    },
    [book.id, book.format, epub, pdf, selection, closeOverlayCleanly],
  );

  const handleAddBookmark = useCallback(async () => {
    const label =
      book.format === 'pdf'
        ? `Page ${pdf.pageNumber} of ${pdf.totalPages || '?'}`
        : `${chapterLabel || `Chapter ${currentChapter + 1}`} · ${percentage}%`;
    const record: HighlightRecord = {
      id: `bm-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      bookId: book.id,
      quote: label,
      format: book.format,
      cfiRange: book.format === 'epub' ? (latestCfiRef.current ?? book.cfi ?? undefined) : undefined,
      pageNumber: book.format === 'pdf' ? pdf.pageNumber : undefined,
      color: 'amber',
      isBookmark: true,
      createdAt: Date.now(),
    };
    await saveHighlight(record);
    setHighlights((prev) => [record, ...prev]);
    setBookmarkToast(`Bookmarked ${label}`);
    window.setTimeout(() => setBookmarkToast(null), 2400);
  }, [book.id, book.format, book.cfi, pdf.pageNumber, pdf.totalPages, chapterLabel, currentChapter, percentage]);

  const resolveCurrentVisibleNarrationPos = useCallback(() => {
    const slices = chaptersRef.current;
    if (slices.length === 0) return null;
    const snippet = book.format === 'epub' ? epub.getVisibleTextSnippet() : '';
    return findNarrationPositionForText(slices, snippet, currentChapter, NARRATION_BLOCK_CHARS);
  }, [book.format, epub, currentChapter]);

  const handleListenFromText = useCallback(
    (snippet: string) => {
      const slices = chaptersRef.current;
      const loc =
        slices.length > 0
          ? findNarrationPositionForText(slices, snippet, currentChapter, NARRATION_BLOCK_CHARS)
          : { chapterArrayIdx: 0, blockIdx: 0 };
      setSelection(null);
      if (book.format === 'epub') epub.clearSelection();
      else pdf.clearSelection();
      setShowAudiobook(true);
      setAudioStartTarget({
        chapterArrayIdx: loc.chapterArrayIdx,
        blockIdx: loc.blockIdx,
        autoPlay: true,
        nonce: Date.now(),
      });
    },
    [book.format, currentChapter, epub, pdf],
  );

  // Estimate remaining reading time (220 words/min) from cached chapter text
  const remainingMinutes = useMemo(() => {
    if (bookChapters.length === 0) return null;
    const totalWords = bookChapters.reduce(
      (sum, ch) => sum + ch.text.split(/\s+/).filter(Boolean).length,
      0,
    );
    if (totalWords < 100) return null;
    const remainingRatio = Math.max(0, Math.min(1, (100 - percentage) / 100));
    const mins = Math.max(1, Math.round((totalWords * remainingRatio) / 220));
    return mins;
  }, [bookChapters, percentage]);

  const handleDeleteHighlight = useCallback(async (id: string) => {
    await deleteHighlight(id);
    setHighlights((prev) => prev.filter((h) => h.id !== id));
  }, []);

  const handleJumpToHighlight = useCallback(
    (hl: HighlightRecord) => {
      if (book.format === 'epub' && hl.cfiRange) {
        epub.goToTarget(hl.cfiRange);
      } else if (book.format === 'pdf' && hl.pageNumber) {
        jumpToPdfPage(hl.pageNumber);
      }
    },
    [book.format, epub, jumpToPdfPage],
  );

  const renderTocList = (items: TocItem[], depth = 0) => (
    <ul className={depth > 0 ? 'ml-4 border-l border-paper-hairline pl-3' : 'space-y-1'}>
      {items.map((item) => (
        <li key={item.id}>
          <button
            type="button"
            onClick={() => {
              epub.goToTarget(item.href);
              closeOverlayCleanly(() => setShowToc(false));
            }}
            className="w-full rounded-lg px-2.5 py-2 text-left font-serif text-sm text-paper-ink transition hover:bg-paper-surface hover:text-paper-accent"
          >
            {item.label}
          </button>
          {item.subitems && item.subitems.length > 0 && renderTocList(item.subitems, depth + 1)}
        </li>
      ))}
    </ul>
  );

  const engineError = loadError || (book.format === 'epub' ? epub.error : pdf.error);
  const engineLoading = !engineError && (book.format === 'epub' ? !epub.isReady : pdf.isLoading);

  return (
    <div className="relative flex h-[100dvh] w-full flex-col overflow-hidden bg-paper-bg text-paper-ink">
      {/* Auto-hiding Top Bar */}
      <AnimatePresence>
        {chromeVisible && (
          <motion.header
            initial={{ y: -72, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -72, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="glass-surface absolute inset-x-0 top-0 z-30 border-b border-paper-hairline pt-safe"
          >
            <div className="mx-auto flex h-14 max-w-4xl items-center justify-between gap-2 px-3 py-2 sm:px-5">
              <div className="flex min-w-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={onBack}
                  aria-label="Back to library"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-paper-ink transition hover:bg-paper-surface"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <div className="min-w-0">
                  <p className="truncate font-serif text-sm font-medium leading-tight text-paper-ink">
                    {book.title}
                  </p>
                  <p className="truncate font-mono text-[10px] text-paper-muted">
                    {chapterLabel || book.author}
                  </p>
                </div>
              </div>

              <div className="relative flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setShowTypography(false);
                    setShowMoreMenu(false);
                    setShowAudiobook((wasOpen) => {
                      if (!wasOpen) {
                        const loc = resolveCurrentVisibleNarrationPos();
                        if (loc) {
                          setAudioStartTarget({
                            chapterArrayIdx: loc.chapterArrayIdx,
                            blockIdx: loc.blockIdx,
                            autoPlay: false,
                            nonce: Date.now(),
                          });
                        }
                      }
                      return !wasOpen;
                    });
                  }}
                  title={showAudiobook ? 'Hide Story Audiobook' : 'Listen with Story Soundtrack'}
                  aria-label="Toggle Story Audiobook player"
                  className={`inline-flex h-9 w-9 items-center justify-center rounded-full transition ${
                    showAudiobook
                      ? 'bg-paper-accentSoft text-paper-accent'
                      : 'text-paper-muted hover:bg-paper-surface hover:text-paper-ink'
                  }`}
                >
                  <Headphones className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowTypography(false);
                    setShowMoreMenu(false);
                    setShowSearch(true);
                  }}
                  aria-label="Search inside book"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full text-paper-muted transition hover:bg-paper-surface hover:text-paper-ink"
                >
                  <Search className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowMoreMenu(false);
                    setShowTypography((v) => !v);
                  }}
                  aria-label="Typography and theme"
                  className={`inline-flex h-9 w-9 items-center justify-center rounded-full transition ${
                    showTypography
                      ? 'bg-paper-accentSoft text-paper-accent'
                      : 'text-paper-muted hover:bg-paper-surface hover:text-paper-ink'
                  }`}
                >
                  <Type className="h-4 w-4" />
                </button>

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setShowTypography(false);
                      setShowMoreMenu((v) => !v);
                    }}
                    aria-label="More reader tools"
                    className={`inline-flex h-9 w-9 items-center justify-center rounded-full transition ${
                      showMoreMenu
                        ? 'bg-paper-accentSoft text-paper-accent'
                        : 'text-paper-muted hover:bg-paper-surface hover:text-paper-ink'
                    }`}
                  >
                    <MoreVertical className="h-4 w-4" />
                  </button>

                  <AnimatePresence>
                    {showMoreMenu && (
                      <motion.div
                        initial={{ opacity: 0, y: -6, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -4, scale: 0.96 }}
                        transition={{ duration: 0.14 }}
                        className="glass-surface absolute right-0 top-11 z-40 w-56 rounded-2xl border border-paper-hairline p-1.5 shadow-popover"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setShowMoreMenu(false);
                            void handleAddBookmark();
                          }}
                          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-paper-ink transition hover:bg-paper-surface"
                        >
                          <Bookmark className="h-3.5 w-3.5 text-paper-accent" />
                          <span>Bookmark this spot</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setShowMoreMenu(false);
                            setCompanionTab('words');
                          }}
                          className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-paper-ink transition hover:bg-paper-surface"
                        >
                          <span className="inline-flex items-center gap-2.5">
                            <BookMarked className="h-3.5 w-3.5 text-paper-accent" />
                            <span>Notes &amp; Companion</span>
                          </span>
                          {savedWords.length + pinnedScenes.length + highlights.length > 0 && (
                            <span className="font-mono text-[10px] text-paper-muted">
                              {savedWords.length + pinnedScenes.length + highlights.length}
                            </span>
                          )}
                        </button>

                        {book.format === 'epub' && epub.toc.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setShowMoreMenu(false);
                              setShowToc(true);
                            }}
                            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-paper-ink transition hover:bg-paper-surface"
                          >
                            <List className="h-3.5 w-3.5 text-paper-muted" />
                            <span>Table of Contents</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            onXrayEnabledChange(!xrayEnabled);
                            setShowMoreMenu(false);
                          }}
                          className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-paper-ink transition hover:bg-paper-surface"
                        >
                          <span className="inline-flex items-center gap-2.5">
                            <ScanEye className="h-3.5 w-3.5 text-paper-muted" />
                            <span>Entity X-Ray Links</span>
                          </span>
                          <span className={`font-mono text-[10px] ${xrayEnabled ? 'text-paper-accent' : 'text-paper-muted'}`}>
                            {xrayEnabled ? 'ON' : 'OFF'}
                          </span>
                        </button>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>
            </div>

            <AnimatePresence>
              {showTypography && (
                <TypographyPill
                  theme={theme}
                  typography={typography}
                  isPdf={book.format === 'pdf'}
                  pdfDarkInvert={pdfDarkInvert}
                  pdfZoom={pdfZoom}
                  onThemeChange={onThemeChange}
                  onTypographyChange={onTypographyChange}
                  onPdfDarkInvertChange={onPdfDarkInvertChange}
                  onPdfZoomChange={setPdfZoom}
                />
              )}
            </AnimatePresence>
          </motion.header>
        )}
      </AnimatePresence>

      {/* Main Reading Viewport */}
      <main className="relative flex-1 overflow-hidden">
        {engineLoading && (
          <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-paper-bg/85">
            <Loader2 className="h-5 w-5 animate-spin text-paper-accent" />
            <p className="font-mono text-[11px] uppercase tracking-widest text-paper-muted">
              Typesetting {book.format.toUpperCase()}...
            </p>
          </div>
        )}

        {engineError && (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center">
            <p className="font-serif text-xl text-paper-ink">Unable to open volume</p>
            <p className="mt-2 max-w-md text-xs text-paper-muted">{engineError}</p>
            <button
              type="button"
              onClick={onBack}
              className="mt-5 rounded-full bg-paper-ink px-5 py-2 text-xs font-medium text-paper-bg"
            >
              Return to Library
            </button>
          </div>
        )}

        {book.format === 'epub' ? (
          <div className="fr-reader-surface relative flex h-full w-full items-center justify-center">
            <div ref={epubContainerRef} className="h-full w-full max-w-4xl" />
          </div>
        ) : (
          <PdfScrollViewer
            ref={pdfViewerRef}
            pdfDoc={pdf.pdfDoc}
            totalPages={pdf.totalPages}
            initialPage={book.pageNumber}
            pageAspectRatio={pdf.pageAspectRatio}
            zoom={pdfZoom}
            theme={theme}
            pdfDarkInvert={pdfDarkInvert}
            highlights={highlights}
            onZoomChange={setPdfZoom}
            onVisiblePageChange={pdf.reportVisiblePage}
            onSelect={handleSelection}
            onTapPage={handleToggleChrome}
            onScrollDown={handleScrollDown}
          />
        )}
      </main>

      {/* Auto-hiding Bottom Scrubber */}
      <AnimatePresence>
        {chromeVisible && !showAudiobook && (
          <motion.footer
            initial={{ y: 84, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 84, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="glass-surface absolute inset-x-0 bottom-0 z-30 border-t border-paper-hairline pb-safe"
          >
            <div className="mx-auto flex max-w-3xl items-center gap-2.5 px-3 py-2.5 sm:gap-3 sm:px-4">
              <button
                type="button"
                onClick={() =>
                  book.format === 'epub' ? epub.prevPage() : jumpToPdfPage(pdf.pageNumber - 1)
                }
                aria-label="Previous section or page"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-paper-hairline text-paper-ink transition hover:border-paper-accent"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              <div className="flex flex-1 flex-col gap-1">
                {book.format === 'pdf' && pdf.totalPages > 0 ? (
                  <input
                    type="range"
                    min={1}
                    max={pdf.totalPages}
                    value={pdf.pageNumber}
                    onChange={(e) => jumpToPdfPage(Number(e.target.value))}
                    aria-label="PDF page scrubber"
                    className="fr-slider w-full"
                  />
                ) : (
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={percentage}
                    onChange={(e) => {
                      const nextPct = Number(e.target.value);
                      setPercentage(nextPct);
                      epub.goToPercentage(nextPct);
                    }}
                    aria-label="Reading progress scrubber"
                    className="fr-slider w-full"
                  />
                )}
                <div className="flex items-center justify-between font-mono text-[10px] text-paper-muted">
                  <span className="truncate">
                    {book.format === 'pdf' && pdf.totalPages > 0
                      ? `Page ${pdf.pageNumber} of ${pdf.totalPages}`
                      : chapterLabel || 'Scroll'}
                  </span>
                  <span className="shrink-0">
                    {remainingMinutes !== null ? `~${remainingMinutes}m left · ` : ''}
                    {percentage}%
                  </span>
                </div>
              </div>

              {book.format === 'pdf' && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setPdfZoom((z) => Math.max(0.7, Number((z - 0.15).toFixed(2))))}
                    aria-label="Zoom out"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-paper-hairline text-paper-muted hover:text-paper-ink"
                  >
                    <ZoomOut className="h-3.5 w-3.5" />
                  </button>
                  <span className="hidden w-10 text-center font-mono text-[10px] text-paper-muted sm:inline-block">
                    {Math.round(pdfZoom * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setPdfZoom((z) => Math.min(2.4, Number((z + 0.15).toFixed(2))))}
                    aria-label="Zoom in"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-paper-hairline text-paper-muted hover:text-paper-ink"
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() =>
                  book.format === 'epub' ? epub.nextPage() : jumpToPdfPage(pdf.pageNumber + 1)
                }
                aria-label="Next section or page"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-paper-hairline text-paper-ink transition hover:border-paper-accent"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </motion.footer>
        )}
      </AnimatePresence>

      {/* Brief bookmark confirmation toast */}
      <AnimatePresence>
        {bookmarkToast && (
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="glass-surface fixed left-1/2 top-16 z-40 -translate-x-1/2 rounded-full border border-paper-accent/40 px-4 py-1.5 font-mono text-[11px] text-paper-ink shadow-popover"
          >
            {bookmarkToast}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Story Audiobook + Vibe-Matched Soundtrack Dock */}
      <AnimatePresence>
        {showAudiobook && (
          <AudiobookPlayerBar
            bookTitle={book.title}
            bookAuthor={book.author}
            coverDataUrl={book.coverDataUrl}
            chapters={bookChapters}
            currentChapter={currentChapter}
            world={storyBible?.world ?? null}
            pollinationsApiKey={pollinationsApiKey}
            promptProvider={promptProvider}
            promptApiKey={promptApiKey}
            initialPrefs={audiobookPrefs}
            startTarget={audioStartTarget}
            onRequestSyncToPage={resolveCurrentVisibleNarrationPos}
            onSavePrefs={onAudiobookPrefsChange}
            onClose={() => setShowAudiobook(false)}
          />
        )}
      </AnimatePresence>

      {/* Single-Word Context-Ranked Dictionary Popover */}
      <AnimatePresence>
        {selection && selection.isSingleWord && !visualizeExcerpt && (
          <DictionaryPopover
            selection={selection}
            isWordSaved={isWordSaved}
            onSaveWord={handleSaveWord}
            onCheckBookEntity={(word) => {
              void handleDeepAnalyzeTerm(word, null, selection);
            }}
            onListenFromHere={(sentence) => handleListenFromText(sentence)}
            onClose={() => {
              closeOverlayCleanly(() => setSelection(null));
              if (book.format === 'epub') epub.clearSelection();
              else pdf.clearSelection();
            }}
          />
        )}
      </AnimatePresence>

      {/* Multi-Word Floating Selection Pill */}
      <AnimatePresence>
        {selection && !selection.isSingleWord && !visualizeExcerpt && (
          <SelectionPill
            selection={selection}
            onVisualize={() => {
              setVisualizeExcerpt(selection.text);
              setSelection(null);
            }}
            onHighlight={(color, note) => void handleHighlightSelection(color, note)}
            onListenFromHere={() => handleListenFromText(selection.sentence || selection.text)}
            onDismiss={() => {
              closeOverlayCleanly(() => setSelection(null));
              if (book.format === 'epub') epub.clearSelection();
              else pdf.clearSelection();
            }}
          />
        )}
      </AnimatePresence>

      {/* Single-Tap Character & Location Entity X-Ray Sheet */}
      <AnimatePresence>
        {activeEntity && (
          <EntityXRaySheet
            entity={activeEntity}
            allEntities={storyEntities}
            world={storyBible?.world ?? null}
            currentChapter={currentChapter}
            deepAnalyzing={deepAnalyzing}
            deepStatusText={deepStatusText}
            onSelectEntity={setActiveEntity}
            onGenerateVisual={handleGenerateEntityVisual}
            onDeepSync={(ent) => handleDeepAnalyzeTerm(ent.canonicalName, ent, null)}
            onOpenDictionary={(word) => {
              const fallback: SelectionContext = lastSelectionRef.current ?? {
                text: word,
                sentence: word,
                isSingleWord: true,
                wordCount: 1,
                rect: { left: window.innerWidth / 2, top: window.innerHeight / 2, right: window.innerWidth / 2, bottom: window.innerHeight / 2, width: 1, height: 1 },
              };
              setActiveEntity(null);
              setSelection({ ...fallback, text: word, isSingleWord: true });
            }}
            onClose={() => closeOverlayCleanly(() => setActiveEntity(null))}
          />
        )}
      </AnimatePresence>

      {/* Resilient 3-Tier Visualize Scene Sheet */}
      <AnimatePresence>
        {visualizeExcerpt && (
          <VisualizeSceneSheet
            bookId={book.id}
            bookTitle={book.title}
            bookAuthor={book.author}
            excerpt={visualizeExcerpt}
            pinnedScenes={pinnedScenes}
            pollinationsApiKey={pollinationsApiKey}
            promptProvider={promptProvider}
            promptApiKey={promptApiKey}
            onPinScene={handlePinScene}
            onClose={() => closeOverlayCleanly(() => setVisualizeExcerpt(null))}
          />
        )}
      </AnimatePresence>

      {/* In-Book Search Drawer */}
      <AnimatePresence>
        {showSearch && (
          <div className="fixed inset-0 z-50 flex justify-end">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => closeOverlayCleanly(() => setShowSearch(false))}
              className="fixed inset-0 bg-black/35 backdrop-blur-[2px]"
            />
            <motion.aside
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', stiffness: 320, damping: 32 }}
              className="relative z-10 flex h-full w-full max-w-[380px] flex-col border-l border-paper-hairline bg-paper-bg text-paper-ink shadow-popover"
            >
              <div className="flex items-center justify-between border-b border-paper-hairline px-5 py-4 pt-safe">
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-paper-muted">
                    Search Volume
                  </p>
                  <h2 className="truncate font-serif text-base font-medium">{book.title}</h2>
                </div>
                <button
                  type="button"
                  onClick={() => closeOverlayCleanly(() => setShowSearch(false))}
                  aria-label="Close search"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full text-paper-muted hover:bg-paper-surface"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={(e) => void handleRunSearch(e)} className="border-b border-paper-hairline p-4">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Find word or phrase in book..."
                    autoFocus
                    className="flex-1 rounded-xl border border-paper-hairline bg-paper-surface/60 px-3 py-2 text-xs text-paper-ink outline-none focus:border-paper-accent"
                  />
                  <button
                    type="submit"
                    disabled={searching || searchQuery.trim().length < 2}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-paper-accent px-3.5 py-2 text-xs font-medium text-white disabled:opacity-50"
                  >
                    {searching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
                    <span>Find</span>
                  </button>
                </div>
              </form>

              <div className="flex-1 overflow-y-auto p-4 pb-safe">
                {searching && (
                  <div className="flex items-center gap-2 py-6 text-xs text-paper-muted">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-paper-accent" />
                    <span>Scanning pages...</span>
                  </div>
                )}

                {!searching && hasSearched && searchResults.length === 0 && (
                  <p className="py-6 text-center text-xs text-paper-muted">
                    No matches found for &ldquo;{searchQuery.trim()}&rdquo;.
                  </p>
                )}

                {!searching && searchResults.length > 0 && (
                  <ul className="space-y-2">
                    {searchResults.map((hit) => (
                      <li key={hit.id}>
                        <button
                          type="button"
                          onClick={() => {
                            if (hit.cfi) epub.goToTarget(hit.cfi);
                            else if (hit.pageNumber) jumpToPdfPage(hit.pageNumber);
                            closeOverlayCleanly(() => setShowSearch(false));
                          }}
                          className="w-full rounded-xl border border-paper-hairline bg-paper-surface/50 p-3 text-left transition hover:border-paper-accent"
                        >
                          <span className="font-mono text-[10px] uppercase tracking-wider text-paper-accent">
                            {hit.label}
                          </span>
                          <p className="mt-1 line-clamp-3 font-serif text-xs leading-relaxed text-paper-ink">
                            {hit.excerpt}
                          </p>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* EPUB Table of Contents Drawer */}
      <AnimatePresence>
        {showToc && (
          <div className="fixed inset-0 z-50 flex justify-start">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => closeOverlayCleanly(() => setShowToc(false))}
              className="fixed inset-0 bg-black/35 backdrop-blur-[2px]"
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 320, damping: 32 }}
              className="relative z-10 flex h-full w-full max-w-[340px] flex-col border-r border-paper-hairline bg-paper-bg text-paper-ink shadow-popover"
            >
              <div className="flex items-center justify-between border-b border-paper-hairline px-5 py-4 pt-safe">
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-paper-muted">
                    Table of Contents
                  </p>
                  <h2 className="truncate font-serif text-base font-medium">{book.title}</h2>
                </div>
                <button
                  type="button"
                  onClick={() => closeOverlayCleanly(() => setShowToc(false))}
                  aria-label="Close contents"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full text-paper-muted hover:bg-paper-surface"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto px-3 py-4 pb-safe">
                {renderTocList(epub.toc)}
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Per-Book Reading Companion Drawer (Saved Words, Cast & Scenes, Highlights) */}
      <AnimatePresence>
        {companionTab && (
          <CompanionDrawer
            bookTitle={book.title}
            initialTab={companionTab}
            savedWords={savedWords}
            pinnedScenes={pinnedScenes}
            highlights={highlights}
            onDeleteWord={handleDeleteWord}
            onDeleteScene={handleDeleteScene}
            onDeleteHighlight={handleDeleteHighlight}
            onJumpToHighlight={handleJumpToHighlight}
            onClose={() => closeOverlayCleanly(() => setCompanionTab(null))}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
