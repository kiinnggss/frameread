import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Headphones, Layers } from 'lucide-react';
import { splitChapterIntoBeats } from '../services/readingAidService';
import type { ChapterTextSlice } from '../services/storyBibleService';
import type { TypographySettings } from '../types';

interface BeatReaderViewProps {
  chapters: ChapterTextSlice[];
  currentChapter: number;
  typography: TypographySettings;
  onChangeChapter: (spineIndex: number) => void;
  onListenFromText?: (text: string) => void;
  onExitBeatMode: () => void;
}

function renderBionicText(text: string, enabled: boolean) {
  if (!enabled) return text;
  const tokens = text.split(/(\s+)/);
  return tokens.map((token, idx) => {
    if (!token || /^\s+$/.test(token)) return token;
    const match = token.match(/^([^a-zA-Z]*)([a-zA-Z]+)([^a-zA-Z]*)$/);
    if (!match || match[2].length < 3) return token;
    const [, lead, word, trail] = match;
    const splitAt = Math.max(1, Math.ceil(word.length * 0.42));
    return (
      <span key={idx}>
        {lead}
        <strong className="font-semibold">{word.slice(0, splitAt)}</strong>
        {word.slice(splitAt)}
        {trail}
      </span>
    );
  });
}

export function BeatReaderView({
  chapters,
  currentChapter,
  typography,
  onChangeChapter,
  onListenFromText,
  onExitBeatMode,
}: BeatReaderViewProps) {
  const chapterArrayIdx = useMemo(() => {
    const exact = chapters.findIndex((c) => c.index === currentChapter);
    if (exact >= 0) return exact;
    return Math.max(0, Math.min(chapters.length - 1, currentChapter));
  }, [chapters, currentChapter]);

  const activeChapter = chapters[chapterArrayIdx] ?? null;
  const beats = useMemo(
    () => (activeChapter ? splitChapterIntoBeats(activeChapter.text) : []),
    [activeChapter],
  );

  const [beatIdx, setBeatIdx] = useState(0);

  useEffect(() => {
    setBeatIdx(0);
  }, [chapterArrayIdx]);

  const safeBeatIdx = Math.max(0, Math.min(Math.max(0, beats.length - 1), beatIdx));
  const currentBeat = beats[safeBeatIdx] ?? '';
  const paragraphs = currentBeat.split(/\n{2,}/);
  const progressPct = beats.length > 1 ? Math.round(((safeBeatIdx + 1) / beats.length) * 100) : 100;

  const goNext = () => {
    if (safeBeatIdx + 1 < beats.length) {
      setBeatIdx(safeBeatIdx + 1);
    } else if (chapterArrayIdx + 1 < chapters.length) {
      onChangeChapter(chapters[chapterArrayIdx + 1].index);
    }
  };

  const goPrev = () => {
    if (safeBeatIdx > 0) {
      setBeatIdx(safeBeatIdx - 1);
    } else if (chapterArrayIdx > 0) {
      onChangeChapter(chapters[chapterArrayIdx - 1].index);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'ArrowRight' || e.key === ' ') {
        e.preventDefault();
        goNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrev();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!activeChapter) {
    return (
      <div className="flex h-full flex-col items-center justify-center px-6 text-center">
        <p className="font-serif text-lg text-paper-ink">Preparing chapter beats...</p>
        <p className="mt-1 max-w-[60ch] text-xs text-paper-muted">
          Once the chapter text loads, each tap serves one short beat at a time.
        </p>
      </div>
    );
  }

  return (
    <div className="flex h-full w-full flex-col items-center justify-between px-4 pb-20 pt-20 sm:px-8">
      {/* Beat progress strip */}
      <div className="w-full max-w-[62ch]">
        <div className="flex items-center justify-between gap-2 text-xs text-paper-muted">
          <span className="truncate font-mono text-[11px] uppercase tracking-wider">
            {activeChapter.title}
          </span>
          <div className="flex shrink-0 items-center gap-3">
            <span className="font-mono text-[11px] tabular-nums">
              Beat {safeBeatIdx + 1} / {beats.length}
            </span>
            <button
              type="button"
              onClick={onExitBeatMode}
              className="inline-flex items-center gap-1 rounded-full border border-paper-hairline px-2.5 py-1 text-[11px] font-medium text-paper-ink transition hover:border-paper-accent"
            >
              <Layers className="h-3 w-3 text-paper-accent" />
              <span>Full page</span>
            </button>
          </div>
        </div>
        <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-paper-hairline">
          <div
            className="h-full rounded-full bg-paper-accent transition-all duration-200 ease-out"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* Focused single beat card (tap anywhere to advance) */}
      <div
        role="button"
        tabIndex={0}
        onClick={goNext}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            goNext();
          }
        }}
        aria-label="Advance to next reading beat"
        className="my-auto flex w-full max-w-[62ch] cursor-pointer flex-col justify-center rounded-3xl border border-paper-hairline bg-paper-surface/55 px-6 py-8 transition hover:border-paper-accent/50 sm:px-10 sm:py-12"
      >
        <div
          style={{
            fontSize: `${Math.min(24, typography.fontSize + 2)}px`,
            lineHeight: Math.max(1.65, typography.lineHeight),
          }}
          className={`space-y-5 text-paper-ink ${
            typography.fontFamily === 'serif' ? 'font-serif' : 'font-sans'
          }`}
        >
          {paragraphs.map((p, idx) => (
            <p key={idx}>{renderBionicText(p, Boolean(typography.bionicReading))}</p>
          ))}
        </div>

        <div className="mt-6 flex items-center justify-between border-t border-paper-hairline/70 pt-3.5 text-xs text-paper-muted">
          <span>Tap card for next beat</span>
          {onListenFromText && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onListenFromText(currentBeat);
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-paper-hairline bg-paper-bg px-3 py-1 text-[11px] font-medium text-paper-ink transition hover:border-paper-accent"
            >
              <Headphones className="h-3 w-3 text-paper-accent" />
              <span>Listen</span>
            </button>
          )}
        </div>
      </div>

      {/* Thumb-friendly beat navigation */}
      <div className="flex w-full max-w-[62ch] items-center justify-between gap-3">
        <button
          type="button"
          onClick={goPrev}
          disabled={safeBeatIdx === 0 && chapterArrayIdx === 0}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-paper-hairline px-4 py-2 text-xs font-medium text-paper-ink transition hover:border-paper-accent disabled:opacity-40"
        >
          <ChevronLeft className="h-4 w-4" />
          <span>Previous</span>
        </button>

        <button
          type="button"
          onClick={goNext}
          disabled={safeBeatIdx + 1 >= beats.length && chapterArrayIdx + 1 >= chapters.length}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-paper-accent px-6 py-2 text-xs font-semibold text-paper-accentInk transition hover:opacity-92 active:scale-[0.98] disabled:opacity-40"
        >
          <span>
            {safeBeatIdx + 1 < beats.length ? 'Next beat' : 'Next chapter'}
          </span>
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
