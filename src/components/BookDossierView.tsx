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
  handleSpotlightMove,
  handleTiltLeave,
  handleTiltMove,
  useMagneticPull,
  useScrollProgress,
} from '../hooks/useStudioMotion';
import {
  getSpoilerSafeEntityView,
  indexBookStoryBibleUpTo,
  renderStoryEntityVisual,
} from '../services/storyBibleService';
import { getStoryBible, listStoryEntities } from '../storage/bookStore';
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
      onMouseMove={handleSpotlightMove}
      className="fr-spotlight-card group flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#111115] text-left transition hover:border-white/25"
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#18181E]">
        {imgUrl ? (
          <img
            src={imgUrl}
            alt={entity.canonicalName}
            className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.04]"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-[radial-gradient(circle_at_35%_30%,rgba(232,202,104,0.16),transparent_65%)] px-3 text-center">
            {entity.imageStatus === 'generating' ? (
              <Loader2 className="h-4 w-4 animate-spin text-[#E8CA68]" />
            ) : entity.type === 'character' ? (
              <User className="h-5 w-5 text-white/35" />
            ) : (
              <MapPin className="h-5 w-5 text-white/35" />
            )}
            <span className="font-mono text-[9px] uppercase tracking-wider text-white/40">
              {entity.imageStatus === 'generating' ? 'Rendering...' : 'Tap to visualize'}
            </span>
          </div>
        )}
        <span className="absolute left-2 top-2 rounded-full bg-black/70 px-2 py-0.5 font-mono text-[9px] uppercase tracking-wider text-[#E8CA68] backdrop-blur-sm">
          {entity.type}
        </span>
      </div>

      <div className="flex flex-1 flex-col p-3">
        <p className="truncate font-serif text-base font-medium text-white">
          {entity.canonicalName}
        </p>
        <p className="truncate text-[11px] text-white/55">{entity.role}</p>
        {entity.type === 'character' && safe.currentOutfit && (
          <p className="mt-2 line-clamp-2 flex items-start gap-1 text-[10px] leading-snug text-[#E8CA68]/85">
            <Shirt className="mt-0.5 h-3 w-3 shrink-0" />
            <span>{safe.currentOutfit}</span>
          </p>
        )}
      </div>
    </button>
  );
}

/**
 * Split book title into staggered light/bold Swiss-editorial lines matching
 * the Dribbble BookVerse/MOVIWA detail screen aesthetic.
 */
function buildTitleLines(title: string): Array<{ text: string; bold: boolean; align: 'left' | 'center' | 'right' }> {
  const words = title.toUpperCase().split(/\s+/).filter(Boolean);
  if (words.length <= 2) {
    return [
      { text: words[0] ?? 'UNTITLED', bold: false, align: 'left' },
      ...(words[1] ? [{ text: words[1], bold: true, align: 'center' as const }] : []),
    ];
  }
  const lines: Array<{ text: string; bold: boolean; align: 'left' | 'center' | 'right' }> = [];
  const aligns: Array<'left' | 'center' | 'right'> = ['left', 'center', 'left', 'center'];
  let i = 0;
  let lineIdx = 0;
  while (i < words.length && lineIdx < 4) {
    const take = lineIdx === 0 ? 1 : lineIdx === 1 ? Math.min(2, words.length - i) : Math.min(2, words.length - i);
    lines.push({
      text: words.slice(i, i + take).join(' '),
      bold: lineIdx % 2 === 1,
      align: aligns[lineIdx % aligns.length],
    });
    i += take;
    lineIdx += 1;
  }
  if (i < words.length && lines.length > 0) {
    lines[lines.length - 1].text = `${lines[lines.length - 1].text} ${words.slice(i).join(' ')}`;
  }
  return lines;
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
  const [indexing, setIndexing] = useState(false);
  const [entityFilter, setEntityFilter] = useState<'all' | 'character' | 'location'>('all');
  const [selectedEntity, setSelectedEntity] = useState<StoryEntityRecord | null>(null);
  const { scrolled, progress, showBackToTop } = useScrollProgress(24);
  const primaryCtaMagnetic = useMagneticPull(5);

  // Estimate current chapter index from progress for spoiler-safe viewing
  const estimatedChapter = useMemo(() => {
    if (!bible || bible.totalChapters <= 1) return 0;
    return Math.min(
      bible.totalChapters - 1,
      Math.max(0, Math.floor((book.percentage / 100) * bible.totalChapters)),
    );
  }, [bible, book.percentage]);

  const titleLines = useMemo(() => buildTitleLines(book.title), [book.title]);

  const loadAndIndex = useCallback(
    async (expandAhead = false) => {
      setIndexing(true);
      try {
        const existingBible = await getStoryBible(book.id);
        const existingEntities = await listStoryEntities(book.id);
        if (existingBible) setBible(existingBible);
        if (existingEntities.length > 0) setEntities(existingEntities);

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
    <div className="relative min-h-[100dvh] overflow-x-hidden bg-[#060608] text-white">
      {/* Volumetric directional light shaft */}
      <div
        aria-hidden="true"
        className="fr-light-shaft pointer-events-none fixed inset-0 z-0"
      />

      {/* Shrinking Frosted-Glass Sticky Nav + Hairline Scroll Progress */}
      <header
        className={`sticky top-0 z-20 pt-safe transition-all duration-300 ${
          scrolled
            ? 'border-b border-white/10 bg-[#060608]/85 backdrop-blur-xl'
            : 'border-b border-transparent bg-[#060608]/45 backdrop-blur-md'
        }`}
      >
        <div
          className={`mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 transition-all duration-300 sm:px-6 ${
            scrolled ? 'py-2.5' : 'py-4'
          }`}
        >
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 text-xs font-semibold tracking-[0.18em] text-[#F3EEE3] transition hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>FRAMEREAD</span>
          </button>

          <nav className="flex items-center gap-4 text-xs sm:gap-6">
            <button
              type="button"
              onClick={() => setTab('about')}
              className={`transition ${tab === 'about' ? 'font-semibold text-[#F3EEE3]' : 'text-white/45 hover:text-white/80'}`}
            >
              About
            </button>
            <button
              type="button"
              onClick={() => setTab('world')}
              className={`transition ${tab === 'world' ? 'font-semibold text-[#F3EEE3]' : 'text-white/45 hover:text-white/80'}`}
            >
              Cast &amp; World
            </button>
            <button
              type="button"
              onClick={onStartReading}
              className="rounded-full border border-white/20 bg-white/[0.06] px-3.5 py-1.5 text-xs font-semibold text-[#F3EEE3] transition hover:border-white/45 hover:bg-white/[0.12]"
            >
              Read
            </button>
          </nav>
        </div>
        <div
          aria-hidden="true"
          className="h-[1.5px] origin-left bg-[#E8CA68]/80 transition-opacity duration-200"
          style={{
            transform: `scaleX(${progress})`,
            opacity: scrolled ? 1 : 0,
          }}
        />
      </header>

      <main className="relative z-10 mx-auto max-w-3xl px-5 pb-20 pt-4 sm:px-6">
        {tab === 'about' ? (
          <div className="space-y-8">
            {/* Staggered Swiss-Editorial Typography Title Block */}
            <section className="relative pt-2">
              <div className="flex items-start justify-between gap-4">
                <span className="font-mono text-[10px] text-white/45">
                  ({book.format.toUpperCase()} · {book.percentage}%)
                </span>
                <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/75">
                  {book.author.split(/\s+/).slice(-1)[0] || 'EDITION'}
                </span>
              </div>

              <div className="mt-4 space-y-1">
                {titleLines.map((line, idx) => (
                  <p
                    key={`${line.text}-${idx}`}
                    className={`font-sans text-[34px] leading-[1.06] tracking-tight sm:text-[52px] ${
                      line.bold ? 'font-bold text-white' : 'font-light text-white/92'
                    } ${line.align === 'center' ? 'pl-8 sm:pl-16' : ''}`}
                  >
                    {line.text}
                  </p>
                ))}
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-white/50">
                <span>({book.author})</span>
                {bible && <span>({bible.world.eraAndTimeline})</span>}
              </div>
            </section>

            {/* Floating Book Cover with 3D Tilt Glare + Side Editorial Info */}
            <section className="grid grid-cols-[152px_1fr] items-start gap-5 sm:grid-cols-[210px_1fr] sm:gap-8">
              <button
                type="button"
                onClick={onStartReading}
                onMouseMove={(e) => handleTiltMove(e, 6)}
                onMouseLeave={handleTiltLeave}
                className="fr-tilt-card group relative aspect-[2/3] w-full overflow-hidden rounded-2xl border border-white/15 bg-[#15151A] shadow-[0_24px_60px_-14px_rgba(0,0,0,0.8)]"
              >
                {book.coverDataUrl ? (
                  <img
                    src={book.coverDataUrl}
                    alt={book.title}
                    decoding="sync"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col justify-between bg-gradient-to-b from-[#23232C] to-[#0D0D11] p-4 text-left">
                    <span className="font-mono text-[9px] uppercase tracking-widest text-[#E8CA68]">
                      {book.format}
                    </span>
                    <div>
                      <p className="line-clamp-3 font-serif text-base font-medium text-white">
                        {book.title}
                      </p>
                      <p className="mt-1 text-[11px] text-white/55">{book.author}</p>
                    </div>
                  </div>
                )}
              </button>

              <div className="flex flex-col justify-between space-y-5 pt-1">
                <div className="space-y-3">
                  <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/50">
                    {bible ? bible.world.genre : 'STORY BIBLE INDEXING'}
                  </p>

                  {bible ? (
                    <p className="text-xs leading-relaxed text-white/75 sm:text-sm">
                      {bible.world.toneAndLighting}. Wardrobe rules locked to {bible.world.eraAndTimeline}.
                    </p>
                  ) : (
                    <p className="text-xs leading-relaxed text-white/60">
                      Reading opening chapters to map characters, period clothes, and locations automatically.
                    </p>
                  )}

                  {/* Quick Story Bible metrics */}
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setTab('world')}
                      className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 font-mono text-[10px] text-[#E8CA68] transition hover:border-[#E8CA68]"
                    >
                      {indexing ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Sparkles className="h-3 w-3" />
                      )}
                      <span>
                        {charCount} Cast · {locCount} Places
                      </span>
                    </button>
                  </div>
                </div>

                {/* Primary CTA (2+1 single accent + magnetic pull) */}
                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={onStartReading}
                    onMouseMove={primaryCtaMagnetic.onMouseMove}
                    onMouseLeave={primaryCtaMagnetic.onMouseLeave}
                    style={primaryCtaMagnetic.style}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#E8CA68] px-5 py-3 text-xs font-semibold uppercase tracking-widest text-[#08080A] shadow-[0_10px_28px_-8px_rgba(232,202,104,0.45)] transition hover:bg-[#F2D982] sm:w-auto sm:px-7"
                  >
                    <BookOpen className="h-4 w-4" />
                    <span>{book.percentage > 0 ? 'Resume Reading' : 'Open Edition'}</span>
                  </button>

                  <p className="font-mono text-[10px] text-white/45">
                    Tap any dotted character or place name inside the book for instant X-Ray art &amp; clothes.
                  </p>
                </div>
              </div>
            </section>

            {/* Bottom editorial footer accent matching the Dribbble screen */}
            {entities.length > 0 && (
              <section className="border-t border-white/10 pt-6">
                <div className="mb-3 flex items-center justify-between">
                  <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/50">
                    Discovered Cast &amp; Places
                  </span>
                  <button
                    type="button"
                    onClick={() => setTab('world')}
                    className="font-mono text-[10px] uppercase tracking-wider text-[#E8CA68] hover:underline"
                  >
                    View all →
                  </button>
                </div>
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {entities.slice(0, 8).map((ent) => (
                    <button
                      key={ent.id}
                      type="button"
                      onClick={() => setSelectedEntity(ent)}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.05] px-3.5 py-1.5 text-xs text-white/90 transition hover:border-[#E8CA68] hover:text-[#E8CA68]"
                    >
                      {ent.type === 'character' ? (
                        <User className="h-3 w-3 text-[#E8CA68]" />
                      ) : (
                        <MapPin className="h-3 w-3 text-[#E8CA68]" />
                      )}
                      <span>{ent.canonicalName}</span>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
        ) : (
          /* CAST & WORLD BIBLE TAB */
          <div className="space-y-6">
            {/* World Bible Lock Card */}
            {bible && (
              <section className="rounded-3xl border border-white/12 bg-white/[0.04] p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#E8CA68]">
                      Locked World Bible
                    </span>
                    <h2 className="mt-1 font-serif text-2xl font-medium text-white">
                      {bible.world.genre}
                    </h2>
                  </div>
                  <button
                    type="button"
                    disabled={indexing}
                    onClick={() => void loadAndIndex(true)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 font-mono text-[10px] text-white/80 transition hover:border-[#E8CA68] hover:text-[#E8CA68] disabled:opacity-40"
                  >
                    <RefreshCw className={`h-3 w-3 ${indexing ? 'animate-spin text-[#E8CA68]' : ''}`} />
                    <span>
                      {indexing
                        ? 'Indexing...'
                        : `Scan Ahead (${bible.indexedChapters.length}/${bible.totalChapters} ch)`}
                    </span>
                  </button>
                </div>

                <div className="mt-4 grid gap-3 text-xs sm:grid-cols-2">
                  <div className="rounded-2xl border border-white/10 bg-black/40 p-3.5">
                    <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-[#E8CA68]">
                      <Clock className="h-3 w-3" />
                      <span>Era &amp; Timeline</span>
                    </div>
                    <p className="mt-1.5 leading-relaxed text-white/85">{bible.world.eraAndTimeline}</p>
                  </div>

                  <div className="rounded-2xl border border-white/10 bg-black/40 p-3.5">
                    <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-[#E8CA68]">
                      <Shirt className="h-3 w-3" />
                      <span>Wardrobe Rules</span>
                    </div>
                    <p className="mt-1.5 leading-relaxed text-white/85">{bible.world.wardrobeRules}</p>
                  </div>
                </div>
              </section>
            )}

            {/* Filter tabs */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex gap-1.5">
                {(['all', 'character', 'location'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setEntityFilter(f)}
                    className={`rounded-full px-3.5 py-1.5 font-mono text-[10px] uppercase tracking-wider transition ${
                      entityFilter === f
                        ? 'bg-white font-semibold text-black'
                        : 'border border-white/15 text-white/60 hover:text-white'
                    }`}
                  >
                    {f === 'all' ? `All (${entities.length})` : f === 'character' ? `Cast (${charCount})` : `Places (${locCount})`}
                  </button>
                ))}
              </div>
            </div>

            {filteredEntities.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/15 p-8 text-center">
                <p className="font-serif text-lg text-white">Indexing story world...</p>
                <p className="mt-1 text-xs text-white/55">
                  Characters, clothes, and locations appear automatically as chapters are scanned.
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

      {/* Floating Back-to-Top button */}
      <AnimatePresence>
        {showBackToTop && (
          <motion.button
            type="button"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            aria-label="Back to top"
            className="fixed bottom-5 right-5 z-30 inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-[#0B0B0E]/90 text-[#F3EEE3] shadow-popover backdrop-blur-md transition hover:border-[#E8CA68] hover:text-[#E8CA68]"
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
