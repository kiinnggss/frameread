import { motion } from 'framer-motion';
import { Highlighter, Sparkles, X } from 'lucide-react';
import type { SelectionContext } from '../types';

interface SelectionPillProps {
  selection: SelectionContext;
  onVisualize: () => void;
  onHighlight: () => void;
  onDismiss: () => void;
}

function isMobileTouchViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerWidth < 640 || window.matchMedia('(pointer: coarse)').matches;
}

export function SelectionPill({
  selection,
  onVisualize,
  onHighlight,
  onDismiss,
}: SelectionPillProps) {
  const dockBottom = isMobileTouchViewport();

  if (dockBottom) {
    // Dock cleanly at the bottom on touch/mobile devices so it never collides
    // with Android's native selection handles or OS popup above the text.
    return (
      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 20 }}
        transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
        className="fixed inset-x-3 bottom-4 z-[55] mx-auto flex max-w-sm items-center justify-between gap-1.5 rounded-full border border-paper-hairline p-1.5 shadow-popover glass-surface pb-safe"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onVisualize}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-paper-accent px-4 py-2 text-xs font-medium text-white transition active:scale-[0.98]"
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>Visualize Scene</span>
        </button>

        <button
          type="button"
          onClick={onHighlight}
          className="inline-flex items-center gap-1.5 rounded-full border border-paper-hairline bg-paper-bg/80 px-3.5 py-2 text-xs font-medium text-paper-ink transition active:scale-[0.98]"
        >
          <Highlighter className="h-3.5 w-3.5 text-paper-muted" />
          <span>Highlight</span>
        </button>

        <button
          type="button"
          onClick={onDismiss}
          aria-label="Clear selection"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-paper-muted transition hover:bg-paper-surface hover:text-paper-ink"
        >
          <X className="h-4 w-4" />
        </button>
      </motion.div>
    );
  }

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
  const pillWidth = 286;
  const margin = 12;

  const centerX = selection.rect.left + selection.rect.width / 2;
  const left = Math.max(margin, Math.min(vw - pillWidth - margin, centerX - pillWidth / 2));

  const placeBelow = selection.rect.top < 84;
  const top = placeBelow ? selection.rect.bottom + 10 : Math.max(12, selection.rect.top - 52);

  return (
    <motion.div
      initial={{ opacity: 0, y: placeBelow ? -6 : 6, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: placeBelow ? -4 : 4, scale: 0.96 }}
      transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
      style={{
        position: 'fixed',
        left: `${left}px`,
        top: `${top}px`,
        zIndex: 55,
      }}
      className="glass-surface inline-flex items-center gap-1 rounded-full border border-paper-hairline p-1 shadow-popover"
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        onClick={onVisualize}
        className="inline-flex items-center gap-1.5 rounded-full bg-paper-accent px-3.5 py-1.5 text-xs font-medium text-white transition hover:opacity-92 active:scale-[0.98]"
      >
        <Sparkles className="h-3.5 w-3.5" />
        <span>Visualize Scene</span>
      </button>

      <button
        type="button"
        onClick={onHighlight}
        className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-paper-ink transition hover:bg-paper-surface active:scale-[0.98]"
      >
        <Highlighter className="h-3.5 w-3.5 text-paper-muted" />
        <span>Highlight</span>
      </button>

      <button
        type="button"
        onClick={onDismiss}
        aria-label="Clear selection"
        className="inline-flex h-7 w-7 items-center justify-center rounded-full text-paper-muted transition hover:bg-paper-surface hover:text-paper-ink"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </motion.div>
  );
}
