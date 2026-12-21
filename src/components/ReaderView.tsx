import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  Bookmark,
  BookMarked,
  ChevronLeft,
  ChevronRight,
  Headphones,
  History,
  List,
  Loader2,
  MoreVertical,
  ScanEye,
  Search,
  Timer,
  Type,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useEpubEngine, type EpubLocationState } from '../engines/epubEngine';
import { usePdfEngine } from '../engines/pdfEngine';
import { useBookCompanionData } from '../hooks/useBookCompanionData';
import { useReaderOverlayHistory } from '../hooks/useReaderOverlays';
import {
  deepAnalyzeEntityFromBook,
  findStoryEntityByText,
  getCachedBookChapters,
  indexBookStoryBibleUpTo,
  renderStoryEntityVisual,
} from '../services/storyBibleService';
import { findNarrationPositionForText } from '../services/audiobookService';
import {
  estimateChapterMinutesRemaining,
  generateSpoilerSafeRecap,
  recordReadingMinutes,
  simplifyPassage,
} from '../services/readingAidService';
import { inferBookWorldCue } from '../services/visualizerService';
import { updateBookProgress } from '../storage/bookStore';
import type {
  AudiobookPreferences,
  BookRecord,
  HighlightRecord,
  PromptProvider,
  ReaderTheme,
  SearchMatch,
  SelectionContext,
  StoryEntityRecord,
  TocItem,
  TypographySettings,
  RecapResult,
  SimplifyResult,
} from '../types';
import {
  AudiobookPlayerBar,
  NARRATION_BLOCK_CHARS,
  type AudiobookStartTarget,
} from './AudiobookPlayerBar';
import { BeatReaderView } from './BeatReaderView';
import { CompanionDrawer, type CompanionTab } from './CompanionDrawer';
import { DictionaryPopover } from './DictionaryPopover';
import { EntityXRaySheet } from './EntityXRaySheet';
import { PdfScrollViewer, type PdfScrollViewerHandle } from './PdfScrollViewer';
import { RecapSheet } from './RecapSheet';
import { SelectionPill } from './SelectionPill';
import { SimplifySheet } from './SimplifySheet';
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
  onOpenSettings?: () => void;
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
  onOpenSettings,
  onBack,
}: ReaderViewProps) {
  const {
    blob,
    loadError,
    bookChapters,
    chaptersRef,
    savedWords,
    pinnedScenes,
    highlights,
    storyBible,
    setStoryBible,
    storyEntities,
    setStoryEntities,
    isWordSaved,
    handleSaveWord,
    handleDeleteWord,
    handlePinScene,
    handleDeleteScene,
    handleAddHighlightRecord,
    handleDeleteHighlight,
    handleUpdateHighlightNote,
  } = useBookCompanionData(book);

  const [chromeVisible, setChromeVisible] = useState(true);
  const [showTypography, setShowTypography] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showToc, setShowToc] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [showAudiobook, setShowAudiobook] = useState(false);
  const [audioStartTarget, setAudioStartTarget] = useState<AudiobookStartTarget | null>(null);
  const [bookmarkToast, setBookmarkToast] = useState<string | null>(null);
  const [companionTab, setCompanionTab] = useState<CompanionTab | null>(null);
  const latestCfiRef = useRef<string | null>(book.cfi);

  const [selection, setSelection] = useState<SelectionContext | null>(null);
  const [visualizeExcerpt, setVisualizeExcerpt] = useState<string | null>(null);
  const [activeEntity, setActiveEntity] = useState<StoryEntityRecord | null>(null);
  const [currentChapter, setCurrentChapter] = useState(0);
  const [deepAnalyzing, setDeepAnalyzing] = useState(false);
  const [deepStatusText, setDeepStatusText] = useState<string | null>(null);

  // Reading aids: Recap, Plain-English Simplify, and Reading Sprint timer
  const [showRecap, setShowRecap] = useState(false);
  const [recapLoading, setRecapLoading] = useState(false);
  const [recapResult, setRecapResult] = useState<RecapResult | null>(null);
  const [simplifyExcerpt, setSimplifyExcerpt] = useState<string | null>(null);
  const [simplifyLoading, setSimplifyLoading] = useState(false);
  const [simplifyResult, setSimplifyResult] = useState<SimplifyResult | null>(null);
  const [sprintGoalMin, setSprintGoalMin] = useState<5 | 10 | 15>(5);
  const [sprintSecondsLeft, setSprintSecondsLeft] = useState<number | null>(null);
  const [sprintRunning, setSprintRunning] = useState(false);

  const lastSelectionRef = useRef<SelectionContext | null>(null);
  const headerControlsRef = useRef<HTMLDivElement | null>(null);

  // In-book search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchMatch[]>([]);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);

  // Location & scrubber state
  const [percentage, setPercentage] = useState(book.percentage);
  const [chapterLabel, setChapterLabel] = useState('');
  const [displayedPage, setDisplayedPage] = useState(1);
  const [displayedTotal, setDisplayedTotal] = useState(1);
  const [pdfZoom, setPdfZoom] = useState(1);

  const epubContainerRef = useRef<HTMLDivElement | null>(null);
  const pdfViewerRef = useRef<PdfScrollViewerHandle | null>(null);

  const hasAudioKeys = Boolean(pollinationsApiKey.trim() || promptApiKey.trim());

  const hasActiveOverlay = Boolean(
    visualizeExcerpt ||
      activeEntity ||
      companionTab ||
      showToc ||
      showSearch ||
      showTypography ||
      showRecap ||
      simplifyExcerpt ||
      selection,
  );

  const clearAllOverlays = useCallback(() => {
    setVisualizeExcerpt(null);
    setActiveEntity(null);
    setCompanionTab(null);
    setShowToc(false);
    setShowSearch(false);
    setShowTypography(false);
    setShowMoreMenu(false);
    setShowRecap(false);
    setSimplifyExcerpt(null);
    setSelection(null);
  }, []);

  const { closeOverlayCleanly } = useReaderOverlayHistory(book.id, hasActiveOverlay, clearAllOverlays);

  // Reset per-book UI state when switching books
  useEffect(() => {
    setSelection(null);
    setSearchQuery('');
    setSearchResults([]);
    setHasSearched(false);
    latestCfiRef.current = book.cfi;
  }, [book.id, book.cfi]);

  // Dismiss header popovers when clicking outside them
  useEffect(() => {
    if (!showMoreMenu && !showTypography) return;
    const onMouseDown = (e: MouseEvent) => {
      if (headerControlsRef.current && !headerControlsRef.current.contains(e.target as Node)) {
        setShowMoreMenu(false);
        setShowTypography(false);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, [showMoreMenu, showTypography]);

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
  }, [blob, book, currentChapter, promptProvider, promptApiKey, setStoryBible, setStoryEntities]);

  const handleGenerateEntityVisual = useCallback(
    async (entity: StoryEntityRecord, customNote?: string) => {
      const world = storyBible?.world ?? {
        genre: 'Literary Fiction',
        eraAndTimeline:
          inferBookWorldCue(book.title, book.author, entity.physicalTraits || entity.role) ||
          'Period matching the book',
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
    [storyBible, book.title, book.author, currentChapter, pollinationsApiKey, setStoryEntities],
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
    [book, currentChapter, storyBible?.world, promptProvider, promptApiKey, setStoryEntities],
  );

  const handleToggleChrome = useCallback(() => {
    setShowTypography(false);
    setShowMoreMenu(false);
    setChromeVisible((prev) => !prev);
  }, []);

  const handleScrollDown = useCallback(() => {
    setChromeVisible(false);
    setShowTypography(false);
    setShowMoreMenu(false);
  }, []);

  const handleEpubLocation = useCallback(
    (loc: EpubLocationState) => {
      latestCfiRef.current = loc.cfi;
      setPercentage(loc.percentage);
      setCurrentChapter(loc.chapterIndex);
      setDisplayedPage(loc.displayedPage);
      setDisplayedTotal(loc.displayedTotal);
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

  // Never auto-hijack single-word taps into Entity X-Ray; open DictionaryPopover and let the user opt in.
  const handleSelection = useCallback((sel: SelectionContext | null) => {
    if (sel && sel.isSingleWord) {
      lastSelectionRef.current = sel;
    }
    setSelection(sel);
    if (sel) {
      setShowTypography(false);
      setShowMoreMenu(false);
    }
  }, []);

  const matchedSelectionEntity = useMemo(() => {
    if (!selection || !selection.isSingleWord) return null;
    return findStoryEntityByText(storyEntities, selection.text) ?? null;
  }, [selection, storyEntities]);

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
        closeOverlayCleanly(clearAllOverlays);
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
  }, [book.format, epub, pdf.pageNumber, jumpToPdfPage, hasActiveOverlay, closeOverlayCleanly, clearAllOverlays]);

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
      await handleAddHighlightRecord(record);
      closeOverlayCleanly(() => setSelection(null));
      if (book.format === 'epub') epub.clearSelection();
      else pdf.clearSelection();
    },
    [book.id, book.format, epub, pdf, selection, handleAddHighlightRecord, closeOverlayCleanly],
  );

  const currentSpotBookmark = useMemo(() => {
    if (book.format === 'pdf') {
      return highlights.find((h) => h.isBookmark && h.pageNumber === pdf.pageNumber) ?? null;
    }
    const cfi = latestCfiRef.current ?? book.cfi;
    if (!cfi) return null;
    return highlights.find((h) => h.isBookmark && h.cfiRange === cfi) ?? null;
  }, [book.format, book.cfi, highlights, pdf.pageNumber, percentage]);

  const handleToggleBookmark = useCallback(async () => {
    if (currentSpotBookmark) {
      await handleDeleteHighlight(currentSpotBookmark.id);
      setBookmarkToast('Bookmark removed');
      window.setTimeout(() => setBookmarkToast(null), 2200);
      return;
    }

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
    await handleAddHighlightRecord(record);
    setBookmarkToast(`Bookmarked ${label}`);
    window.setTimeout(() => setBookmarkToast(null), 2400);
  }, [
    currentSpotBookmark,
    handleDeleteHighlight,
    handleAddHighlightRecord,
    book.id,
    book.format,
    book.cfi,
    pdf.pageNumber,
    pdf.totalPages,
    chapterLabel,
    currentChapter,
    percentage,
  ]);

  const resolveCurrentVisibleNarrationPos = useCallback(() => {
    const slices = chaptersRef.current;
    if (slices.length === 0) return null;
    const snippet = book.format === 'epub' ? epub.getVisibleTextSnippet() : '';
    return findNarrationPositionForText(slices, snippet, currentChapter, NARRATION_BLOCK_CHARS);
  }, [book.format, epub, currentChapter, chaptersRef]);

  const toggleAudiobookPlayer = useCallback(() => {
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
  }, [resolveCurrentVisibleNarrationPos]);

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
    [book.format, currentChapter, epub, pdf, chaptersRef],
  );

  // Memoize totalWords on [bookChapters] only so reading does not re-split the whole book
  const totalWords = useMemo(() => {
    if (bookChapters.length === 0) return 0;
    return bookChapters.reduce(
      (sum, ch) => sum + ch.text.split(/\s+/).filter(Boolean).length,
      0,
    );
  }, [bookChapters]);

  const remainingMinutes = useMemo(() => {
    if (totalWords < 100) return null;
    const remainingRatio = Math.max(0, Math.min(1, (100 - percentage) / 100));
    return Math.max(1, Math.round((totalWords * remainingRatio) / 220));
  }, [totalWords, percentage]);

  const chapterMinutesLeft = useMemo(() => {
    const activeCh =
      bookChapters.find((c) => c.index === currentChapter) ??
      bookChapters[Math.max(0, Math.min(bookChapters.length - 1, currentChapter))];
    return estimateChapterMinutesRemaining(activeCh?.text, displayedPage, displayedTotal);
  }, [bookChapters, currentChapter, displayedPage, displayedTotal]);

  // Reading sprint countdown timer & daily streak logging
  useEffect(() => {
    if (!sprintRunning || sprintSecondsLeft === null) return;
    if (sprintSecondsLeft <= 0) {
      setSprintRunning(false);
      setSprintSecondsLeft(null);
      const updated = recordReadingMinutes(sprintGoalMin, true);
      setBookmarkToast(
        `${sprintGoalMin}m sprint done · ${updated.currentStreak} day streak`,
      );
      window.setTimeout(() => setBookmarkToast(null), 3200);
      return;
    }
    const id = window.setInterval(() => {
      setSprintSecondsLeft((prev) => (prev !== null ? Math.max(0, prev - 1) : null));
    }, 1000);
    return () => window.clearInterval(id);
  }, [sprintRunning, sprintSecondsLeft, sprintGoalMin]);

  const handleToggleSprint = useCallback(() => {
    if (sprintSecondsLeft === null) {
      setSprintSecondsLeft(sprintGoalMin * 60);
      setSprintRunning(true);
      setBookmarkToast(`${sprintGoalMin}-minute reading sprint started`);
      window.setTimeout(() => setBookmarkToast(null), 2000);
      return;
    }
    setSprintRunning((r) => !r);
  }, [sprintGoalMin, sprintSecondsLeft]);

  const handleOpenRecap = useCallback(
    async (forceRefresh = false) => {
      setShowMoreMenu(false);
      setShowRecap(true);
      setRecapLoading(true);
      try {
        const chapters =
          chaptersRef.current.length > 0
            ? chaptersRef.current
            : blob
              ? await getCachedBookChapters(book.id, blob, book.format)
              : [];
        const res = await generateSpoilerSafeRecap({
          bookId: book.id,
          bookTitle: book.title,
          chapters,
          upToChapter: currentChapter,
          promptProvider,
          promptApiKey,
          forceRefresh,
        });
        setRecapResult(res);
      } finally {
        setRecapLoading(false);
      }
    },
    [blob, book, chaptersRef, currentChapter, promptProvider, promptApiKey],
  );

  const handleSimplifySelection = useCallback(
    async (ctx: SelectionContext) => {
      setSelection(null);
      setSimplifyExcerpt(ctx.text);
      setSimplifyResult(null);
      setSimplifyLoading(true);
      try {
        const res = await simplifyPassage({
          passage: ctx.text,
          surroundingContext: ctx.sentence,
          bookTitle: book.title,
          promptProvider,
          promptApiKey,
        });
        setSimplifyResult(res);
      } finally {
        setSimplifyLoading(false);
      }
    },
    [book.title, promptProvider, promptApiKey],
  );

  const handleActiveAudioBlock = useCallback(
    (info: { chapterIndex: number; blockIdx: number; text: string; isPlaying: boolean } | null) => {
      if (book.format !== 'epub') return;
      if (!info || !info.isPlaying) {
        epub.highlightSpokenBlock(null);
        return;
      }
      epub.highlightSpokenBlock(info.text);
    },
    [book.format, epub],
  );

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
      {items.map((item) => {
        const isCurrent =
          Boolean(chapterLabel) && item.label.trim().toLowerCase() === chapterLabel.trim().toLowerCase();
        return (
          <li key={item.id}>
            <button
              type="button"
              onClick={() => {
                epub.goToTarget(item.href);
                closeOverlayCleanly(() => setShowToc(false));
              }}
              aria-current={isCurrent ? 'location' : undefined}
              className={`min-h-[40px] w-full rounded-xl px-3 py-2 text-left font-serif text-sm transition ${
                isCurrent
                  ? 'bg-paper-accentSoft font-medium text-paper-accent'
                  : 'text-paper-ink hover:bg-paper-surface hover:text-paper-accent'
              }`}
            >
              {item.label}
            </button>
            {item.subitems && item.subitems.length > 0 && renderTocList(item.subitems, depth + 1)}
          </li>
        );
      })}
    </ul>
  );

  const engineError = loadError || (book.format === 'epub' ? epub.error : pdf.error);
  const engineLoading = !engineError && (book.format === 'epub' ? !epub.isReady : pdf.isLoading);
  const isPaginatedEpub = book.format === 'epub' && (typography.readingFlow ?? 'paginated') === 'paginated';

  return (
    <div className="relative flex h-[100dvh] w-full flex-col overflow-hidden bg-paper-bg text-paper-ink">
      {/* Auto-hiding Top Bar */}
      <AnimatePresence>
        {chromeVisible && (
          <motion.header
            initial={{ y: -72, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -72, opacity: 0 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className="glass-surface absolute inset-x-0 top-0 z-30 border-b border-paper-hairline pt-safe"
          >
            <div className="mx-auto flex h-14 max-w-4xl items-center justify-between gap-2 px-3 py-2 sm:px-5">
              <div className="flex min-w-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={onBack}
                  aria-label="Back to library"
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-paper-ink transition hover:bg-paper-surface"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <div className="min-w-0">
                  <p className="truncate font-serif text-sm font-medium leading-tight text-paper-ink">
                    {book.title}
                  </p>
                  <p className="truncate font-mono text-[11px] text-paper-muted">
                    {chapterLabel || book.author}
                  </p>
                </div>
              </div>

              <div ref={headerControlsRef} className="relative flex shrink-0 items-center gap-0.5 sm:gap-1">
                {book.format === 'epub' && epub.toc.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowTypography(false);
                      setShowMoreMenu(false);
                      setShowToc(true);
                    }}
                    aria-label="Table of contents"
                    title="Table of contents"
                    className="inline-flex h-10 w-10 items-center justify-center rounded-full text-paper-muted transition hover:bg-paper-surface hover:text-paper-ink"
                  >
                    <List className="h-4 w-4" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void handleToggleBookmark()}
                  aria-label={currentSpotBookmark ? 'Remove bookmark' : 'Bookmark this spot'}
                  aria-pressed={Boolean(currentSpotBookmark)}
                  title={currentSpotBookmark ? 'Remove bookmark' : 'Bookmark this spot'}
                  className={`inline-flex h-10 w-10 items-center justify-center rounded-full transition ${
                    currentSpotBookmark
                      ? 'bg-paper-accentSoft text-paper-accent'
                      : 'text-paper-muted hover:bg-paper-surface hover:text-paper-ink'
                  }`}
                >
                  <Bookmark className={`h-4 w-4 ${currentSpotBookmark ? 'fill-current' : ''}`} />
                </button>

                {hasAudioKeys && (
                  <button
                    type="button"
                    onClick={toggleAudiobookPlayer}
                    title={showAudiobook ? 'Hide Story Audiobook' : 'Listen with Story Soundtrack'}
                    aria-label="Toggle Story Audiobook player"
                    className={`inline-flex h-10 w-10 items-center justify-center rounded-full transition ${
                      showAudiobook
                        ? 'bg-paper-accentSoft text-paper-accent'
                        : 'text-paper-muted hover:bg-paper-surface hover:text-paper-ink'
                    }`}
                  >
                    <Headphones className="h-4 w-4" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setShowTypography(false);
                    setShowMoreMenu(false);
                    setShowSearch(true);
                  }}
                  aria-label="Search inside book"
                  title="Search inside book"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full text-paper-muted transition hover:bg-paper-surface hover:text-paper-ink"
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
                  title="Typography and theme"
                  className={`inline-flex h-10 w-10 items-center justify-center rounded-full transition ${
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
                    aria-expanded={showMoreMenu}
                    className={`inline-flex h-10 w-10 items-center justify-center rounded-full transition ${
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
                        transition={{ duration: 0.14, ease: 'easeOut' }}
                        style={{ transformOrigin: 'top right' }}
                        className="glass-surface absolute right-0 top-12 z-40 w-60 rounded-2xl border border-paper-hairline p-1.5 shadow-popover"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setShowMoreMenu(false);
                            setCompanionTab('highlights');
                          }}
                          className="flex min-h-[40px] w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-paper-ink transition hover:bg-paper-surface"
                        >
                          <span className="inline-flex items-center gap-2.5">
                            <BookMarked className="h-4 w-4 text-paper-accent" />
                            <span>Notes &amp; Companion</span>
                          </span>
                          {savedWords.length + pinnedScenes.length + highlights.length > 0 && (
                            <span className="font-mono text-[11px] tabular-nums text-paper-muted">
                              {savedWords.length + pinnedScenes.length + highlights.length}
                            </span>
                          )}
                        </button>

                        {!hasAudioKeys && (
                          <button
                            type="button"
                            onClick={toggleAudiobookPlayer}
                            className="flex min-h-[40px] w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-paper-ink transition hover:bg-paper-surface"
                          >
                            <span className="inline-flex items-center gap-2.5">
                              <Headphones className="h-4 w-4 text-paper-muted" />
                              <span>Audiobook Player</span>
                            </span>
                            <span className="font-mono text-[10px] text-paper-muted">Setup</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => void handleOpenRecap(false)}
                          className="flex min-h-[40px] w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-paper-ink transition hover:bg-paper-surface"
                        >
                          <span className="inline-flex items-center gap-2.5">
                            <History className="h-4 w-4 text-paper-accent" />
                            <span>Catch me up (Recap)</span>
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setShowMoreMenu(false);
                            handleToggleSprint();
                          }}
                          className="flex min-h-[40px] w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-paper-ink transition hover:bg-paper-surface"
                        >
                          <span className="inline-flex items-center gap-2.5">
                            <Timer className="h-4 w-4 text-paper-accent" />
                            <span>
                              {sprintSecondsLeft === null
                                ? `Start ${sprintGoalMin}m Sprint`
                                : sprintRunning
                                  ? 'Pause Sprint'
                                  : 'Resume Sprint'}
                            </span>
                          </span>
                          {sprintSecondsLeft !== null && (
                            <span className="font-mono text-[11px] tabular-nums text-paper-accent">
                              {Math.floor(sprintSecondsLeft / 60)}:
                              {String(sprintSecondsLeft % 60).padStart(2, '0')}
                            </span>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            onXrayEnabledChange(!xrayEnabled);
                            setShowMoreMenu(false);
                          }}
                          className="flex min-h-[40px] w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-paper-ink transition hover:bg-paper-surface"
                        >
                          <span className="inline-flex items-center gap-2.5">
                            <ScanEye className="h-4 w-4 text-paper-muted" />
                            <span>Character Underlines</span>
                          </span>
                          <span className={`font-mono text-[11px] ${xrayEnabled ? 'text-paper-accent' : 'text-paper-muted'}`}>
                            {xrayEnabled ? 'ON' : 'OFF'}
                          </span>
                        </button>
                      </motion.div>
                    )}
                  </AnimatePresence>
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
              </div>
            </div>
          </motion.header>
        )}
      </AnimatePresence>

      {/* Main Reading Viewport */}
      <main className="relative flex-1 overflow-hidden">
        {engineLoading && (
          <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-paper-bg/85">
            <Loader2 className="h-5 w-5 animate-spin text-paper-accent" />
            <p className="font-mono text-xs uppercase tracking-widest text-paper-muted">
              Opening {book.format.toUpperCase()}...
            </p>
          </div>
        )}

        {engineError && (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center">
            <p className="font-serif text-xl text-paper-ink">Unable to open book</p>
            <p className="mt-2 max-w-md text-xs text-paper-muted">{engineError}</p>
            <button
              type="button"
              onClick={onBack}
              className="mt-5 min-h-[42px] rounded-full bg-paper-ink px-5 py-2 text-xs font-medium text-paper-bg"
            >
              Return to Library
            </button>
          </div>
        )}

        {book.format === 'epub' ? (
          <>
            {typography.beatMode && (
              <div className="relative z-10 h-full w-full">
                <BeatReaderView
                  chapters={bookChapters}
                  currentChapter={currentChapter}
                  typography={typography}
                  onChangeChapter={(spineIdx) => {
                    setCurrentChapter(spineIdx);
                    const tocMatch = epub.toc[spineIdx];
                    if (tocMatch?.href) epub.goToTarget(tocMatch.href);
                  }}
                  onListenFromText={(text) => handleListenFromText(text)}
                  onExitBeatMode={() => onTypographyChange({ ...typography, beatMode: false })}
                />
              </div>
            )}
            <div
              className={`fr-reader-surface relative flex h-full w-full items-center justify-center ${
                isPaginatedEpub ? 'pt-14 pb-16' : ''
              } ${typography.beatMode ? 'hidden' : ''}`}
            >
              <div ref={epubContainerRef} className="h-full w-full max-w-4xl" />
            </div>
          </>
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
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className="glass-surface absolute inset-x-0 bottom-0 z-30 border-t border-paper-hairline pb-safe"
          >
            <div className="mx-auto flex max-w-3xl items-center gap-2.5 px-3 py-2 sm:gap-3 sm:px-4">
              <button
                type="button"
                onClick={() =>
                  book.format === 'epub' ? epub.prevPage() : jumpToPdfPage(pdf.pageNumber - 1)
                }
                aria-label="Previous section or page"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-paper-hairline text-paper-ink transition hover:border-paper-accent"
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
                <div className="flex items-center justify-between gap-2 font-mono text-[11px] tabular-nums text-paper-muted">
                  <span className="truncate">
                    {book.format === 'pdf' && pdf.totalPages > 0
                      ? `Page ${pdf.pageNumber} of ${pdf.totalPages}`
                      : isPaginatedEpub && displayedTotal > 1
                        ? `${chapterLabel || 'Chapter'} · p. ${displayedPage}/${displayedTotal}`
                        : chapterLabel || (isPaginatedEpub ? 'Pages' : 'Scroll')}
                  </span>
                  <span className="shrink-0">
                    {chapterMinutesLeft !== null
                      ? `~${chapterMinutesLeft}m in ch · `
                      : remainingMinutes !== null
                        ? `~${remainingMinutes}m left · `
                        : ''}
                    {percentage}%
                  </span>
                </div>
              </div>

              {sprintSecondsLeft !== null && (
                <button
                  type="button"
                  onClick={() => {
                    if (sprintRunning) {
                      setSprintRunning(false);
                    } else {
                      const nextGoal = sprintGoalMin === 5 ? 10 : sprintGoalMin === 10 ? 15 : 5;
                      setSprintGoalMin(nextGoal);
                      setSprintSecondsLeft(nextGoal * 60);
                      setSprintRunning(true);
                    }
                  }}
                  title={sprintRunning ? 'Tap to pause sprint' : 'Tap to cycle 5m/10m/15m sprint'}
                  className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full border border-paper-accent/50 bg-paper-accentSoft px-2.5 font-mono text-[11px] font-medium tabular-nums text-paper-ink"
                >
                  <Timer className="h-3.5 w-3.5 text-paper-accent" />
                  <span>
                    {Math.floor(sprintSecondsLeft / 60)}:
                    {String(sprintSecondsLeft % 60).padStart(2, '0')}
                  </span>
                </button>
              )}

              {book.format === 'pdf' && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setPdfZoom((z) => Math.max(0.7, Number((z - 0.15).toFixed(2))))}
                    aria-label="Zoom out"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-paper-hairline text-paper-muted hover:text-paper-ink"
                  >
                    <ZoomOut className="h-3.5 w-3.5" />
                  </button>
                  <span className="hidden w-11 text-center font-mono text-[11px] tabular-nums text-paper-muted sm:inline-block">
                    {Math.round(pdfZoom * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setPdfZoom((z) => Math.min(2.4, Number((z + 0.15).toFixed(2))))}
                    aria-label="Zoom in"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-paper-hairline text-paper-muted hover:text-paper-ink"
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
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-paper-hairline text-paper-ink transition hover:border-paper-accent"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </motion.footer>
        )}
      </AnimatePresence>

      {/* Brief bookmark confirmation toast */}
      <div aria-live="polite" aria-atomic="true">
        <AnimatePresence>
          {bookmarkToast && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="glass-surface fixed left-1/2 top-16 z-40 -translate-x-1/2 rounded-full border border-paper-accent/40 px-4 py-1.5 font-mono text-xs text-paper-ink shadow-popover"
            >
              {bookmarkToast}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Story Audiobook + Soundtrack Dock */}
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
            onActiveBlockChange={handleActiveAudioBlock}
            onSavePrefs={onAudiobookPrefsChange}
            onOpenSettings={onOpenSettings}
            onClose={() => setShowAudiobook(false)}
          />
        )}
      </AnimatePresence>

      {/* Single-Word Dictionary Popover */}
      <AnimatePresence>
        {selection && selection.isSingleWord && !visualizeExcerpt && (
          <DictionaryPopover
            selection={selection}
            matchedEntity={matchedSelectionEntity}
            isWordSaved={isWordSaved}
            onSaveWord={handleSaveWord}
            onHighlightWord={() => void handleHighlightSelection('amber')}
            onOpenMatchedEntity={(entity) => {
              setSelection(null);
              setActiveEntity(entity);
            }}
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
            onSimplify={() => void handleSimplifySelection(selection)}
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

      {/* Character & Location Entity X-Ray Sheet */}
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
                rect: {
                  left: window.innerWidth / 2,
                  top: window.innerHeight / 2,
                  right: window.innerWidth / 2,
                  bottom: window.innerHeight / 2,
                  width: 1,
                  height: 1,
                },
              };
              setActiveEntity(null);
              setSelection({ ...fallback, text: word, isSingleWord: true });
            }}
            onClose={() => closeOverlayCleanly(() => setActiveEntity(null))}
          />
        )}
      </AnimatePresence>

      {/* Visualize Scene Sheet */}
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
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="reader-search-title"
            className="fixed inset-0 z-50 flex justify-end"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => closeOverlayCleanly(() => setShowSearch(false))}
              className="fixed inset-0 bg-black/40 backdrop-blur-[2px]"
            />
            <motion.aside
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ duration: 0.22, ease: 'easeOut' }}
              className="relative z-10 flex h-full w-full max-w-[380px] flex-col border-l border-paper-hairline bg-paper-bg text-paper-ink shadow-popover"
            >
              <div className="flex items-center justify-between border-b border-paper-hairline px-5 py-4 pt-safe">
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-wider text-paper-muted">
                    Search Book
                  </p>
                  <h2 id="reader-search-title" className="truncate font-serif text-base font-medium">
                    {book.title}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => closeOverlayCleanly(() => setShowSearch(false))}
                  aria-label="Close search"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full text-paper-muted hover:bg-paper-surface"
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
                    className="min-h-[40px] flex-1 rounded-xl border border-paper-hairline bg-paper-surface/60 px-3 py-2 text-xs text-paper-ink focus:border-paper-accent"
                  />
                  <button
                    type="submit"
                    disabled={searching || searchQuery.trim().length < 2}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-paper-accent px-4 py-2 text-xs font-semibold text-paper-accentInk disabled:opacity-50"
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
                          <span className="font-mono text-[11px] uppercase tracking-wider text-paper-accent">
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
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="reader-toc-title"
            className="fixed inset-0 z-50 flex justify-start"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => closeOverlayCleanly(() => setShowToc(false))}
              className="fixed inset-0 bg-black/40 backdrop-blur-[2px]"
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.22, ease: 'easeOut' }}
              className="relative z-10 flex h-full w-full max-w-[340px] flex-col border-r border-paper-hairline bg-paper-bg text-paper-ink shadow-popover"
            >
              <div className="flex items-center justify-between border-b border-paper-hairline px-5 py-4 pt-safe">
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-wider text-paper-muted">
                    Table of Contents
                  </p>
                  <h2 id="reader-toc-title" className="truncate font-serif text-base font-medium">
                    {book.title}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => closeOverlayCleanly(() => setShowToc(false))}
                  aria-label="Close contents"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full text-paper-muted hover:bg-paper-surface"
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

      {/* Spoiler-safe "Previously on..." Recap Sheet */}
      <AnimatePresence>
        {showRecap && (
          <RecapSheet
            bookTitle={book.title}
            chapterLabel={chapterLabel}
            loading={recapLoading}
            recap={recapResult}
            onRefresh={() => void handleOpenRecap(true)}
            onClose={() => closeOverlayCleanly(() => setShowRecap(false))}
          />
        )}
      </AnimatePresence>

      {/* Plain-English Passage Simplifier Sheet */}
      <AnimatePresence>
        {simplifyExcerpt && (
          <SimplifySheet
            passage={simplifyExcerpt}
            loading={simplifyLoading}
            result={simplifyResult}
            onListenFromHere={() => handleListenFromText(simplifyExcerpt)}
            onClose={() => closeOverlayCleanly(() => setSimplifyExcerpt(null))}
          />
        )}
      </AnimatePresence>

      {/* Reading Companion Drawer */}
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
            onUpdateHighlightNote={handleUpdateHighlightNote}
            onJumpToHighlight={handleJumpToHighlight}
            onClose={() => closeOverlayCleanly(() => setCompanionTab(null))}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
