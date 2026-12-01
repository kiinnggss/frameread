import { useCallback, useEffect, useRef, useState } from 'react';
import ePub, { type Book, type Contents, type NavItem, type Rendition } from 'epubjs';
import type {
  HighlightRecord,
  ReaderTheme,
  SelectionContext,
  SelectionRect,
  TocItem,
  TypographySettings,
} from '../types';

export interface EpubLocationState {
  cfi: string;
  percentage: number;
  chapterLabel: string;
  displayedPage: number;
  displayedTotal: number;
}

interface UseEpubEngineOptions {
  containerRef: React.RefObject<HTMLDivElement | null>;
  blob: Blob | null;
  initialCfi: string | null;
  theme: ReaderTheme;
  typography: TypographySettings;
  highlights: HighlightRecord[];
  onLocationChange: (loc: EpubLocationState) => void;
  onSelect: (selection: SelectionContext | null) => void;
  onCenterTap: () => void;
}

interface ThemePalette {
  bg: string;
  ink: string;
  muted: string;
  accent: string;
  selectionBg: string;
}

const THEME_PALETTES: Record<ReaderTheme, ThemePalette> = {
  paper: {
    bg: '#F8F5EE',
    ink: '#1A1917',
    muted: '#6E6A63',
    accent: '#5B3DF5',
    selectionBg: 'rgba(91, 61, 245, 0.22)',
  },
  obsidian: {
    bg: '#0D0D0F',
    ink: '#EAE8E3',
    muted: '#93908A',
    accent: '#8B74FF',
    selectionBg: 'rgba(139, 116, 255, 0.30)',
  },
  sepia: {
    bg: '#EFE6D5',
    ink: '#2C241B',
    muted: '#6E5F4F',
    accent: '#5B3DF5',
    selectionBg: 'rgba(91, 61, 245, 0.22)',
  },
};

function mapToc(items: NavItem[] | undefined): TocItem[] {
  if (!Array.isArray(items)) return [];
  return items.map((item, idx) => ({
    id: item.id || `toc-${idx}-${item.href}`,
    href: item.href,
    label: (item.label || 'Untitled Section').trim(),
    subitems: item.subitems && item.subitems.length > 0 ? mapToc(item.subitems) : undefined,
  }));
}

function extractSurroundingSentence(range: Range): string {
  const selected = range.toString().replace(/\s+/g, ' ').trim();
  let container: Node | null = range.commonAncestorContainer;
  while (container && container.nodeType !== Node.ELEMENT_NODE) {
    container = container.parentNode;
  }
  const el = container as Element | null;
  const block = el?.closest('p, li, blockquote, div, h1, h2, h3, h4') ?? el;
  const fullText = (block?.textContent || selected).replace(/\s+/g, ' ').trim();
  if (!fullText) return selected;

  const sentences = fullText.split(/(?<=[.!?])\s+/);
  const lowerSelected = selected.toLowerCase();
  const hit = sentences.find((s) => s.toLowerCase().includes(lowerSelected));
  return (hit || fullText).slice(0, 420);
}

/**
 * Translate a DOMRect measured inside an EPUB iframe document into
 * normalized top-level viewport coordinates so popovers align accurately on mobile.
 */
function translateIframeRectToViewport(iframe: HTMLIFrameElement, rangeRect: DOMRect): SelectionRect {
  const iframeRect = iframe.getBoundingClientRect();
  const top = iframeRect.top + rangeRect.top;
  const left = iframeRect.left + rangeRect.left;
  return {
    top,
    left,
    right: left + rangeRect.width,
    bottom: top + rangeRect.height,
    width: rangeRect.width,
    height: rangeRect.height,
  };
}

function injectEditorialStyles(doc: Document, theme: ReaderTheme, typography: TypographySettings): void {
  const palette = THEME_PALETTES[theme];
  const fontStack =
    typography.fontFamily === 'serif'
      ? '"Newsreader", Georgia, Cambria, "Times New Roman", serif'
      : '"Plus Jakarta Sans", system-ui, -apple-system, sans-serif';

  // Ensure Google Fonts stylesheet is linked in the iframe document head
  if (doc.head && !doc.getElementById('frameread-fonts')) {
    const link = doc.createElement('link');
    link.id = 'frameread-fonts';
    link.rel = 'stylesheet';
    link.href =
      'https://fonts.googleapis.com/css2?family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,500;0,6..72,600;1,6..72,400&family=Plus+Jakarta+Sans:wght@400;500;600&display=swap';
    doc.head.appendChild(link);
  }

  let styleEl = doc.getElementById('frameread-theme-style') as HTMLStyleElement | null;
  if (!styleEl && doc.head) {
    styleEl = doc.createElement('style');
    styleEl.id = 'frameread-theme-style';
    doc.head.appendChild(styleEl);
  }
  if (!styleEl) return;

  styleEl.textContent = `
    html, body {
      background: ${palette.bg} !important;
      color: ${palette.ink} !important;
      font-family: ${fontStack} !important;
      font-size: ${typography.fontSize}px !important;
      line-height: ${typography.lineHeight} !important;
      -webkit-font-smoothing: antialiased;
      text-rendering: optimizeLegibility;
      transition: background-color 180ms ease, color 180ms ease;
    }
    body {
      max-width: ${typography.columnWidth}ch !important;
      margin-left: auto !important;
      margin-right: auto !important;
      padding-top: 24px !important;
      padding-bottom: 36px !important;
      padding-left: 20px !important;
      padding-right: 20px !important;
      box-sizing: border-box !important;
    }
    p, li, blockquote, span, div {
      color: inherit !important;
      font-family: inherit !important;
      line-height: inherit !important;
    }
    h1, h2, h3, h4, h5 {
      color: ${palette.ink} !important;
      font-family: "Newsreader", Georgia, serif !important;
      font-weight: 500 !important;
      letter-spacing: -0.015em;
    }
    a {
      color: ${palette.accent} !important;
      text-decoration: none;
    }
    img, svg {
      max-width: 100% !important;
      height: auto !important;
    }
    ::selection {
      background: ${palette.selectionBg} !important;
    }
  `;
}

export function useEpubEngine({
  containerRef,
  blob,
  initialCfi,
  theme,
  typography,
  highlights,
  onLocationChange,
  onSelect,
  onCenterTap,
}: UseEpubEngineOptions) {
  const [isReady, setIsReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toc, setToc] = useState<TocItem[]>([]);
  const [locationsReady, setLocationsReady] = useState(false);

  const bookRef = useRef<Book | null>(null);
  const renditionRef = useRef<Rendition | null>(null);
  const appliedHighlightsRef = useRef<Set<string>>(new Set());
  const themeRef = useRef(theme);
  const typographyRef = useRef(typography);
  const callbacksRef = useRef({ onLocationChange, onSelect, onCenterTap });

  themeRef.current = theme;
  typographyRef.current = typography;
  callbacksRef.current = { onLocationChange, onSelect, onCenterTap };

  const applyThemeToAllContents = useCallback(() => {
    const rendition = renditionRef.current;
    if (!rendition) return;
    const rawContents = rendition.getContents() as unknown;
    const list: Contents[] = Array.isArray(rawContents)
      ? (rawContents as Contents[])
      : rawContents
        ? [rawContents as Contents]
        : [];
    for (const c of list) {
      if (c?.document) {
        injectEditorialStyles(c.document, themeRef.current, typographyRef.current);
      }
    }
  }, []);

  const syncHighlights = useCallback((records: HighlightRecord[]) => {
    const rendition = renditionRef.current;
    if (!rendition) return;

    const desired = new Set(records.filter((h) => h.cfiRange).map((h) => h.cfiRange as string));

    // Remove deleted highlights
    for (const existingCfi of Array.from(appliedHighlightsRef.current)) {
      if (!desired.has(existingCfi)) {
        try {
          rendition.annotations.remove(existingCfi, 'highlight');
        } catch {
          // Ignore if already detached
        }
        appliedHighlightsRef.current.delete(existingCfi);
      }
    }

    // Add missing highlights
    for (const record of records) {
      if (!record.cfiRange || appliedHighlightsRef.current.has(record.cfiRange)) continue;
      const fill =
        record.color === 'amber'
          ? 'rgba(217, 155, 67, 0.34)'
          : record.color === 'sage'
            ? 'rgba(93, 148, 108, 0.32)'
            : 'rgba(139, 116, 255, 0.30)';
      try {
        rendition.annotations.highlight(record.cfiRange, {}, undefined, 'fr-highlight', {
          fill,
          'fill-opacity': '0.35',
          'mix-blend-mode': 'multiply',
        });
        appliedHighlightsRef.current.add(record.cfiRange);
      } catch {
        // Skip invalid CFI ranges
      }
    }
  }, []);

  // Re-apply theme & typography seamlessly on change
  useEffect(() => {
    applyThemeToAllContents();
  }, [theme, typography, applyThemeToAllContents]);

  // Re-sync highlights when list changes
  useEffect(() => {
    if (isReady) {
      syncHighlights(highlights);
    }
  }, [highlights, isReady, syncHighlights]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !blob) return;

    let cancelled = false;
    setIsReady(false);
    setError(null);
    setLocationsReady(false);
    appliedHighlightsRef.current.clear();

    const init = async () => {
      try {
        const arrayBuffer = await blob.arrayBuffer();
        if (cancelled) return;

        container.innerHTML = '';
        const book = ePub(arrayBuffer);
        bookRef.current = book;

        const rendition = book.renderTo(container, {
          width: '100%',
          height: '100%',
          flow: 'paginated',
          manager: 'default',
          spread: 'none',
          allowScriptedContent: false,
        });
        renditionRef.current = rendition;

        // Wire content hooks for CSS injection, touch swipe, tap zones, and accurate iframe selection coordinates
        rendition.hooks.content.register((contents: Contents) => {
          const doc = contents.document;
          const win = contents.window;
          injectEditorialStyles(doc, themeRef.current, typographyRef.current);

          let touchStartX = 0;
          let touchStartY = 0;
          let touchStartTime = 0;

          const getHostIframe = (): HTMLIFrameElement | null => {
            const iframes = container.querySelectorAll('iframe');
            for (const frame of Array.from(iframes)) {
              if (frame.contentDocument === doc || frame.contentWindow === win) {
                return frame;
              }
            }
            return container.querySelector('iframe');
          };

          const emitSelectionIfPresent = () => {
            const sel = win.getSelection();
            if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
              return false;
            }
            const rawText = sel.toString().replace(/\s+/g, ' ').trim();
            if (!rawText) return false;

            const range = sel.getRangeAt(0);
            const rawRect = range.getBoundingClientRect();
            if (rawRect.width === 0 && rawRect.height === 0) return false;

            const iframe = getHostIframe();
            if (!iframe) return false;

            const viewportRect = translateIframeRectToViewport(iframe, rawRect);
            const words = rawText.split(/\s+/).filter(Boolean);
            const sentence = extractSurroundingSentence(range);
            let cfiRange: string | undefined;
            try {
              cfiRange = contents.cfiFromRange(range);
            } catch {
              cfiRange = undefined;
            }

            callbacksRef.current.onSelect({
              text: rawText,
              wordCount: words.length,
              isSingleWord: words.length === 1,
              sentence,
              rect: viewportRect,
              cfiRange,
            });
            return true;
          };

          // Handle desktop selection release
          doc.addEventListener('mouseup', () => {
            window.setTimeout(() => {
              const sel = win.getSelection();
              if (!sel || sel.isCollapsed) return;
              emitSelectionIfPresent();
            }, 35);
          });

          // Handle mobile/touch selection changes (debounced so Android drag handles settle)
          let selTimer: number | null = null;
          doc.addEventListener('selectionchange', () => {
            if (selTimer) window.clearTimeout(selTimer);
            selTimer = window.setTimeout(() => {
              const sel = win.getSelection();
              if (!sel || sel.isCollapsed) {
                return;
              }
              emitSelectionIfPresent();
            }, 220);
          });

          // Touch swipe + tap zone navigation
          doc.addEventListener(
            'touchstart',
            (ev: TouchEvent) => {
              if (ev.touches.length !== 1) return;
              touchStartX = ev.touches[0].clientX;
              touchStartY = ev.touches[0].clientY;
              touchStartTime = Date.now();
            },
            { passive: true },
          );

          doc.addEventListener(
            'touchend',
            (ev: TouchEvent) => {
              if (ev.changedTouches.length !== 1) return;
              const sel = win.getSelection();
              if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) {
                return;
              }
              const dx = ev.changedTouches[0].clientX - touchStartX;
              const dy = ev.changedTouches[0].clientY - touchStartY;
              const dt = Date.now() - touchStartTime;

              if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4 && dt < 650) {
                callbacksRef.current.onSelect(null);
                if (dx < 0) {
                  void rendition.next();
                } else {
                  void rendition.prev();
                }
              }
            },
            { passive: true },
          );

          // Click tap zones (left 22% prev, right 22% next, center toggles chrome)
          doc.addEventListener('click', (ev: MouseEvent) => {
            const target = ev.target as HTMLElement | null;
            if (target?.closest('a')) return;

            const sel = win.getSelection();
            if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) {
              return;
            }

            const iframe = getHostIframe();
            const width = iframe ? iframe.getBoundingClientRect().width : window.innerWidth;
            const x = ev.clientX;
            const ratio = width > 0 ? x / width : 0.5;

            callbacksRef.current.onSelect(null);
            if (ratio < 0.22) {
              void rendition.prev();
            } else if (ratio > 0.78) {
              void rendition.next();
            } else {
              callbacksRef.current.onCenterTap();
            }
          });
        });

        // Track location updates
        rendition.on('relocated', (location: { start: { cfi: string; href: string; percentage?: number; displayed?: { page: number; total: number } } }) => {
          if (cancelled) return;
          const cfi = location.start.cfi;
          const pctFromLocations =
            book.locations.length() > 0 ? book.locations.percentageFromCfi(cfi) : (location.start.percentage ?? 0);
          const percentage = Math.max(0, Math.min(100, Math.round((pctFromLocations || 0) * 100)));

          let chapterLabel = '';
          const href = location.start.href || '';
          const flatToc = book.navigation?.toc ?? [];
          const found = flatToc.find((t) => href && (t.href.includes(href) || href.includes(t.href.split('#')[0])));
          if (found) chapterLabel = found.label.trim();

          callbacksRef.current.onLocationChange({
            cfi,
            percentage,
            chapterLabel,
            displayedPage: location.start.displayed?.page ?? 1,
            displayedTotal: location.start.displayed?.total ?? 1,
          });
        });

        await book.ready;
        if (cancelled) return;

        const nav = await book.loaded.navigation;
        if (!cancelled) {
          setToc(mapToc(nav.toc));
        }

        await rendition.display(initialCfi || undefined);
        if (cancelled) return;

        setIsReady(true);
        applyThemeToAllContents();
        syncHighlights(highlights);

        // Generate locations asynchronously for smooth percentage scrubbing
        book.locations
          .generate(1200)
          .then(() => {
            if (!cancelled) {
              setLocationsReady(true);
            }
          })
          .catch(() => {});
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to render this EPUB file.');
        }
      }
    };

    void init();

    // Handle responsive resize cleanly
    const resizeObserver = new ResizeObserver(() => {
      const rendition = renditionRef.current;
      if (!rendition || !container) return;
      const rect = container.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        try {
          rendition.resize(rect.width, rect.height);
        } catch {
          // Ignore resize before mount settles
        }
      }
    });
    resizeObserver.observe(container);

    return () => {
      cancelled = true;
      resizeObserver.disconnect();
      try {
        renditionRef.current?.destroy();
      } catch {
        // Ignore teardown errors
      }
      try {
        bookRef.current?.destroy();
      } catch {
        // Ignore teardown errors
      }
      renditionRef.current = null;
      bookRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blob]);

  const nextPage = useCallback(() => {
    callbacksRef.current.onSelect(null);
    void renditionRef.current?.next();
  }, []);

  const prevPage = useCallback(() => {
    callbacksRef.current.onSelect(null);
    void renditionRef.current?.prev();
  }, []);

  const goToTarget = useCallback((target: string) => {
    callbacksRef.current.onSelect(null);
    void renditionRef.current?.display(target);
  }, []);

  const goToPercentage = useCallback((pct: number) => {
    const book = bookRef.current;
    const rendition = renditionRef.current;
    if (!book || !rendition) return;
    callbacksRef.current.onSelect(null);
    const clamped = Math.max(0, Math.min(1, pct / 100));
    if (book.locations.length() > 0) {
      const cfi = book.locations.cfiFromPercentage(clamped);
      if (cfi) {
        void rendition.display(cfi);
        return;
      }
    }
    const spineItems = (book.spine as unknown as { items?: Array<{ href: string }> })?.items ?? [];
    if (spineItems.length > 0) {
      const index = Math.min(spineItems.length - 1, Math.floor(clamped * spineItems.length));
      void rendition.display(spineItems[index].href);
    }
  }, []);

  const clearSelection = useCallback(() => {
    const rendition = renditionRef.current;
    if (!rendition) return;
    const rawContents = rendition.getContents() as unknown;
    const list: Contents[] = Array.isArray(rawContents)
      ? (rawContents as Contents[])
      : rawContents
        ? [rawContents as Contents]
        : [];
    for (const c of list) {
      c?.window?.getSelection()?.removeAllRanges();
    }
  }, []);

  return {
    isReady,
    error,
    toc,
    locationsReady,
    nextPage,
    prevPage,
    goToTarget,
    goToPercentage,
    clearSelection,
  };
}
