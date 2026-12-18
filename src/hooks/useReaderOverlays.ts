import { useCallback, useEffect, useRef } from 'react';

/**
 * Synchronizes a single `reader-overlay` browser history entry with whether any
 * reader overlay is open, so Android Back closes the overlay instead of exiting
 * the reader and switching directly between overlays never duplicates or desyncs
 * history entries.
 */
export function useReaderOverlayHistory(
  bookId: string,
  hasActiveOverlay: boolean,
  onClearAllOverlays: () => void,
) {
  const pushedOverlayRef = useRef(false);
  const clearAllRef = useRef(onClearAllOverlays);
  clearAllRef.current = onClearAllOverlays;

  useEffect(() => {
    if (hasActiveOverlay && !pushedOverlayRef.current) {
      if (window.history.state?.frView !== 'reader-overlay') {
        window.history.pushState({ frView: 'reader-overlay', bookId }, '');
      }
      pushedOverlayRef.current = true;
    } else if (!hasActiveOverlay && pushedOverlayRef.current) {
      pushedOverlayRef.current = false;
      if (window.history.state?.frView === 'reader-overlay') {
        window.history.back();
      }
    }
  }, [hasActiveOverlay, bookId]);

  useEffect(() => {
    const onPopState = (e: PopStateEvent) => {
      if (e.state?.frView === 'reader') {
        pushedOverlayRef.current = false;
        clearAllRef.current();
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const closeOverlayCleanly = useCallback((clearFn: () => void) => {
    clearFn();
  }, []);

  return { closeOverlayCleanly };
}
