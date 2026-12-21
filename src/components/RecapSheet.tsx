import { motion } from 'framer-motion';
import { History, RefreshCw, X } from 'lucide-react';
import type { RecapResult } from '../types';

interface RecapSheetProps {
  bookTitle: string;
  chapterLabel: string;
  loading: boolean;
  recap: RecapResult | null;
  onRefresh: () => void;
  onClose: () => void;
}

export function RecapSheet({
  bookTitle,
  chapterLabel,
  loading,
  recap,
  onRefresh,
  onClose,
}: RecapSheetProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="recap-sheet-title"
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
    >
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.16, ease: 'easeOut' }}
        onClick={onClose}
        className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
      />

      <motion.section
        initial={{ opacity: 0, y: 24, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 16, scale: 0.96 }}
        transition={{ duration: 0.2, ease: 'easeOut' }}
        className="glass-surface relative z-10 w-full max-w-lg rounded-t-3xl border border-paper-hairline p-5 text-paper-ink shadow-popover pb-safe sm:rounded-3xl sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-paper-accent">
              <History className="h-3.5 w-3.5" />
              <span>Spoiler-safe recap</span>
            </div>
            <h2 id="recap-sheet-title" className="mt-1 font-serif text-xl font-medium text-paper-ink">
              Previously in {bookTitle}
            </h2>
            <p className="mt-0.5 text-xs text-paper-muted">
              Up to {chapterLabel || 'your current spot'}
            </p>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              aria-label="Refresh recap"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full text-paper-muted transition hover:bg-paper-surface hover:text-paper-ink disabled:opacity-40"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin text-paper-accent' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close recap"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full text-paper-muted transition hover:bg-paper-surface hover:text-paper-ink"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="mt-5">
          {loading ? (
            <div className="space-y-3" aria-busy="true" aria-label="Building spoiler-safe recap">
              <div className="h-4 w-11/12 animate-pulse rounded bg-paper-hairline" />
              <div className="h-4 w-10/12 animate-pulse rounded bg-paper-hairline" />
              <div className="h-4 w-9/12 animate-pulse rounded bg-paper-hairline" />
              <div className="mt-4 h-12 w-full animate-pulse rounded-2xl bg-paper-surface" />
            </div>
          ) : recap ? (
            <div className="space-y-4">
              <ul className="space-y-3 text-sm leading-relaxed text-paper-ink">
                {recap.bullets.map((bullet, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-paper-accent" />
                    <span className="max-w-[62ch]">{bullet}</span>
                  </li>
                ))}
              </ul>

              <div className="rounded-2xl border border-paper-hairline bg-paper-surface/65 p-3.5">
                <p className="font-mono text-[10px] uppercase tracking-wider text-paper-muted">
                  Where you left off
                </p>
                <p className="mt-1 max-w-[62ch] font-serif text-sm leading-relaxed text-paper-ink">
                  {recap.lastSceneLine}
                </p>
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="font-mono text-[10px] text-paper-muted">
                  {recap.source === 'ai'
                    ? 'AI summary · Strictly before your current spot'
                    : 'Offline chapter recap · Add a free Gemini/Groq key for deeper summaries'}
                </span>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-full bg-paper-accent px-5 py-2 text-xs font-semibold text-paper-accentInk transition hover:opacity-92"
                >
                  Back to story
                </button>
              </div>
            </div>
          ) : (
            <p className="text-sm text-paper-muted">
              Open a few pages first so FrameRead can summarize what happened so far.
            </p>
          )}
        </div>
      </motion.section>
    </div>
  );
}
