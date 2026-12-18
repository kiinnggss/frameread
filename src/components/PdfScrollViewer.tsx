import { useEffect, useImperativeHandle, useMemo, useRef, useState, forwardRef } from 'react';
import {
  buildPdfSelectionContext,
  renderPdfPageToDom,
  type PdfDocumentHandle,
} from '../engines/pdfEngine';
import type { HighlightRecord, ReaderTheme, SelectionContext } from '../types';

export interface PdfScrollViewerHandle {
  scrollToPage: (pageNumber: number) => void;
}

interface PdfScrollViewerProps {
  pdfDoc: PdfDocumentHandle | null;
  totalPages: number;
  initialPage: number;
  pageAspectRatio: number;
  zoom: number;
  theme: ReaderTheme;
  pdfDarkInvert: boolean;
  highlights: HighlightRecord[];
  onZoomChange: (nextZoom: number) => void;
  onVisiblePageChange: (page: number) => void;
  onSelect: (selection: SelectionContext | null) => void;
  onTapPage: () => void;
  onScrollDown: () => void;
}

interface PdfPageSlotProps {
  doc: PdfDocumentHandle;
  pageNumber: number;
  targetWidth: number;
  estimatedHeight: number;
  zoom: number;
  pageFilter: string;
  invertHighlights: boolean;
  highlights: HighlightRecord[];
  registerSlotRef: (page: number, el: HTMLDivElement | null) => void;
  onSelect: (selection: SelectionContext | null) => void;
}

function PdfPageSlot({
  doc,
  pageNumber,
  targetWidth,
  estimatedHeight,
  zoom,
  pageFilter,
  invertHighlights,
  highlights,
  registerSlotRef,
  onSelect,
}: PdfPageSlotProps) {
  const slotRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const textLayerRef = useRef<HTMLDivElement | null>(null);
  const [inRenderWindow, setInRenderWindow] = useState(pageNumber <= 2);
  const [renderedSize, setRenderedSize] = useState<{ width: number; height: number } | null>(null);

  useEffect(() => {
    registerSlotRef(pageNumber, slotRef.current);
    return () => registerSlotRef(pageNumber, null);
  }, [pageNumber, registerSlotRef]);

  // Lazy-render pages near the viewport and free distant canvases to keep mobile RAM low
  useEffect(() => {
    const el = slotRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setInRenderWindow(entry.isIntersecting);
        }
      },
      { rootMargin: '950px 0px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!inRenderWindow) return;
    const canvas = canvasRef.current;
    const textLayerEl = textLayerRef.current;
    if (!canvas || !textLayerEl) return;

    const controller = new AbortController();
    renderPdfPageToDom({
      doc,
      pageNumber,
      targetWidth,
      zoom,
      canvas,
      textLayerEl,
      signal: controller.signal,
    })
      .then((size) => {
        if (size && !controller.signal.aborted) {
          setRenderedSize(size);
        }
      })
      .catch(() => {
        // Ignore cancelled render tasks during rapid scroll/zoom
      });

    return () => {
      controller.abort();
    };
  }, [doc, pageNumber, targetWidth, zoom, inRenderWindow]);

  // Touch-settled text selection inside this page's TextLayer
  useEffect(() => {
    const textLayerEl = textLayerRef.current;
    if (!textLayerEl || !inRenderWindow) return;

    let isTouching = false;
    let timer: number | null = null;

    const scheduleEmit = (delay: number) => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (isTouching) return;
        const ctx = buildPdfSelectionContext(textLayerEl, pageNumber);
        if (ctx) onSelect(ctx);
      }, delay);
    };

    const onContextMenu = (ev: MouseEvent) => ev.preventDefault();
    const onMouseUp = () => scheduleEmit(40);
    const onTouchStart = () => {
      isTouching = true;
    };
    const onTouchEnd = () => {
      isTouching = false;
      scheduleEmit(320);
    };
    const onSelectionChange = () => {
      if (isTouching) return;
      scheduleEmit(360);
    };

    textLayerEl.addEventListener('contextmenu', onContextMenu);
    textLayerEl.addEventListener('mouseup', onMouseUp);
    textLayerEl.addEventListener('touchstart', onTouchStart, { passive: true });
    textLayerEl.addEventListener('touchend', onTouchEnd, { passive: true });
    textLayerEl.addEventListener('touchcancel', onTouchEnd, { passive: true });
    document.addEventListener('selectionchange', onSelectionChange);

    return () => {
      if (timer) window.clearTimeout(timer);
      textLayerEl.removeEventListener('contextmenu', onContextMenu);
      textLayerEl.removeEventListener('mouseup', onMouseUp);
      textLayerEl.removeEventListener('touchstart', onTouchStart);
      textLayerEl.removeEventListener('touchend', onTouchEnd);
      textLayerEl.removeEventListener('touchcancel', onTouchEnd);
      document.removeEventListener('selectionchange', onSelectionChange);
    };
  }, [inRenderWindow, pageNumber, onSelect]);

  const width = renderedSize?.width ?? Math.round(targetWidth * zoom);
  const height = renderedSize?.height ?? Math.round(estimatedHeight * zoom);

  return (
    <div
      ref={slotRef}
      data-pdf-page={pageNumber}
      style={{ width: `${width}px`, height: `${height}px` }}
      className="relative mx-auto shrink-0 overflow-hidden rounded-sm border border-paper-hairline bg-white shadow-editorial"
    >
      {inRenderWindow ? (
        <>
          <canvas
            ref={canvasRef}
            style={pageFilter ? { filter: pageFilter } : undefined}
            className="block transition-[filter] duration-200"
          />

          {/* Normalized persistent highlights */}
          <div className="pointer-events-none absolute inset-0 z-[1]">
            {highlights.map((hl) => {
              const fillColor =
                hl.color === 'sage'
                  ? 'rgba(110, 159, 123, 0.32)'
                  : hl.color === 'violet'
                    ? 'rgba(139, 116, 201, 0.30)'
                    : 'rgba(217, 164, 56, 0.32)';
              return (hl.rects ?? []).map((r, i) => (
                <div
                  key={`${hl.id}-${i}`}
                  style={{
                    left: `${r.x * 100}%`,
                    top: `${r.y * 100}%`,
                    width: `${r.width * 100}%`,
                    height: `${r.height * 100}%`,
                    backgroundColor: fillColor,
                  }}
                  className={`absolute rounded-[2px] ${invertHighlights ? 'mix-blend-screen' : 'mix-blend-multiply'}`}
                />
              ));
            })}
          </div>

          {/* Selectable --scale-factor aligned HTML TextLayer */}
          <div ref={textLayerRef} className="fr-pdf-text-layer" />
        </>
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-paper-surface/60 font-mono text-[11px] text-paper-muted">
          Page {pageNumber}
        </div>
      )}
    </div>
  );
}

export const PdfScrollViewer = forwardRef<PdfScrollViewerHandle, PdfScrollViewerProps>(function PdfScrollViewer(
  {
    pdfDoc,
    totalPages,
    initialPage,
    pageAspectRatio,
    zoom,
    theme,
    pdfDarkInvert,
    highlights,
    onZoomChange,
    onVisiblePageChange,
    onSelect,
    onTapPage,
    onScrollDown,
  },
  ref,
) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const slotMapRef = useRef<Map<number, HTMLDivElement>>(new Map());
  const lastScrollTopRef = useRef(0);
  const initialScrolledRef = useRef(false);
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartZoomRef = useRef<number>(zoom);

  const [baseWidth, setBaseWidth] = useState<number>(
    typeof window !== 'undefined' ? Math.min(window.innerWidth - 20, 860) : 720,
  );

  // Measure available width responsively
  useEffect(() => {
    const host = scrollRef.current;
    if (!host) return;
    const measure = () => {
      const rect = host.getBoundingClientRect();
      if (rect.width > 120) {
        setBaseWidth(Math.min(rect.width - 20, 880));
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(host);
    return () => ro.disconnect();
  }, []);

  const registerSlotRef = useMemo(
    () => (page: number, el: HTMLDivElement | null) => {
      if (el) slotMapRef.current.set(page, el);
      else slotMapRef.current.delete(page);
    },
    [],
  );

  useImperativeHandle(
    ref,
    () => ({
      scrollToPage: (targetPage: number) => {
        const clamped = Math.max(1, Math.min(totalPages || 1, Math.round(targetPage)));
        const el = slotMapRef.current.get(clamped);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      },
    }),
    [totalPages],
  );

  // Restore saved page on initial open
  useEffect(() => {
    if (!pdfDoc || totalPages === 0 || initialScrolledRef.current) return;
    initialScrolledRef.current = true;
    if (initialPage > 1) {
      window.requestAnimationFrame(() => {
        const el = slotMapRef.current.get(initialPage);
        el?.scrollIntoView({ behavior: 'auto', block: 'start' });
      });
    }
  }, [pdfDoc, totalPages, initialPage]);

  // Reset initial scroll guard if document changes
  useEffect(() => {
    initialScrolledRef.current = false;
  }, [pdfDoc]);

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const container = e.currentTarget;
    const top = container.scrollTop;

    if (top - lastScrollTopRef.current > 20) {
      onScrollDown();
    }
    lastScrollTopRef.current = top;

    // Determine which page sits nearest the top third of the viewport
    const anchorY = container.getBoundingClientRect().top + container.clientHeight * 0.3;
    let bestPage = 1;
    let bestDist = Infinity;
    for (const [page, el] of slotMapRef.current.entries()) {
      const r = el.getBoundingClientRect();
      const mid = r.top + r.height / 2;
      const dist = Math.abs(mid - anchorY);
      if (dist < bestDist) {
        bestDist = dist;
        bestPage = page;
      }
    }
    onVisiblePageChange(bestPage);
  };

  // Two-finger pinch-to-zoom support on mobile
  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchStartDistRef.current = Math.hypot(dx, dy);
      pinchStartZoomRef.current = zoom;
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && pinchStartDistRef.current) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const ratio = dist / pinchStartDistRef.current;
      const next = Math.min(2.4, Math.max(0.7, Number((pinchStartZoomRef.current * ratio).toFixed(2))));
      onZoomChange(next);
    }
  };

  const handleTouchEnd = () => {
    pinchStartDistRef.current = null;
  };

  const pageFilter = useMemo(() => {
    if (theme === 'obsidian' && pdfDarkInvert) {
      return 'invert(0.90) hue-rotate(180deg) contrast(0.94)';
    }
    if (theme === 'sepia') {
      return 'sepia(0.24) brightness(0.96)';
    }
    return '';
  }, [theme, pdfDarkInvert]);

  const highlightsByPage = useMemo(() => {
    const map = new Map<number, HighlightRecord[]>();
    for (const hl of highlights) {
      if (hl.format !== 'pdf' || !hl.pageNumber) continue;
      const existing = map.get(hl.pageNumber) ?? [];
      existing.push(hl);
      map.set(hl.pageNumber, existing);
    }
    return map;
  }, [highlights]);

  const estimatedHeight = Math.max(260, Math.round(baseWidth / Math.max(0.45, pageAspectRatio)));
  const pageNumbers = useMemo(
    () => Array.from({ length: totalPages }, (_, i) => i + 1),
    [totalPages],
  );

  return (
    <div
      ref={scrollRef}
      onScroll={handleScroll}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onClick={(e) => {
        const sel = window.getSelection();
        if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) return;
        if ((e.target as HTMLElement).closest('button')) return;
        onSelect(null);
        onTapPage();
      }}
      className="fr-reader-surface h-full w-full overflow-auto px-2.5 pt-16 pb-24"
    >
      {pdfDoc && (
        <div className="flex flex-col items-center gap-4">
          {pageNumbers.map((num) => (
            <PdfPageSlot
              key={num}
              doc={pdfDoc}
              pageNumber={num}
              targetWidth={baseWidth}
              estimatedHeight={estimatedHeight}
              zoom={zoom}
              pageFilter={pageFilter}
              invertHighlights={theme === 'obsidian' && pdfDarkInvert}
              highlights={highlightsByPage.get(num) ?? []}
              registerSlotRef={registerSlotRef}
              onSelect={onSelect}
            />
          ))}
        </div>
      )}
    </div>
  );
});
