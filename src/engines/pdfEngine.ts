import { useCallback, useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { PdfHighlightRect, SelectionContext } from '../types';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface UsePdfEngineOptions {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  textLayerRef: React.RefObject<HTMLDivElement | null>;
  pageHostRef: React.RefObject<HTMLDivElement | null>;
  blob: Blob | null;
  initialPage: number;
  zoom: number; // multiplier over fit-to-width, default 1.0
  onPageChange: (page: number, totalPages: number) => void;
  onSelect: (selection: SelectionContext | null) => void;
}

function extractPdfSentence(textLayer: HTMLElement, selectedText: string): string {
  const allText = (textLayer.textContent || selectedText).replace(/\s+/g, ' ').trim();
  if (!allText) return selectedText;
  const idx = allText.toLowerCase().indexOf(selectedText.toLowerCase());
  if (idx === -1) return allText.slice(0, 320);

  const start = Math.max(0, allText.lastIndexOf('.', idx) + 1);
  const nextPeriod = allText.indexOf('.', idx + selectedText.length);
  const end = nextPeriod === -1 ? Math.min(allText.length, idx + selectedText.length + 140) : nextPeriod + 1;
  return allText.slice(start, end).trim() || selectedText;
}

export function usePdfEngine({
  canvasRef,
  textLayerRef,
  pageHostRef,
  blob,
  initialPage,
  zoom,
  onPageChange,
  onSelect,
}: UsePdfEngineOptions) {
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pageNumber, setPageNumber] = useState(Math.max(1, initialPage || 1));
  const [totalPages, setTotalPages] = useState(0);
  const [pageDimensions, setPageDimensions] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const [containerWidth, setContainerWidth] = useState<number>(
    typeof window !== 'undefined' ? Math.min(window.innerWidth - 24, 860) : 720,
  );

  const docRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);
  const renderTaskRef = useRef<pdfjsLib.RenderTask | null>(null);
  const textLayerTaskRef = useRef<pdfjsLib.TextLayer | null>(null);
  const callbacksRef = useRef({ onPageChange, onSelect });
  callbacksRef.current = { onPageChange, onSelect };

  // Observe available host width for crisp responsive PDF scaling
  useEffect(() => {
    const host = pageHostRef.current;
    if (!host) return;
    const updateWidth = () => {
      const rect = host.getBoundingClientRect();
      if (rect.width > 120) {
        setContainerWidth(Math.min(rect.width - 24, 920));
      }
    };
    updateWidth();
    const ro = new ResizeObserver(updateWidth);
    ro.observe(host);
    return () => ro.disconnect();
  }, [pageHostRef]);

  // Load PDF document from Blob
  useEffect(() => {
    if (!blob) return;
    let cancelled = false;
    setIsLoading(true);
    setError(null);

    const loadDoc = async () => {
      try {
        const buffer = await blob.arrayBuffer();
        if (cancelled) return;

        const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
        const pdfDoc = await loadingTask.promise;
        if (cancelled) {
          await pdfDoc.destroy();
          return;
        }

        docRef.current = pdfDoc;
        const clampedStart = Math.max(1, Math.min(initialPage || 1, pdfDoc.numPages));
        setTotalPages(pdfDoc.numPages);
        setPageNumber(clampedStart);
        setIsLoading(false);
        callbacksRef.current.onPageChange(clampedStart, pdfDoc.numPages);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to open this PDF document.');
          setIsLoading(false);
        }
      }
    };

    void loadDoc();

    return () => {
      cancelled = true;
      renderTaskRef.current?.cancel();
      textLayerTaskRef.current?.cancel();
      if (docRef.current) {
        void docRef.current.destroy().catch(() => {});
        docRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blob]);

  // Render active page to high-DPI canvas + precisely aligned selectable HTML TextLayer
  useEffect(() => {
    const doc = docRef.current;
    const canvas = canvasRef.current;
    const textLayerEl = textLayerRef.current;
    if (!doc || !canvas || !textLayerEl || totalPages === 0) return;

    let cancelled = false;

    const renderPage = async () => {
      try {
        renderTaskRef.current?.cancel();
        textLayerTaskRef.current?.cancel();

        const page = await doc.getPage(pageNumber);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        const fitScale = Math.max(0.4, containerWidth / baseViewport.width);
        const effectiveScale = Math.min(3.0, Math.max(0.5, fitScale * zoom));
        const viewport = page.getViewport({ scale: effectiveScale });
        const dpr = Math.min(window.devicePixelRatio || 1, 2.5);

        // Configure high-DPI backing store while keeping CSS layout exact
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;

        setPageDimensions({ width: viewport.width, height: viewport.height });

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const renderTask = page.render({
          canvasContext: ctx,
          viewport,
        });
        renderTaskRef.current = renderTask;
        await renderTask.promise;
        if (cancelled) return;

        // Clear and rebuild selectable TextLayer with matching --scale-factor
        textLayerEl.innerHTML = '';
        textLayerEl.style.width = `${viewport.width}px`;
        textLayerEl.style.height = `${viewport.height}px`;
        textLayerEl.style.setProperty('--scale-factor', String(viewport.scale));

        const textContent = await page.getTextContent();
        if (cancelled) return;

        const textLayer = new pdfjsLib.TextLayer({
          textContentSource: textContent,
          container: textLayerEl,
          viewport,
        });
        textLayerTaskRef.current = textLayer;
        await textLayer.render();
      } catch (err) {
        if (cancelled) return;
        const name = (err as { name?: string })?.name;
        if (name === 'RenderingCancelledException' || name === 'AbortException') return;
        setError(err instanceof Error ? err.message : 'Failed to render PDF page.');
      }
    };

    void renderPage();

    return () => {
      cancelled = true;
      renderTaskRef.current?.cancel();
      textLayerTaskRef.current?.cancel();
    };
  }, [pageNumber, totalPages, containerWidth, zoom, canvasRef, textLayerRef]);

  // Listen for text selection inside the PDF TextLayer
  useEffect(() => {
    const textLayerEl = textLayerRef.current;
    if (!textLayerEl) return;

    const emitSelection = () => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) return;

      const range = sel.getRangeAt(0);
      if (!textLayerEl.contains(range.commonAncestorContainer)) return;

      const text = sel.toString().replace(/\s+/g, ' ').trim();
      if (!text) return;

      const rect = range.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return;

      const layerRect = textLayerEl.getBoundingClientRect();
      const clientRects = Array.from(range.getClientRects()).filter((r) => r.width > 1 && r.height > 1);
      const pdfRects: PdfHighlightRect[] =
        layerRect.width > 0 && layerRect.height > 0
          ? clientRects.map((r) => ({
              x: (r.left - layerRect.left) / layerRect.width,
              y: (r.top - layerRect.top) / layerRect.height,
              width: r.width / layerRect.width,
              height: r.height / layerRect.height,
            }))
          : [];

      const words = text.split(/\s+/).filter(Boolean);
      const sentence = extractPdfSentence(textLayerEl, text);

      callbacksRef.current.onSelect({
        text,
        wordCount: words.length,
        isSingleWord: words.length === 1,
        sentence,
        rect: {
          top: rect.top,
          left: rect.left,
          right: rect.right,
          bottom: rect.bottom,
          width: rect.width,
          height: rect.height,
        },
        pageNumber,
        pdfRects,
      });
    };

    let isTouching = false;
    let selTimer: number | null = null;

    const scheduleEmit = (delay: number) => {
      if (selTimer) window.clearTimeout(selTimer);
      selTimer = window.setTimeout(() => {
        if (isTouching) return;
        emitSelection();
      }, delay);
    };

    const handleContextMenu = (ev: MouseEvent) => {
      ev.preventDefault();
    };

    const handleMouseUp = () => {
      scheduleEmit(40);
    };

    const handleTouchStart = () => {
      isTouching = true;
    };

    const handleTouchEnd = () => {
      isTouching = false;
      scheduleEmit(320);
    };

    const handleSelectionChange = () => {
      if (isTouching) return;
      scheduleEmit(360);
    };

    textLayerEl.addEventListener('contextmenu', handleContextMenu);
    textLayerEl.addEventListener('mouseup', handleMouseUp);
    textLayerEl.addEventListener('touchstart', handleTouchStart, { passive: true });
    textLayerEl.addEventListener('touchend', handleTouchEnd, { passive: true });
    textLayerEl.addEventListener('touchcancel', handleTouchEnd, { passive: true });
    document.addEventListener('selectionchange', handleSelectionChange);

    return () => {
      if (selTimer) window.clearTimeout(selTimer);
      textLayerEl.removeEventListener('contextmenu', handleContextMenu);
      textLayerEl.removeEventListener('mouseup', handleMouseUp);
      textLayerEl.removeEventListener('touchstart', handleTouchStart);
      textLayerEl.removeEventListener('touchend', handleTouchEnd);
      textLayerEl.removeEventListener('touchcancel', handleTouchEnd);
      document.removeEventListener('selectionchange', handleSelectionChange);
    };
  }, [textLayerRef, pageNumber]);

  const goToPage = useCallback(
    (next: number) => {
      if (totalPages === 0) return;
      const clamped = Math.max(1, Math.min(totalPages, Math.round(next)));
      setPageNumber(clamped);
      callbacksRef.current.onSelect(null);
      callbacksRef.current.onPageChange(clamped, totalPages);
    },
    [totalPages],
  );

  const nextPage = useCallback(() => {
    goToPage(pageNumber + 1);
  }, [goToPage, pageNumber]);

  const prevPage = useCallback(() => {
    goToPage(pageNumber - 1);
  }, [goToPage, pageNumber]);

  const clearSelection = useCallback(() => {
    window.getSelection()?.removeAllRanges();
  }, []);

  return {
    isLoading,
    error,
    pageNumber,
    totalPages,
    pageDimensions,
    goToPage,
    nextPage,
    prevPage,
    clearSelection,
  };
}
