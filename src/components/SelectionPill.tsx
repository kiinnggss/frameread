import { useState } from 'react';
import { motion } from 'framer-motion';
import { Headphones, Highlighter, MessageSquarePlus, Sparkles, X } from 'lucide-react';
import type { HighlightRecord, SelectionContext } from '../types';

interface SelectionPillProps {
  selection: SelectionContext;
  onVisualize: () => void;
  onHighlight: (color: HighlightRecord['color'], note?: string) => void;
  onListenFromHere?: () => void;
  onDismiss: () => void;
}

const HIGHLIGHT_SWATCHES: Array<{ id: HighlightRecord['color']; label: string; dot: string }> = [
  { id: 'amber', label: 'Gold highlight', dot: '#D9A438' },
  { id: 'sage', label: 'Sage highlight', dot: '#6E9F7B' },
  { id: 'violet', label: 'Plum highlight', dot: '#8B74C9' },
];

function isMobileTouchViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerWidth < 640 || window.matchMedia('(pointer: coarse)').matches;
}

export function SelectionPill({
  selection,
  onVisualize,
  onHighlight,
  onListenFromHere,
  onDismiss,
}: SelectionPillProps) {
  const dockBottom = isMobileTouchViewport();
  const [selectedColor, setSelectedColor] = useState<HighlightRecord['color']>('amber');
  const [showNoteInput, setShowNoteInput] = useState(false);
  const [note, setNote] = useState('');

  const submitHighlight = () => {
    onHighlight(selectedColor, note.trim() || undefined);
  };

  if (dockBottom) {
    // Dock cleanly at the bottom on touch/mobile devices so it never collides
    // with Android's native selection handles or OS popup above the text.
    return (
      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 20 }}
        transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
        className="fixed inset-x-3 bottom-4 z-[55] mx-auto flex max-w-sm flex-col gap-2 rounded-3xl border border-paper-hairline p-2 shadow-popover glass-surface pb-safe"
        onClick={(e) => e.stopPropagation()}
      >
        {showNoteInput && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitHighlight();
            }}
            className="flex gap-1.5 px-1"
          >
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Add a note to this highlight..."
              autoFocus
              className="flex-1 rounded-xl border border-paper-hairline bg-paper-bg/85 px-3 py-1.5 text-xs text-paper-ink outline-none focus:border-paper-accent"
            />
            <button
              type="submit"
              className="rounded-xl bg-paper-accent px-3 py-1.5 text-xs font-medium text-white"
            >
              Save
            </button>
          </form>
        )}

        <div className="flex items-center justify-between gap-1.5">
          <button
            type="button"
            onClick={onVisualize}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-paper-accent px-3 py-2 text-xs font-medium text-white transition active:scale-[0.98]"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Visualize</span>
          </button>

          {onListenFromHere && (
            <button
              type="button"
              onClick={onListenFromHere}
              title="Listen from this passage"
              aria-label="Listen from here"
              className="inline-flex h-8 items-center gap-1 rounded-full border border-paper-hairline bg-paper-bg/85 px-2.5 text-xs font-medium text-paper-ink transition active:scale-[0.98]"
            >
              <Headphones className="h-3.5 w-3.5 text-paper-accent" />
              <span>Listen</span>
            </button>
          )}

          <div className="flex items-center gap-1 rounded-full border border-paper-hairline bg-paper-bg/80 px-2 py-1">
            {HIGHLIGHT_SWATCHES.map((sw) => (
              <button
                key={sw.id}
                type="button"
                aria-label={sw.label}
                onClick={() => {
                  setSelectedColor(sw.id);
                  if (!showNoteInput) onHighlight(sw.id);
                }}
                className={`h-4 w-4 rounded-full transition ${
                  selectedColor === sw.id ? 'scale-110 ring-2 ring-paper-ink/40' : 'opacity-75 hover:opacity-100'
                }`}
                style={{ backgroundColor: sw.dot }}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowNoteInput((v) => !v)}
            aria-label="Add note to highlight"
            className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-paper-hairline transition ${
              showNoteInput ? 'bg-paper-accentSoft text-paper-accent' : 'text-paper-muted hover:text-paper-ink'
            }`}
          >
            <MessageSquarePlus className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={onDismiss}
            aria-label="Clear selection"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-paper-muted transition hover:bg-paper-surface hover:text-paper-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </motion.div>
    );
  }

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
  const pillWidth = 340;
  const margin = 12;

  const centerX = selection.rect.left + selection.rect.width / 2;
  const left = Math.max(margin, Math.min(vw - pillWidth - margin, centerX - pillWidth / 2));

  const placeBelow = selection.rect.top < 110;
  const top = placeBelow ? selection.rect.bottom + 10 : Math.max(12, selection.rect.top - 58);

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
      className="glass-surface flex flex-col gap-1.5 rounded-2xl border border-paper-hairline p-1.5 shadow-popover"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="inline-flex items-center gap-1.5">
        <button
          type="button"
          onClick={onVisualize}
          className="inline-flex items-center gap-1.5 rounded-full bg-paper-accent px-3.5 py-1.5 text-xs font-medium text-white transition hover:opacity-92 active:scale-[0.98]"
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>Visualize Scene</span>
        </button>

        {onListenFromHere && (
          <button
            type="button"
            onClick={onListenFromHere}
            aria-label="Listen from here"
            className="inline-flex items-center gap-1 rounded-full border border-paper-hairline bg-paper-bg/80 px-2.5 py-1.5 text-xs font-medium text-paper-ink transition hover:border-paper-accent"
          >
            <Headphones className="h-3.5 w-3.5 text-paper-accent" />
            <span>Listen here</span>
          </button>
        )}

        <div className="inline-flex items-center gap-1 rounded-full border border-paper-hairline bg-paper-bg/70 px-2 py-1">
          <Highlighter className="mr-0.5 h-3 w-3 text-paper-muted" />
          {HIGHLIGHT_SWATCHES.map((sw) => (
            <button
              key={sw.id}
              type="button"
              aria-label={sw.label}
              onClick={() => {
                setSelectedColor(sw.id);
                if (!showNoteInput) onHighlight(sw.id);
              }}
              className={`h-3.5 w-3.5 rounded-full transition ${
                selectedColor === sw.id ? 'scale-110 ring-2 ring-paper-ink/40' : 'opacity-75 hover:opacity-100'
              }`}
              style={{ backgroundColor: sw.dot }}
            />
          ))}
        </div>

        <button
          type="button"
          onClick={() => setShowNoteInput((v) => !v)}
          aria-label="Add note to highlight"
          className={`inline-flex h-7 w-7 items-center justify-center rounded-full transition ${
            showNoteInput ? 'bg-paper-accentSoft text-paper-accent' : 'text-paper-muted hover:bg-paper-surface hover:text-paper-ink'
          }`}
        >
          <MessageSquarePlus className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={onDismiss}
          aria-label="Clear selection"
          className="inline-flex h-7 w-7 items-center justify-center rounded-full text-paper-muted transition hover:bg-paper-surface hover:text-paper-ink"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {showNoteInput && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitHighlight();
          }}
          className="flex gap-1.5"
        >
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Add a note..."
            autoFocus
            className="flex-1 rounded-xl border border-paper-hairline bg-paper-bg/85 px-2.5 py-1 text-xs text-paper-ink outline-none focus:border-paper-accent"
          />
          <button
            type="submit"
            className="rounded-xl bg-paper-accent px-3 py-1 text-xs font-medium text-white"
          >
            Save
          </button>
        </form>
      )}
    </motion.div>
  );
}
