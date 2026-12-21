import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Bookmark,
  BookmarkCheck,
  Check,
  Copy,
  Headphones,
  Highlighter,
  Loader2,
  ScanEye,
  Volume2,
  X,
} from 'lucide-react';
import { lookupWordInContext } from '../services/dictionaryService';
import type { DictionaryEntry, SelectionContext, StoryEntityRecord } from '../types';

interface DictionaryPopoverProps {
  selection: SelectionContext;
  matchedEntity?: StoryEntityRecord | null;
  isWordSaved: (word: string) => boolean;
  onSaveWord: (entry: DictionaryEntry, sentence: string) => Promise<void>;
  onHighlightWord?: () => void;
  onOpenMatchedEntity?: (entity: StoryEntityRecord) => void;
  onCheckBookEntity?: (word: string) => void;
  onListenFromHere?: (sentence: string) => void;
  onClose: () => void;
}

export function DictionaryPopover({
  selection,
  matchedEntity,
  isWordSaved,
  onSaveWord,
  onHighlightWord,
  onOpenMatchedEntity,
  onCheckBookEntity,
  onListenFromHere,
  onClose,
}: DictionaryPopoverProps) {
  const [entry, setEntry] = useState<DictionaryEntry | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{
    left: number;
    top: number;
    flipped: boolean;
    caretX: number;
    dockBottom: boolean;
  }>({
    left: 16,
    top: 80,
    flipped: false,
    caretX: 160,
    dockBottom: false,
  });

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setEntry(null);
    setJustSaved(false);

    lookupWordInContext(selection.text, selection.sentence)
      .then((result) => {
        if (!active) return;
        setEntry(result);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to look up word.');
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [selection.text, selection.sentence]);

  useLayoutEffect(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const isMobileTouch = vw < 640 || window.matchMedia('(pointer: coarse)').matches;
    if (isMobileTouch) {
      setCoords({ left: 12, top: 0, flipped: false, caretX: 160, dockBottom: true });
      return;
    }

    const margin = 12;
    const cardWidth = Math.min(368, vw - margin * 2);
    const measuredHeight = cardRef.current?.offsetHeight || 256;

    const anchorCenterX = selection.rect.left + selection.rect.width / 2;
    const clampedLeft = Math.max(margin, Math.min(vw - cardWidth - margin, anchorCenterX - cardWidth / 2));
    const caretX = Math.max(20, Math.min(cardWidth - 20, anchorCenterX - clampedLeft));

    const spaceAbove = selection.rect.top;
    const shouldFlipBelow = spaceAbove < measuredHeight + 24;
    const rawTop = shouldFlipBelow
      ? selection.rect.bottom + 12
      : selection.rect.top - measuredHeight - 12;
    const clampedTop = Math.max(margin, Math.min(vh - measuredHeight - margin, rawTop));

    setCoords({ left: clampedLeft, top: clampedTop, flipped: shouldFlipBelow, caretX, dockBottom: false });
  }, [selection.rect, entry, loading, error, matchedEntity]);

  const saved = entry ? justSaved || isWordSaved(entry.word) : false;

  const handleSave = async () => {
    if (!entry || saving || saved) return;
    setSaving(true);
    try {
      await onSaveWord(entry, selection.sentence);
      setJustSaved(true);
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = () => {
    if (!navigator.clipboard?.writeText) return;
    void navigator.clipboard.writeText(selection.text).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    }).catch(() => {});
  };

  const playAudio = () => {
    if (!entry?.audioUrl) return;
    const audio = new Audio(entry.audioUrl);
    void audio.play().catch(() => {});
  };

  return (
    <motion.div
      ref={cardRef}
      role="dialog"
      aria-label="Word definition"
      initial={{ opacity: 0, y: coords.dockBottom ? 20 : coords.flipped ? -8 : 8, scale: coords.dockBottom ? 1 : 0.95 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: coords.dockBottom ? 16 : coords.flipped ? -6 : 6, scale: coords.dockBottom ? 1 : 0.95 }}
      transition={{ duration: 0.16, ease: 'easeOut' }}
      style={
        coords.dockBottom
          ? {
              position: 'fixed',
              left: '12px',
              right: '12px',
              bottom: '12px',
              marginLeft: 'auto',
              marginRight: 'auto',
              maxWidth: '420px',
              zIndex: 55,
            }
          : {
              position: 'fixed',
              left: `${coords.left}px`,
              top: `${coords.top}px`,
              width: `min(368px, calc(100vw - 24px))`,
              transformOrigin: `${coords.caretX}px ${coords.flipped ? 'top' : 'bottom'}`,
              zIndex: 55,
            }
      }
      className="glass-surface rounded-2xl border border-paper-hairline text-paper-ink shadow-popover pb-safe"
      onClick={(e) => e.stopPropagation()}
    >
      {!coords.dockBottom && (
        <div
          style={{ left: `${coords.caretX - 6}px` }}
          className={`pointer-events-none absolute h-3 w-3 rotate-45 border-paper-hairline bg-[var(--fr-elevated)] ${
            coords.flipped ? '-top-1.5 border-l border-t' : '-bottom-1.5 border-b border-r'
          }`}
        />
      )}

      <div className="p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="truncate font-serif text-xl font-medium tracking-tight text-paper-ink">
                {entry?.word ?? selection.text.replace(/^[^a-zA-Z]+|[^a-zA-Z]+$/g, '')}
              </h3>
              {entry?.audioUrl && (
                <button
                  type="button"
                  onClick={playAudio}
                  aria-label="Listen to pronunciation"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-paper-hairline text-paper-muted transition hover:border-paper-accent hover:text-paper-accent"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-2">
              {entry?.phonetic && (
                <span className="font-mono text-xs text-paper-muted">{entry.phonetic}</span>
              )}
              {entry?.inferredPos && (
                <span className="inline-flex items-center rounded-full bg-paper-accentSoft px-2 py-0.5 font-mono text-[11px] uppercase tracking-wider text-paper-accent">
                  {entry.inferredPos} · in context
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close definition"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-paper-muted transition hover:bg-paper-surface hover:text-paper-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Non-intrusive Story Bible match banner when word matches a character or place */}
        {matchedEntity && onOpenMatchedEntity && (
          <button
            type="button"
            onClick={() => onOpenMatchedEntity(matchedEntity)}
            className="mt-3 flex w-full items-center justify-between gap-2 rounded-xl border border-paper-accent/35 bg-paper-accentSoft/60 px-3 py-2 text-left text-xs font-medium text-paper-ink transition hover:border-paper-accent"
          >
            <span className="inline-flex items-center gap-2 truncate">
              <ScanEye className="h-3.5 w-3.5 shrink-0 text-paper-accent" />
              <span className="truncate">
                View {matchedEntity.type === 'character' ? 'Character' : 'Place'}: {matchedEntity.canonicalName}
              </span>
            </span>
            <span className="shrink-0 font-mono text-[11px] text-paper-accent">Open</span>
          </button>
        )}

        {/* Body */}
        <div className="mt-3 max-h-52 overflow-y-auto pr-1">
          {loading && (
            <div className="flex items-center gap-2 py-5 text-xs text-paper-muted">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-paper-accent" />
              <span>Looking up definition in context...</span>
            </div>
          )}

          {error && !loading && (
            <p className="py-3 text-xs leading-relaxed text-paper-muted">{error}</p>
          )}

          {entry && !loading && (
            <ol className="space-y-2.5">
              {entry.senses.slice(0, 3).map((sense, idx) => (
                <li
                  key={`${sense.partOfSpeech}-${idx}`}
                  className={`rounded-xl border px-3 py-2 text-xs leading-relaxed ${
                    sense.inContextMatch && idx === 0
                      ? 'border-paper-accent/35 bg-paper-accentSoft/40'
                      : 'border-paper-hairline/70 bg-paper-surface/40'
                  }`}
                >
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] uppercase tracking-wider text-paper-muted">
                      {sense.partOfSpeech}
                    </span>
                    {sense.inContextMatch && idx === 0 && (
                      <span className="font-mono text-[10px] uppercase tracking-wider text-paper-accent">
                        Best match
                      </span>
                    )}
                  </div>
                  <p className="text-[13px] leading-snug text-paper-ink">{sense.definition}</p>
                  {sense.example && (
                    <p className="mt-1 font-serif text-[12px] italic text-paper-muted">
                      &ldquo;{sense.example}&rdquo;
                    </p>
                  )}
                </li>
              ))}
            </ol>
          )}
        </div>

        {/* Footer actions */}
        <div className="mt-3 space-y-2 border-t border-paper-hairline pt-2.5">
          <div className="flex flex-wrap gap-1.5">
            {onHighlightWord && (
              <button
                type="button"
                onClick={onHighlightWord}
                className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-paper-hairline bg-paper-surface/70 px-3 py-1.5 text-xs font-medium text-paper-ink transition hover:border-paper-accent"
              >
                <Highlighter className="h-3.5 w-3.5 text-paper-accent" />
                <span>Highlight</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-paper-hairline bg-paper-surface/70 px-3 py-1.5 text-xs font-medium text-paper-ink transition hover:border-paper-accent"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-paper-accent" /> : <Copy className="h-3.5 w-3.5 text-paper-muted" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>

            {onListenFromHere && (
              <button
                type="button"
                onClick={() => onListenFromHere(selection.sentence || selection.text)}
                className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-paper-hairline bg-paper-surface/70 px-3 py-1.5 text-xs font-medium text-paper-ink transition hover:border-paper-accent"
              >
                <Headphones className="h-3.5 w-3.5 text-paper-accent" />
                <span>Listen</span>
              </button>
            )}

            {!matchedEntity && onCheckBookEntity && (
              <button
                type="button"
                onClick={() => onCheckBookEntity(selection.text)}
                className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-paper-accent/30 bg-paper-accentSoft/40 px-3 py-1.5 text-xs font-medium text-paper-accent transition hover:bg-paper-accentSoft"
              >
                <ScanEye className="h-3.5 w-3.5" />
                <span>Check book</span>
              </button>
            )}
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="truncate font-mono text-[10px] text-paper-muted">
              {entry?.attribution ?? 'FreeDictionaryAPI · Wiktionary'}
            </span>

            {entry && (
              <button
                type="button"
                onClick={() => void handleSave()}
                disabled={saving || saved}
                className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-semibold transition ${
                  saved
                    ? 'border border-paper-hairline bg-paper-surface text-paper-muted'
                    : 'bg-paper-accent text-paper-accentInk hover:opacity-90'
                }`}
              >
                {saved ? <BookmarkCheck className="h-3.5 w-3.5 text-paper-accent" /> : <Bookmark className="h-3.5 w-3.5" />}
                <span>{saved ? 'Saved' : saving ? 'Saving...' : 'Save Word'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
}
