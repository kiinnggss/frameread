import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowUp,
  BookOpen,
  Clock,
  Loader2,
  MapPin,
  RefreshCw,
  Shirt,
  Sparkles,
  User,
} from 'lucide-react';
import {
  handleTiltLeave,
  handleTiltMove,
  useScrollProgress,
} from '../hooks/useStudioMotion';
import {
  getSpoilerSafeEntityView,
  indexBookStoryBibleUpTo,
  renderStoryEntityVisual,
} from '../services/storyBibleService';
import {
  getStoryBible,
  listHighlights,
  listSavedWords,
  listStoryEntities,
} from '../storage/bookStore';
import type {
  BookRecord,
  BookStoryBibleRecord,
  PromptProvider,
  StoryEntityRecord,
} from '../types';
import { EntityXRaySheet } from './EntityXRaySheet';

interface BookDossierViewProps {
  book: BookRecord;
  pollinationsApiKey: string;
  promptProvider: PromptProvider;
  promptApiKey: string;
  onStartReading: () => void;
  onBack: () => void;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function EntityMiniCard({
  entity,
  currentChapter,
  onClick,
}: {
  entity: StoryEntityRecord;
  currentChapter: number;
  onClick: () => void;
}) {
  const [imgUrl, setImgUrl] = useState<string | null>(null);
  const safe = useMemo(
    () => getSpoilerSafeEntityView(entity, currentChapter),
    [entity, currentChapter],
  );

  useEffect(() => {
    if (!entity.imageBlob) {
      setImgUrl(null);
      return;
    }
    const url = URL.createObjectURL(entity.imageBlob);
    setImgUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [entity.imageBlob]);

  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex flex-col overflow-hidden rounded-2xl border border-paper-hairline bg-paper-surface/70 text-left transition hover:border-paper-accent"
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-paper-surface">
        {imgUrl ? (
          <img
            src={imgUrl}
            alt={entity.canonicalName}
            className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 px-3 text-center">
            {entity.imageStatus === 'generating' ? (
              <Loader2 className="h-4 w-4 animate-spin text-paper-accent" />
            ) : entity.type === 'character' ? (
              <User className="h-5 w-5 text-paper-muted" />
            ) : (
              <MapPin className="h-5 w-5 text-paper-muted" />
            )}
            <span className="font-mono text-[11px] text-paper-muted">
              {entity.imageStatus === 'generating' ? 'Rendering...' : 'Tap for details'}
            </span>
          </div>
        )}
        <span className="absolute left-2 top-2 rounded-full bg-black/75 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-white">
          {entity.type}
        </span>
      </div>

      <div className="flex flex-1 flex-col p-3">
        <p className="truncate font-serif text-base font-medium text-paper-ink">
          {entity.canonicalName}
        </p>
        <p className="truncate text-xs text-paper-muted">{entity.role}</p>
        {entity.type === 'character' && safe.currentOutfit && (
          <p className="mt-2 line-clamp-2 flex items-start gap-1 text-[11px] leading-snug text-paper-accent">
            <Shirt className="mt-0.5 h-3 w-3 shrink-0" />
            <span>{safe.currentOutfit}</span>
          </p>
        )}
      </div>
    </button>
  );
}

export function BookDossierView({
  book,
  pollinationsApiKey,
  promptProvider,
  promptApiKey,
  onStartReading,
  onBack,
}: BookDossierViewProps) {
  const [tab, setTab] = useState<'about' | 'world'>('about');
  const [bible, setBible] = useState<BookStoryBibleRecord | null>(null);
  const [entities, setEntities] = useState<StoryEntityRecord[]>([]);
  const [noteCounts, setNoteCounts] = useState({ highlights: 0, words: 0 });
  const [indexing, setIndexing] = useState(false);
  const [entityFilter, setEntityFilter] = useState<'all' | 'character' | 'location'>('all');
  const [selectedEntity, setSelectedEntity] = useState<StoryEntityRecord | null>(null);
  const { scrolled, progress, showBackToTop } = useScrollProgress(24);

  const estimatedChapter = useMemo(() => {
    if (!bible || bible.totalChapters <= 1) return 0;
    return Math.min(
      bible.totalChapters - 1,
      Math.max(0, Math.floor((book.percentage / 100) * bible.totalChapters)),
    );
  }, [bible, book.percentage]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && selectedEntity) {
        setSelectedEntity(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedEntity]);

  const loadAndIndex = useCallback(
    async (expandAhead = false) => {
      setIndexing(true);
      try {
        const [existingBible, existingEntities, hls, words] = await Promise.all([
          getStoryBible(book.id),
          listStoryEntities(book.id),
          listHighlights(book.id),
          listSavedWords(book.id),
        ]);
        if (existingBible) setBible(existingBible);
        if (existingEntities.length > 0) setEntities(existingEntities);
        setNoteCounts({ highlights: hls.length, words: words.length });

        const targetCh = expandAhead
          ? (existingBible?.indexedChapters.length ?? 0) + 1
          : Math.max(0, estimatedChapter);

        const result = await indexBookStoryBibleUpTo({
          book,
          targetChapterIndex: targetCh,
          promptProvider,
          promptApiKey,
          forceAllLoaded: expandAhead,
        });
        if (result) {
          setBible(result.bible);
          setEntities(result.entities);
        }
      } finally {
        setIndexing(false);
      }
    },
    [book, estimatedChapter, promptProvider, promptApiKey],
  );

  useEffect(() => {
    void loadAndIndex(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book.id]);

  const handleGenerateEntityVisual = useCallback(
    async (entity: StoryEntityRecord, customNote?: string) => {
      if (!bible) return;
      const updated = await renderStoryEntityVisual({
        entity,
        world: bible.world,
        currentChapter: estimatedChapter,
        pollinationsApiKey,
        customNote,
        onStatusChange: (next) => {
          setEntities((prev) => prev.map((e) => (e.id === next.id ? next : e)));
          setSelectedEntity((curr) => (curr?.id === next.id ? next : curr));
        },
      });
      setEntities((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
      setSelectedEntity((curr) => (curr?.id === updated.id ? updated : curr));
    },
    [bible, estimatedChapter, pollinationsApiKey],
  );

  const filteredEntities = useMemo(() => {
    if (entityFilter === 'all') return entities;
    return entities.filter((e) => e.type === entityFilter);
  }, [entities, entityFilter]);

  const charCount = entities.filter((e) => e.type === 'character').length;
  const locCount = entities.filter((e) => e.type === 'location').length;

  return (
    <div className="relative min-h-[100dvh] overflow-x-hidden bg-paper-bg text-paper-ink">
      <header
        className={`sticky top-0 z-20 pt-safe transition-all duration-200 ${
          scrolled
            ? 'glass-surface border-b border-paper-hairline'
            : 'border-b border-transparent bg-paper-bg/80 backdrop-blur-md'
        }`}
      >
        <div
          className={`mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 transition-all duration-200 sm:px-6 ${
            scrolled ? 'py-2.5' : 'py-4'
          }`}
        >
          <button
            type="button"
            onClick={onBack}
            className="inline-flex min-h-[40px] items-center gap-2 text-xs font-semibold tracking-[0.16em] text-paper-ink transition hover:text-paper-accent"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Library</span>
          </button>

          <nav className="flex items-center gap-3 text-xs sm:gap-5">
            <button
              type="button"
              onClick={() => setTab('about')}
              className={`min-h-[36px] px-1 transition ${
                tab === 'about'
                  ? 'font-semibold text-paper-ink underline decoration-paper-accent underline-offset-4'
                  : 'text-paper-muted hover:text-paper-ink'
              }`}
            >
              About
            </button>
            <button
              type="button"
              onClick={() => setTab('world')}
              className={`min-h-[36px] px-1 transition ${
                tab === 'world'
                  ? 'font-semibold text-paper-ink underline decoration-paper-accent underline-offset-4'
                  : 'text-paper-muted hover:text-paper-ink'
              }`}
            >
              Cast &amp; World
            </button>
            <button
              type="button"
              onClick={onStartReading}
              className="min-h-[36px] rounded-full bg-paper-accent px-4 py-1.5 text-xs font-semibold text-paper-accentInk transition hover:opacity-90"
            >
              Read
            </button>
          </nav>
        </div>
        <div
          aria-hidden="true"
          className="h-[1.5px] origin-left bg-paper-accent/80 transition-opacity duration-200"
          style={{
            transform: `scaleX(${progress})`,
            opacity: scrolled ? 1 : 0,
          }}
        />
      </header>

      <main className="relative z-10 mx-auto max-w-3xl px-5 pb-20 pt-6 sm:px-6">
        {tab === 'about' ? (
          <div className="space-y-8">
            <section className="grid grid-cols-1 items-start gap-6 sm:grid-cols-[200px_1fr] sm:gap-8">
              <button
                type="button"
                onClick={onStartReading}
                onMouseMove={(e) => handleTiltMove(e, 5)}
                onMouseLeave={handleTiltLeave}
                aria-label={`Read ${book.title}`}
                className="fr-tilt-card group relative mx-auto aspect-[2/3] w-[170px] overflow-hidden rounded-2xl border border-paper-hairline bg-paper-surface shadow-book sm:mx-0 sm:w-full"
              >
                {book.coverDataUrl ? (
                  <img
                    src={book.coverDataUrl}
                    alt={book.title}
                    decoding="sync"
                    fetchPriority="high"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col justify-between bg-gradient-to-b from-[#2B241E] to-[#14110E] p-4 text-left text-[#F6EFE2]">
                    <span className="font-mono text-[11px] uppercase tracking-widest text-[#E8CA68]">
                      {book.format}
                    </span>
                    <div>
                      <p className="line-clamp-3 font-serif text-base font-medium">
                        {book.title}
                      </p>
                      <p className="mt-1 text-xs opacity-75">{book.author}</p>
                    </div>
                  </div>
                )}
              </button>

              <div className="flex flex-col justify-between space-y-5">
                <div className="space-y-3">
                  <h1 className="font-serif text-[clamp(1.6rem,3.6vw,2.4rem)] font-medium leading-[1.15] tracking-tight text-paper-ink">
                    {book.title}
                  </h1>
                  <p className="font-serif text-base italic text-paper-muted">{book.author}</p>

                  {/* Practical reader metadata */}
                  <div className="flex flex-wrap gap-x-4 gap-y-1.5 font-mono text-xs tabular-nums text-paper-muted">
                    <span>{book.format.toUpperCase()}</span>
                    <span>{formatFileSize(book.fileSize)}</span>
                    <span>{book.percentage}% read</span>
                    {bible && bible.totalChapters > 0 && (
                      <span>{bible.totalChapters} {bible.totalChapters === 1 ? 'section' : 'sections'}</span>
                    )}
                    {noteCounts.highlights + noteCounts.words > 0 && (
                      <span>
                        {noteCounts.highlights} notes · {noteCounts.words} words
                      </span>
                    )}
                  </div>

                  {bible ? (
                    <p className="max-w-[62ch] text-sm leading-relaxed text-paper-ink/90">
                      {bible.world.genre} · {bible.world.eraAndTimeline}. {bible.world.toneAndLighting}.
                    </p>
                  ) : (
                    <p className="max-w-[62ch] text-sm leading-relaxed text-paper-muted">
                      Scanning opening chapters to map characters and places automatically.
                    </p>
                  )}

                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setTab('world')}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-paper-hairline bg-paper-surface px-3.5 py-1 font-mono text-xs text-paper-accent transition hover:border-paper-accent"
                    >
                      {indexing ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                      <span className="tabular-nums">
                        {charCount} Cast · {locCount} Places
                      </span>
                    </button>
                  </div>
                </div>

                <div>
                  <button
                    type="button"
                    onClick={onStartReading}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-paper-accent px-6 py-3 text-xs font-semibold uppercase tracking-wider text-paper-accentInk shadow-editorial transition hover:opacity-92 active:scale-[0.98] sm:w-auto sm:px-7"
                  >
                    <BookOpen className="h-4 w-4" />
                    <span>{book.percentage > 0 ? 'Resume Reading' : 'Start Reading'}</span>
                  </button>
                </div>
              </div>
            </section>

            {entities.length > 0 && (
              <section className="border-t border-paper-hairline pt-6">
                <div className="mb-3 flex items-center justify-between">
                  <span className="font-mono text-xs uppercase tracking-wider text-paper-muted">
                    Discovered Cast &amp; Places
                  </span>
                  <button
                    type="button"
                    onClick={() => setTab('world')}
                    className="font-mono text-xs text-paper-accent hover:underline"
                  >
                    View all
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {entities.slice(0, 8).map((ent) => (
                    <button
                      key={ent.id}
                      type="button"
                      onClick={() => setSelectedEntity(ent)}
                      className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full border border-paper-hairline bg-paper-surface/70 px-3.5 py-1.5 text-xs text-paper-ink transition hover:border-paper-accent hover:text-paper-accent"
                    >
                      {ent.type === 'character' ? (
                        <User className="h-3.5 w-3.5 text-paper-accent" />
                      ) : (
                        <MapPin className="h-3.5 w-3.5 text-paper-accent" />
                      )}
                      <span>{ent.canonicalName}</span>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
        ) : (
          <div className="space-y-6">
            {bible && (
              <section className="rounded-2xl border border-paper-hairline bg-paper-surface/60 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <span className="font-mono text-xs uppercase tracking-wider text-paper-accent">
                      Story World
                    </span>
                    <h2 className="mt-1 font-serif text-2xl font-medium text-paper-ink">
                      {bible.world.genre}
                    </h2>
                  </div>
                  <button
                    type="button"
                    disabled={indexing}
                    onClick={() => void loadAndIndex(true)}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-paper-hairline bg-paper-bg px-3.5 py-1.5 font-mono text-xs text-paper-ink transition hover:border-paper-accent hover:text-paper-accent disabled:opacity-45"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${indexing ? 'animate-spin text-paper-accent' : ''}`} />
                    <span className="tabular-nums">
                      {indexing
                        ? 'Scanning...'
                        : `Scan Ahead (${bible.indexedChapters.length}/${bible.totalChapters})`}
                    </span>
                  </button>
                </div>

                <div className="mt-4 grid gap-3 text-xs sm:grid-cols-2">
                  <div className="rounded-xl border border-paper-hairline bg-paper-bg/75 p-3.5">
                    <div className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-paper-accent">
                      <Clock className="h-3.5 w-3.5" />
                      <span>Era &amp; Timeline</span>
                    </div>
                    <p className="mt-1.5 max-w-[62ch] leading-relaxed text-paper-ink">
                      {bible.world.eraAndTimeline}
                    </p>
                  </div>

                  <div className="rounded-xl border border-paper-hairline bg-paper-bg/75 p-3.5">
                    <div className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-paper-accent">
                      <Shirt className="h-3.5 w-3.5" />
                      <span>Wardrobe &amp; Style</span>
                    </div>
                    <p className="mt-1.5 max-w-[62ch] leading-relaxed text-paper-ink">
                      {bible.world.wardrobeRules}
                    </p>
                  </div>
                </div>
              </section>
            )}

            <div className="flex flex-wrap gap-2">
              {(['all', 'character', 'location'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setEntityFilter(f)}
                  className={`min-h-[36px] rounded-full px-4 py-1.5 font-mono text-xs uppercase tracking-wider transition ${
                    entityFilter === f
                      ? 'bg-paper-accent font-semibold text-paper-accentInk'
                      : 'border border-paper-hairline bg-paper-surface/60 text-paper-muted hover:text-paper-ink'
                  }`}
                >
                  {f === 'all'
                    ? `All (${entities.length})`
                    : f === 'character'
                      ? `Cast (${charCount})`
                      : `Places (${locCount})`}
                </button>
              ))}
            </div>

            {filteredEntities.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-paper-hairline p-8 text-center">
                <p className="font-serif text-lg text-paper-ink">Scanning story world...</p>
                <p className="mx-auto mt-1 max-w-[60ch] text-xs leading-relaxed text-paper-muted">
                  Characters and locations appear automatically as chapters are scanned.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3">
                {filteredEntities.map((ent) => (
                  <EntityMiniCard
                    key={ent.id}
                    entity={ent}
                    currentChapter={estimatedChapter}
                    onClick={() => setSelectedEntity(ent)}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      <AnimatePresence>
        {showBackToTop && (
          <motion.button
            type="button"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            aria-label="Back to top"
            className="glass-surface fixed bottom-5 right-5 z-30 inline-flex h-11 w-11 items-center justify-center rounded-full border border-paper-hairline text-paper-ink shadow-popover transition hover:border-paper-accent hover:text-paper-accent"
          >
            <ArrowUp className="h-4 w-4" />
          </motion.button>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {selectedEntity && (
          <EntityXRaySheet
            entity={selectedEntity}
            allEntities={entities}
            world={bible?.world ?? null}
            currentChapter={estimatedChapter}
            onSelectEntity={setSelectedEntity}
            onGenerateVisual={handleGenerateEntityVisual}
            onClose={() => setSelectedEntity(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
