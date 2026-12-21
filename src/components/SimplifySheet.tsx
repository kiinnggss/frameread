import { motion } from 'framer-motion';
import { BookOpenText, Headphones, X } from 'lucide-react';
import type { SimplifyResult } from '../types';

interface SimplifySheetProps {
  passage: string;
  loading: boolean;
  result: SimplifyResult | null;
  onListenFromHere?: () => void;
  onClose: () => void;
}

export function SimplifySheet({
  passage,
  loading,
  result,
  onListenFromHere,
  onClose,
}: SimplifySheetProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="simplify-sheet-title"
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
              <BookOpenText className="h-3.5 w-3.5" />
              <span>Plain English</span>
            </div>
            <h2 id="simplify-sheet-title" className="mt-1 font-serif text-lg font-medium text-paper-ink">
              What is happening here
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close explanation"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full text-paper-muted transition hover:bg-paper-surface hover:text-paper-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 line-clamp-3 rounded-2xl border border-paper-hairline bg-paper-surface/55 px-3.5 py-2.5 font-serif text-xs italic leading-relaxed text-paper-muted">
          &ldquo;{passage}&rdquo;
        </p>

        <div className="mt-4">
          {loading ? (
            <div className="space-y-2.5" aria-busy="true" aria-label="Simplifying passage">
              <div className="h-4 w-full animate-pulse rounded bg-paper-hairline" />
              <div className="h-4 w-10/12 animate-pulse rounded bg-paper-hairline" />
              <div className="mt-3 h-3 w-8/12 animate-pulse rounded bg-paper-surface" />
            </div>
          ) : result ? (
            <div className="space-y-3">
              <p className="max-w-[62ch] text-sm leading-relaxed text-paper-ink">
                {result.plainEnglish}
              </p>

              {result.subtext && (
                <p className="max-w-[62ch] text-xs leading-relaxed text-paper-muted">
                  {result.subtext}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                {onListenFromHere ? (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onListenFromHere();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-paper-hairline px-3.5 py-2 text-xs font-medium text-paper-ink transition hover:border-paper-accent"
                  >
                    <Headphones className="h-3.5 w-3.5 text-paper-accent" />
                    <span>Listen from here</span>
                  </button>
                ) : (
                  <span />
                )}

                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-full bg-paper-accent px-5 py-2 text-xs font-semibold text-paper-accentInk transition hover:opacity-92"
                >
                  Got it
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </motion.section>
    </div>
  );
}
