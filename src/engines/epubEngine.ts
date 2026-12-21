import { useCallback, useEffect, useRef, useState } from 'react';
import ePub, { type Book, type Contents, type NavItem, type Rendition } from 'epubjs';
import type {
  HighlightRecord,
  ReaderTheme,
  SearchMatch,
  SelectionContext,
  SelectionRect,
  StoryEntityRecord,
  TocItem,
  TypographySettings,
} from '../types';

export interface EpubLocationState {
  cfi: string;
  percentage: number;
  chapterIndex: number;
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
  entities?: StoryEntityRecord[];
  xrayEnabled?: boolean;
  onLocationChange: (loc: EpubLocationState) => void;
  onSelect: (selection: SelectionContext | null) => void;
  onEntityTap?: (entityId: string) => void;
  onCenterTap: () => void;
  onScrollDown?: () => void;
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
    accent: '#B5841F',
    selectionBg: 'rgba(181, 132, 31, 0.22)',
  },
  obsidian: {
    bg: '#0D0D0F',
    ink: '#EAE8E3',
    muted: '#93908A',
    accent: '#E8CA68',
    selectionBg: 'rgba(232, 202, 104, 0.28)',
  },
  sepia: {
    bg: '#EFE6D5',
    ink: '#2C241B',
    muted: '#6E5F4F',
    accent: '#A67617',
    selectionBg: 'rgba(166, 118, 23, 0.22)',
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
 * normalized top-level viewport coordinates so desktop popovers align accurately.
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

  if (doc.head && !doc.getElementById('frameread-fonts')) {
    const link = doc.createElement('link');
    link.id = 'frameread-fonts';
    link.rel = 'stylesheet';
    const base = typeof window !== 'undefined' ? `${window.location.origin}${import.meta.env.BASE_URL}` : '/';
    link.href = `${base}fonts.css`;
    doc.head.appendChild(link);
  }

  let styleEl = doc.getElementById('frameread-theme-style') as HTMLStyleElement | null;
  if (!styleEl && doc.head) {
    styleEl = doc.createElement('style');
    styleEl.id = 'frameread-theme-style';
    doc.head.appendChild(styleEl);
  }
  if (!styleEl) return;

  const isPaginated = typography.readingFlow === 'paginated';
  styleEl.textContent = `
    html, body {
      background: ${palette.bg} !important;
      color: ${palette.ink} !important;
      font-family: ${fontStack} !important;
      font-size: ${typography.fontSize}px !important;
      line-height: ${typography.lineHeight} !important;
      -webkit-font-smoothing: antialiased;
      text-rendering: optimizeLegibility;
      -webkit-touch-callout: none !important;
      transition: background-color 180ms ease, color 180ms ease;
    }
    body {
      max-width: ${typography.columnWidth}ch !important;
      margin-left: auto !important;
      margin-right: auto !important;
      padding-top: ${isPaginated ? '20px' : '64px'} !important;
      padding-bottom: ${isPaginated ? '20px' : '72px'} !important;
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
    .fr-entity-link {
      border-bottom: 1.5px dotted ${palette.accent};
      cursor: pointer;
      border-radius: 2px;
      padding-bottom: 1px;
      transition: background-color 140ms ease;
    }
    .fr-entity-link:active,
    .fr-entity-link:hover {
      background-color: ${palette.selectionBg};
    }
    b.fr-bionic {
      font-weight: 700 !important;
      letter-spacing: -0.005em;
    }
    body.fr-spotlight-active p,
    body.fr-spotlight-active li,
    body.fr-spotlight-active blockquote {
      opacity: 0.34;
      transition: opacity 180ms ease, border-color 180ms ease, padding-left 180ms ease;
    }
    body.fr-spotlight-active .fr-p-focused {
      opacity: 1 !important;
      border-left: 2px solid ${palette.accent};
      padding-left: 10px;
    }
    .fr-readalong-active {
      background-color: ${palette.selectionBg} !important;
      border-radius: 6px;
      box-shadow: 0 0 0 4px ${palette.selectionBg};
      transition: background-color 220ms ease;
    }
  `;
}

function clearBionicReading(doc: Document): void {
  const nodes = Array.from(doc.querySelectorAll('b.fr-bionic'));
  for (const b of nodes) {
    const parent = b.parentNode;
    if (!parent) continue;
    parent.replaceChild(doc.createTextNode(b.textContent || ''), b);
    parent.normalize();
  }
}

function applyBionicReading(doc: Document, enabled: boolean): void {
  if (!doc.body) return;
  clearBionicReading(doc);
  if (!enabled) return;

  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      const tag = parent.tagName;
      if (
        tag === 'SCRIPT' ||
        tag === 'STYLE' ||
        tag === 'CODE' ||
        tag === 'PRE' ||
        tag === 'B' ||
        tag === 'STRONG' ||
        parent.classList.contains('fr-bionic')
      ) {
        return NodeFilter.FILTER_REJECT;
      }
      if (!node.nodeValue || !/[a-zA-Z]{3,}/.test(node.nodeValue)) {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  const textNodes: Text[] = [];
  let n: Node | null;
  while ((n = walker.nextNode())) {
    textNodes.push(n as Text);
  }

  for (const textNode of textNodes) {
    const val = textNode.nodeValue || '';
    const tokens = val.split(/(\s+)/);
    const frag = doc.createDocumentFragment();
    let changed = false;

    for (const token of tokens) {
      const match = token.match(/^([^a-zA-Z]*)([a-zA-Z]{3,})([^a-zA-Z]*)$/);
      if (!match) {
        frag.appendChild(doc.createTextNode(token));
        continue;
      }
      changed = true;
      const [, lead, word, trail] = match;
      const splitAt = Math.max(1, Math.ceil(word.length * 0.42));
      if (lead) frag.appendChild(doc.createTextNode(lead));
      const b = doc.createElement('b');
      b.className = 'fr-bionic';
      b.textContent = word.slice(0, splitAt);
      frag.appendChild(b);
      frag.appendChild(doc.createTextNode(word.slice(splitAt) + trail));
    }

    if (changed) {
      textNode.parentNode?.replaceChild(frag, textNode);
    }
  }
}

function applyParagraphSpotlight(doc: Document, enabled: boolean): void {
  if (!doc.body) return;
  if (!enabled) {
    doc.body.classList.remove('fr-spotlight-active');
    doc.querySelectorAll('.fr-p-focused').forEach((el) => el.classList.remove('fr-p-focused'));
    return;
  }

  doc.body.classList.add('fr-spotlight-active');
  if (!doc.querySelector('.fr-p-focused')) {
    const first = Array.from(doc.querySelectorAll('p, blockquote, li')).find(
      (el) => (el.textContent || '').trim().length > 20,
    );
    first?.classList.add('fr-p-focused');
  }

  if (!doc.body.dataset.frSpotlightBound) {
    doc.body.dataset.frSpotlightBound = '1';
    doc.addEventListener('click', (ev: MouseEvent) => {
      if (!doc.body.classList.contains('fr-spotlight-active')) return;
      const target = ev.target as Element | null;
      const block = target?.closest('p, blockquote, li');
      if (!block) return;
      doc.querySelectorAll('.fr-p-focused').forEach((el) => el.classList.remove('fr-p-focused'));
      block.classList.add('fr-p-focused');
    });
  }
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function clearEntityAnnotations(doc: Document): void {
  const spans = Array.from(doc.querySelectorAll('span.fr-entity-link'));
  for (const span of spans) {
    const parent = span.parentNode;
    if (!parent) continue;
    parent.replaceChild(doc.createTextNode(span.textContent || ''), span);
    parent.normalize();
  }
}

/**
 * Wrap known Story Bible character & location names inside an EPUB iframe document
 * with subtle single-tap `.fr-entity-link` spans so tapping them bypasses Android's highlight popup.
 */
function annotateEntitiesInDocument(
  doc: Document,
  entities: StoryEntityRecord[],
  enabled: boolean,
): void {
  if (!doc.body) return;
  clearEntityAnnotations(doc);
  if (!enabled || entities.length === 0) return;

  const termToId = new Map<string, string>();
  const terms: string[] = [];

  for (const entity of entities) {
    const candidates = [entity.canonicalName, ...entity.aliases];
    for (const raw of candidates) {
      const clean = raw.trim();
      if (clean.length < 4) continue;
      const key = clean.toLowerCase();
      if (!termToId.has(key)) {
        termToId.set(key, entity.id);
        terms.push(clean);
      }
    }
  }

  if (terms.length === 0) return;
  // Longest names first so "Mr. Sherlock Holmes" matches before "Holmes"
  terms.sort((a, b) => b.length - a.length);
  const regex = new RegExp(`\\b(${terms.slice(0, 60).map(escapeRegExp).join('|')})\\b`, 'g');

  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      const tag = parent.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'A' || parent.classList.contains('fr-entity-link')) {
        return NodeFilter.FILTER_REJECT;
      }
      if (!node.nodeValue || node.nodeValue.trim().length < 4) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  const textNodes: Text[] = [];
  let n: Node | null;
  while ((n = walker.nextNode())) {
    textNodes.push(n as Text);
  }

  for (const textNode of textNodes) {
    const value = textNode.nodeValue || '';
    regex.lastIndex = 0;
    if (!regex.test(value)) continue;
    regex.lastIndex = 0;

    const frag = doc.createDocumentFragment();
    let lastIdx = 0;
    let match: RegExpExecArray | null;

    while ((match = regex.exec(value)) !== null) {
      const matchedText = match[0];
      const entityId = termToId.get(matchedText.toLowerCase());
      if (!entityId) continue;

      if (match.index > lastIdx) {
        frag.appendChild(doc.createTextNode(value.slice(lastIdx, match.index)));
      }
      const span = doc.createElement('span');
      span.className = 'fr-entity-link';
      span.setAttribute('data-entity-id', entityId);
      span.textContent = matchedText;
      frag.appendChild(span);
      lastIdx = match.index + matchedText.length;
    }

    if (lastIdx > 0) {
      if (lastIdx < value.length) {
        frag.appendChild(doc.createTextNode(value.slice(lastIdx)));
      }
      textNode.parentNode?.replaceChild(frag, textNode);
    }
  }
}

export function useEpubEngine({
  containerRef,
  blob,
  initialCfi,
  theme,
  typography,
  highlights,
  entities = [],
  xrayEnabled = true,
  onLocationChange,
  onSelect,
  onEntityTap,
  onCenterTap,
  onScrollDown,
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
  const entitiesRef = useRef(entities);
  const xrayEnabledRef = useRef(xrayEnabled);
  const callbacksRef = useRef({ onLocationChange, onSelect, onEntityTap, onCenterTap, onScrollDown });

  themeRef.current = theme;
  typographyRef.current = typography;
  entitiesRef.current = entities;
  xrayEnabledRef.current = xrayEnabled;
  callbacksRef.current = { onLocationChange, onSelect, onEntityTap, onCenterTap, onScrollDown };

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
        applyBionicReading(c.document, Boolean(typographyRef.current.bionicReading));
        applyParagraphSpotlight(c.document, Boolean(typographyRef.current.paragraphSpotlight));
      }
    }
  }, []);

  const applyEntityLinksToAllContents = useCallback(() => {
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
        clearBionicReading(c.document);
        annotateEntitiesInDocument(c.document, entitiesRef.current, xrayEnabledRef.current);
        applyBionicReading(c.document, Boolean(typographyRef.current.bionicReading));
      }
    }
  }, []);

  const syncHighlights = useCallback((records: HighlightRecord[]) => {
    const rendition = renditionRef.current;
    if (!rendition) return;

    const desired = new Set(records.filter((h) => h.cfiRange).map((h) => h.cfiRange as string));

    for (const existingCfi of Array.from(appliedHighlightsRef.current)) {
      if (!desired.has(existingCfi)) {
        try {
          rendition.annotations.remove(existingCfi, 'highlight');
        } catch {
          // Ignore detached annotations
        }
        appliedHighlightsRef.current.delete(existingCfi);
      }
    }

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

  useEffect(() => {
    applyThemeToAllContents();
  }, [theme, typography, applyThemeToAllContents]);

  useEffect(() => {
    if (isReady) {
      applyEntityLinksToAllContents();
    }
  }, [entities, xrayEnabled, isReady, applyEntityLinksToAllContents]);

  useEffect(() => {
    if (isReady) {
      syncHighlights(highlights);
    }
  }, [highlights, isReady, syncHighlights]);

  const readingFlow = typography.readingFlow ?? 'paginated';
  const lastCfiRef = useRef<string | null>(initialCfi);
  useEffect(() => {
    lastCfiRef.current = initialCfi;
  }, [blob, initialCfi]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !blob) return;

    let cancelled = false;
    setIsReady(false);
    setError(null);
    setLocationsReady(false);
    appliedHighlightsRef.current.clear();

    let scrollListenerCleanup: (() => void) | null = null;

    const init = async () => {
      try {
        const arrayBuffer = await blob.arrayBuffer();
        if (cancelled) return;

        container.innerHTML = '';
        const book = ePub(arrayBuffer);
        bookRef.current = book;

        const isPaginatedFlow = readingFlow === 'paginated';
        const rendition = book.renderTo(container, {
          width: '100%',
          height: '100%',
          flow: isPaginatedFlow ? 'paginated' : 'scrolled',
          manager: isPaginatedFlow ? 'default' : 'continuous',
          spread: isPaginatedFlow ? 'none' : undefined,
          allowScriptedContent: false,
        });
        renditionRef.current = rendition;

        // Auto-hide chrome when the user scrolls down inside epubjs's continuous scroll container
        const attachScrollWatcher = () => {
          const scrollHost = container.querySelector('.epub-container') as HTMLElement | null;
          if (!scrollHost) return;
          let lastTop = scrollHost.scrollTop;
          const onScroll = () => {
            const currentTop = scrollHost.scrollTop;
            if (currentTop - lastTop > 22) {
              callbacksRef.current.onScrollDown?.();
            }
            lastTop = currentTop;
          };
          scrollHost.addEventListener('scroll', onScroll, { passive: true });
          scrollListenerCleanup = () => scrollHost.removeEventListener('scroll', onScroll);
        };

        rendition.hooks.content.register((contents: Contents) => {
          const doc = contents.document;
          const win = contents.window;
          injectEditorialStyles(doc, themeRef.current, typographyRef.current);
          annotateEntitiesInDocument(doc, entitiesRef.current, xrayEnabledRef.current);
          applyBionicReading(doc, Boolean(typographyRef.current.bionicReading));
          applyParagraphSpotlight(doc, Boolean(typographyRef.current.paragraphSpotlight));

          let isTouching = false;
          let touchStartX = 0;
          let touchStartY = 0;
          let touchMoved = false;
          let selTimer: number | null = null;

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

          const scheduleSelectionEmit = (delayMs: number) => {
            if (selTimer) window.clearTimeout(selTimer);
            selTimer = window.setTimeout(() => {
              if (isTouching) return;
              const sel = win.getSelection();
              if (!sel || sel.isCollapsed || !sel.toString().trim()) {
                return;
              }
              emitSelectionIfPresent();
            }, delayMs);
          };

          // Suppress Android/iOS native context menu popup over highlighted text
          doc.addEventListener('contextmenu', (ev: MouseEvent) => {
            ev.preventDefault();
          });

          // Desktop mouse selection
          doc.addEventListener('mouseup', () => {
            scheduleSelectionEmit(40);
          });

          // Track active finger touch so selection UI never jumps while dragging handles
          doc.addEventListener(
            'touchstart',
            (ev: TouchEvent) => {
              isTouching = true;
              touchMoved = false;
              if (ev.touches.length === 1) {
                touchStartX = ev.touches[0].clientX;
                touchStartY = ev.touches[0].clientY;
              }
            },
            { passive: true },
          );

          doc.addEventListener(
            'touchmove',
            (ev: TouchEvent) => {
              if (ev.touches.length === 1) {
                const dx = Math.abs(ev.touches[0].clientX - touchStartX);
                const dy = Math.abs(ev.touches[0].clientY - touchStartY);
                if (dx > 8 || dy > 8) touchMoved = true;
              }
            },
            { passive: true },
          );

          doc.addEventListener(
            'touchend',
            (ev: TouchEvent) => {
              isTouching = false;
              if (
                readingFlow === 'paginated' &&
                ev.changedTouches.length === 1 &&
                (!win.getSelection() || win.getSelection()!.isCollapsed)
              ) {
                const dx = ev.changedTouches[0].clientX - touchStartX;
                const dy = ev.changedTouches[0].clientY - touchStartY;
                if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.3) {
                  callbacksRef.current.onSelect(null);
                  if (dx < 0) void rendition.next();
                  else void rendition.prev();
                  return;
                }
              }
              scheduleSelectionEmit(320);
            },
            { passive: true },
          );

          doc.addEventListener(
            'touchcancel',
            () => {
              isTouching = false;
            },
            { passive: true },
          );

          // Wait for handle adjustments to settle before emitting on mobile
          doc.addEventListener('selectionchange', () => {
            if (isTouching) return;
            scheduleSelectionEmit(360);
          });

          // Single tap on an X-Ray entity opens its Character/Location card directly;
          // tapping plain prose toggles reading chrome.
          doc.addEventListener('click', (ev: MouseEvent) => {
            if (touchMoved) return;
            const target = ev.target as HTMLElement | null;
            if (target?.closest('a')) return;

            const entitySpan = target?.closest('.fr-entity-link') as HTMLElement | null;
            if (entitySpan) {
              const entityId = entitySpan.getAttribute('data-entity-id');
              if (entityId && callbacksRef.current.onEntityTap) {
                ev.preventDefault();
                ev.stopPropagation();
                win.getSelection()?.removeAllRanges();
                callbacksRef.current.onSelect(null);
                callbacksRef.current.onEntityTap(entityId);
                return;
              }
            }

            const sel = win.getSelection();
            if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) {
              return;
            }

            callbacksRef.current.onSelect(null);
            if (readingFlow === 'paginated') {
              const iframe = getHostIframe();
              const width = iframe?.getBoundingClientRect().width || win.innerWidth || 1;
              const relX = ev.clientX / width;
              if (relX < 0.22) {
                void rendition.prev();
                return;
              }
              if (relX > 0.78) {
                void rendition.next();
                return;
              }
            }
            callbacksRef.current.onCenterTap();
          });
        });

        rendition.on(
          'relocated',
          (location: {
            start: {
              cfi: string;
              href: string;
              index?: number;
              percentage?: number;
              displayed?: { page: number; total: number };
            };
          }) => {
            if (cancelled) return;
            const cfi = location.start.cfi;
            lastCfiRef.current = cfi;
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
              chapterIndex: location.start.index ?? 0,
              chapterLabel,
              displayedPage: location.start.displayed?.page ?? 1,
              displayedTotal: location.start.displayed?.total ?? 1,
            });
          },
        );

        await book.ready;
        if (cancelled) return;

        const nav = await book.loaded.navigation;
        if (!cancelled) {
          setToc(mapToc(nav.toc));
        }

        await rendition.display(lastCfiRef.current || initialCfi || undefined);
        if (cancelled) return;

        attachScrollWatcher();
        setIsReady(true);
        applyThemeToAllContents();
        syncHighlights(highlights);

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
      scrollListenerCleanup?.();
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
  }, [blob, readingFlow]);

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

  const searchBook = useCallback(async (query: string): Promise<SearchMatch[]> => {
    const book = bookRef.current;
    const trimmed = query.trim();
    if (!book || trimmed.length < 2) return [];

    interface SpineSectionLike {
      href: string;
      load: (loader: unknown) => Promise<unknown>;
      find: (q: string) => Array<{ cfi: string; excerpt: string }>;
      unload: () => void;
    }

    const spineItems = ((book.spine as unknown as { spineItems?: SpineSectionLike[] })?.spineItems ?? []);
    const tocList = book.navigation?.toc ?? [];
    const results: SearchMatch[] = [];

    for (let i = 0; i < spineItems.length; i++) {
      const section = spineItems[i];
      if (!section || typeof section.load !== 'function') continue;
      try {
        await section.load(book.load.bind(book));
        const hits = section.find(trimmed) ?? [];
        const tocMatch = tocList.find(
          (t) => section.href && (t.href.includes(section.href) || section.href.includes(t.href.split('#')[0])),
        );
        const chapterName = tocMatch?.label?.trim() || `Section ${i + 1}`;
        for (const hit of hits) {
          results.push({
            id: `epub-hit-${results.length}-${hit.cfi}`,
            excerpt: (hit.excerpt || '').replace(/\s+/g, ' ').trim(),
            cfi: hit.cfi,
            label: chapterName,
          });
          if (results.length >= 40) break;
        }
      } catch {
        // Skip unreadable section
      } finally {
        try {
          section.unload();
        } catch {
          // Ignore unload error
        }
      }
      if (results.length >= 40) break;
    }

    return results;
  }, []);

  const getVisibleTextSnippet = useCallback((): string => {
    const rendition = renditionRef.current;
    if (!rendition) return '';
    try {
      const rawContents = rendition.getContents() as unknown;
      const list: Contents[] = Array.isArray(rawContents)
        ? (rawContents as Contents[])
        : rawContents
          ? [rawContents as Contents]
          : [];
      for (const c of list) {
        const doc = c?.document;
        const iframe = c?.window?.frameElement as HTMLElement | null;
        if (!doc || !iframe) continue;
        const iframeRect = iframe.getBoundingClientRect();
        // Find the first readable paragraph intersecting the visible viewport
        const nodes = Array.from(doc.querySelectorAll('p, div, li, blockquote, h1, h2, h3'));
        for (const el of nodes) {
          const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
          if (text.length < 25) continue;
          const r = el.getBoundingClientRect();
          const screenBottom = iframeRect.top + r.bottom;
          const screenTop = iframeRect.top + r.top;
          if (screenBottom >= 56 && screenTop <= window.innerHeight - 60) {
            return text.slice(0, 160);
          }
        }
      }
    } catch {
      // Ignore cross-frame/detached errors
    }
    return '';
  }, []);

  const highlightSpokenBlock = useCallback((snippet: string | null) => {
    const rendition = renditionRef.current;
    if (!rendition) return;
    try {
      const rawContents = rendition.getContents() as unknown;
      const list: Contents[] = Array.isArray(rawContents)
        ? (rawContents as Contents[])
        : rawContents
          ? [rawContents as Contents]
          : [];

      for (const c of list) {
        c?.document?.querySelectorAll('.fr-readalong-active').forEach((el) => {
          el.classList.remove('fr-readalong-active');
        });
      }

      if (!snippet || snippet.trim().length < 16) return;
      const normSnippet = snippet.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
      const probe = normSnippet.slice(0, 64);
      const words = normSnippet.split(' ').filter((w) => w.length >= 4).slice(0, 10);

      for (const c of list) {
        const doc = c?.document;
        if (!doc) continue;
        const blocks = Array.from(doc.querySelectorAll('p, blockquote, li'));
        let bestEl: Element | null = null;
        let bestScore = 0;

        for (const el of blocks) {
          const text = (el.textContent || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
          if (text.length < 16) continue;
          if (probe.length >= 20 && text.includes(probe)) {
            bestEl = el;
            bestScore = 100;
            break;
          }
          let score = 0;
          for (const w of words) {
            if (text.includes(w)) score += 1;
          }
          if (score > bestScore && score >= Math.min(3, words.length)) {
            bestScore = score;
            bestEl = el;
          }
        }

        if (bestEl) {
          bestEl.classList.add('fr-readalong-active');
          if (doc.body.classList.contains('fr-spotlight-active')) {
            doc.querySelectorAll('.fr-p-focused').forEach((el) => el.classList.remove('fr-p-focused'));
            bestEl.classList.add('fr-p-focused');
          }
          try {
            bestEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
          } catch {
            // Ignore scroll errors
          }
          return;
        }
      }
    } catch {
      // Ignore cross-frame/detached errors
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
    getVisibleTextSnippet,
    highlightSpokenBlock,
    searchBook,
  };
}
