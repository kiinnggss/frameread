import { useCallback, useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { PdfHighlightRect, SearchMatch, SelectionContext } from '../types';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export type PdfDocumentHandle = pdfjsLib.PDFDocumentProxy;

interface UsePdfDocumentOptions {
  blob: Blob | null;
  initialPage: number;
  onPageChange: (page: number, totalPages: number) => void;
}

export function extractPdfSentence(textLayer: HTMLElement, selectedText: string): string {
  const allText = (textLayer.textContent || selectedText).replace(/\s+/g, ' ').trim();
  if (!allText) return selectedText;
  const idx = allText.toLowerCase().indexOf(selectedText.toLowerCase());
  if (idx === -1) return allText.slice(0, 320);

  const start = Math.max(0, allText.lastIndexOf('.', idx) + 1);
  const nextPeriod = allText.indexOf('.', idx + selectedText.length);
  const end = nextPeriod === -1 ? Math.min(allText.length, idx + selectedText.length + 140) : nextPeriod + 1;
  return allText.slice(start, end).trim() || selectedText;
}

export function buildPdfSelectionContext(
  textLayerEl: HTMLElement,
  pageNumber: number,
): SelectionContext | null {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;

  const range = sel.getRangeAt(0);
  if (!textLayerEl.contains(range.commonAncestorContainer)) return null;

  const text = sel.toString().replace(/\s+/g, ' ').trim();
  if (!text) return null;

  const rect = range.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return null;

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

  return {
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
  };
}

/**
 * Render a single PDF page into a high-DPI canvas and precisely aligned selectable HTML TextLayer
 * (with CSS --scale-factor matching viewport.scale on zoom/resize).
 */
export async function renderPdfPageToDom(options: {
  doc: PdfDocumentHandle;
  pageNumber: number;
  targetWidth: number;
  zoom: number;
  canvas: HTMLCanvasElement;
  textLayerEl: HTMLDivElement;
  signal?: AbortSignal;
}): Promise<{ width: number; height: number } | null> {
  const { doc, pageNumber, targetWidth, zoom, canvas, textLayerEl, signal } = options;
  if (signal?.aborted) return null;

  const page = await doc.getPage(pageNumber);
  if (signal?.aborted) return null;

  const baseViewport = page.getViewport({ scale: 1 });
  const fitScale = Math.max(0.4, targetWidth / baseViewport.width);
  const effectiveScale = Math.min(3.0, Math.max(0.5, fitScale * zoom));
  const viewport = page.getViewport({ scale: effectiveScale });
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);

  canvas.width = Math.floor(viewport.width * dpr);
  canvas.height = Math.floor(viewport.height * dpr);
  canvas.style.width = `${viewport.width}px`;
  canvas.style.height = `${viewport.height}px`;

  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const renderTask = page.render({ canvasContext: ctx, viewport });

  const onAbort = () => renderTask.cancel();
  signal?.addEventListener('abort', onAbort, { once: true });

  try {
    await renderTask.promise;
  } finally {
    signal?.removeEventListener('abort', onAbort);
  }

  if (signal?.aborted) return null;

  textLayerEl.innerHTML = '';
  textLayerEl.style.width = `${viewport.width}px`;
  textLayerEl.style.height = `${viewport.height}px`;
  textLayerEl.style.setProperty('--scale-factor', String(viewport.scale));

  const textContent = await page.getTextContent();
  if (signal?.aborted) return null;

  const textLayer = new pdfjsLib.TextLayer({
    textContentSource: textContent,
    container: textLayerEl,
    viewport,
  });

  const onAbortText = () => textLayer.cancel();
  signal?.addEventListener('abort', onAbortText, { once: true });
  try {
    await textLayer.render();
  } finally {
    signal?.removeEventListener('abort', onAbortText);
  }

  return { width: viewport.width, height: viewport.height };
}

export function usePdfEngine({ blob, initialPage, onPageChange }: UsePdfDocumentOptions) {
  const [pdfDoc, setPdfDoc] = useState<PdfDocumentHandle | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pageNumber, setPageNumber] = useState(Math.max(1, initialPage || 1));
  const [totalPages, setTotalPages] = useState(0);
  const [pageAspectRatio, setPageAspectRatio] = useState(0.75); // width / height

  const docRef = useRef<PdfDocumentHandle | null>(null);
  const onPageChangeRef = useRef(onPageChange);
  onPageChangeRef.current = onPageChange;

  useEffect(() => {
    if (!blob) return;
    let cancelled = false;
    setIsLoading(true);
    setError(null);
    setPdfDoc(null);

    const loadDoc = async () => {
      try {
        const buffer = await blob.arrayBuffer();
        if (cancelled) return;

        const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
        const doc = await loadingTask.promise;
        if (cancelled) {
          await doc.destroy();
          return;
        }

        // Measure first page aspect ratio for smooth vertical scroll placeholders
        try {
          const firstPage = await doc.getPage(1);
          const vp = firstPage.getViewport({ scale: 1 });
          if (vp.height > 0) {
            setPageAspectRatio(vp.width / vp.height);
          }
        } catch {
          // Keep default A4/Letter ratio
        }

        docRef.current = doc;
        const clampedStart = Math.max(1, Math.min(initialPage || 1, doc.numPages));
        setPdfDoc(doc);
        setTotalPages(doc.numPages);
        setPageNumber(clampedStart);
        setIsLoading(false);
        onPageChangeRef.current(clampedStart, doc.numPages);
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
      if (docRef.current) {
        void docRef.current.destroy().catch(() => {});
        docRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blob]);

  const reportVisiblePage = useCallback(
    (visiblePage: number) => {
      if (totalPages === 0) return;
      const clamped = Math.max(1, Math.min(totalPages, visiblePage));
      setPageNumber((prev) => {
        if (prev !== clamped) {
          onPageChangeRef.current(clamped, totalPages);
        }
        return clamped;
      });
    },
    [totalPages],
  );

  const searchBook = useCallback(async (query: string): Promise<SearchMatch[]> => {
    const doc = docRef.current;
    const trimmed = query.trim().toLowerCase();
    if (!doc || trimmed.length < 2) return [];

    const results: SearchMatch[] = [];
    for (let p = 1; p <= doc.numPages; p++) {
      try {
        const page = await doc.getPage(p);
        const content = await page.getTextContent();
        const text = content.items
          .map((item) => ('str' in item ? item.str : ''))
          .join(' ')
          .replace(/\s+/g, ' ');
        const lower = text.toLowerCase();
        const idx = lower.indexOf(trimmed);
        if (idx !== -1) {
          const start = Math.max(0, idx - 50);
          const end = Math.min(text.length, idx + trimmed.length + 90);
          const snippet = `${start > 0 ? '...' : ''}${text.slice(start, end).trim()}${end < text.length ? '...' : ''}`;
          results.push({
            id: `pdf-hit-${p}-${idx}`,
            excerpt: snippet,
            pageNumber: p,
            label: `Page ${p}`,
          });
          if (results.length >= 40) break;
        }
      } catch {
        // Skip unreadable page
      }
    }
    return results;
  }, []);

  const clearSelection = useCallback(() => {
    window.getSelection()?.removeAllRanges();
  }, []);

  return {
    pdfDoc,
    isLoading,
    error,
    pageNumber,
    totalPages,
    pageAspectRatio,
    reportVisiblePage,
    searchBook,
    clearSelection,
  };
}
