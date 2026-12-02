import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  BookOpen,
  Clock,
  Expand,
  Loader2,
  MapPin,
  RefreshCw,
  ScanSearch,
  Shirt,
  Sparkles,
  User,
  Users,
  X,
} from 'lucide-react';
import { getSpoilerSafeEntityView } from '../services/storyBibleService';
import type { BookWorldBible, StoryEntityRecord } from '../types';

interface EntityXRaySheetProps {
  entity: StoryEntityRecord;
  allEntities: StoryEntityRecord[];
  world: BookWorldBible | null;
  currentChapter: number;
  deepAnalyzing?: boolean;
  deepStatusText?: string | null;
  onSelectEntity: (entity: StoryEntityRecord) => void;
  onGenerateVisual: (entity: StoryEntityRecord, customNote?: string) => Promise<void>;
  onDeepSync?: (entity: StoryEntityRecord) => Promise<void>;
  onOpenDictionary?: (word: string) => void;
  onClose: () => void;
}

export function EntityXRaySheet({
  entity,
  allEntities,
  world,
  currentChapter,
  deepAnalyzing = false,
  deepStatusText = null,
  onSelectEntity,
  onGenerateVisual,
  onDeepSync,
  onOpenDictionary,
  onClose,
}: EntityXRaySheetProps) {
  const safe = useMemo(
    () => getSpoilerSafeEntityView(entity, currentChapter),
    [entity, currentChapter],
  );

  const [imgUrl, setImgUrl] = useState<string | null>(null);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [customNote, setCustomNote] = useState('');
  const [showTweak, setShowTweak] = useState(false);

  // Manage Blob object URL cleanly
  useEffect(() => {
    if (!entity.imageBlob) {
      setImgUrl(null);
      return;
    }
    const url = URL.createObjectURL(entity.imageBlob);
    setImgUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [entity.imageBlob]);

  // Auto-generate visual on demand when user taps an entity that hasn't rendered yet
  useEffect(() => {
    if (!deepAnalyzing && !entity.imageBlob && entity.imageStatus === 'idle' && navigator.onLine) {
      void onGenerateVisual(entity);
    }
  }, [deepAnalyzing, entity, onGenerateVisual]);

  const isGenerating = entity.imageStatus === 'generating' || entity.imageStatus === 'queued';

  const handleFindRelated = (name: string) => {
    const lower = name.toLowerCase();
    const match = allEntities.find(
      (e) =>
        e.id !== entity.id &&
        (e.canonicalName.toLowerCase() === lower ||
          e.aliases.some((a) => a.toLowerCase() === lower) ||
          e.canonicalName.toLowerCase().includes(lower)),
    );
    if (match) onSelectEntity(match);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-end lg:items-stretch">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 bg-black/50 backdrop-blur-[3px]"
      />

      <motion.aside
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={{ type: 'spring', stiffness: 320, damping: 32, mass: 0.9 }}
        drag="y"
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 0.45 }}
        onDragEnd={(_, info) => {
          if (info.offset.y > 110 || info.velocity.y > 500) onClose();
        }}
        className="relative z-10 flex max-h-[90vh] w-full flex-col rounded-t-[28px] border-t border-white/10 bg-[#0B0B0E] text-[#F2EFE8] shadow-popover lg:h-full lg:max-h-none lg:w-[440px] lg:rounded-none lg:border-l lg:border-t-0"
      >
        {/* Mobile drag pill */}
        <div className="flex justify-center pt-2.5 pb-1 lg:hidden">
          <div className="h-1 w-10 rounded-full bg-white/20" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-[#D8B446]/15 px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-widest text-[#E8CA68]">
              {entity.type === 'character' ? (
                <User className="h-3 w-3" />
              ) : (
                <MapPin className="h-3 w-3" />
              )}
              <span>{entity.type}</span>
            </span>
            <span className="font-mono text-[10px] text-white/45">
              Spoiler-safe · Ch. {safe.asOfChapter + 1}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close entity card"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-white/60 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 pb-safe">
          {deepAnalyzing && (
            <div className="flex items-center gap-2.5 rounded-2xl border border-[#E8CA68]/30 bg-[#E8CA68]/10 px-3.5 py-2.5 text-xs text-[#F2EFE8]">
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#E8CA68]" />
              <span>{deepStatusText || `Reading mentions across Chapters 1-${currentChapter + 1}...`}</span>
            </div>
          )}

          {/* Portrait / Location Artwork */}
          <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#141419]">
            {imgUrl ? (
              <>
                <img
                  src={imgUrl}
                  alt={entity.canonicalName}
                  onClick={() => setLightboxOpen(true)}
                  className="aspect-[16/10] w-full cursor-zoom-in object-cover"
                />
                <button
                  type="button"
                  onClick={() => setLightboxOpen(true)}
                  aria-label="Expand image fullscreen"
                  className="absolute right-2.5 top-2.5 inline-flex h-8 w-8 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm transition hover:bg-black/80"
                >
                  <Expand className="h-3.5 w-3.5" />
                </button>
              </>
            ) : (
              <div className="flex aspect-[16/10] w-full flex-col items-center justify-center gap-2.5 bg-[radial-gradient(circle_at_30%_30%,rgba(216,180,70,0.18),transparent_65%)] px-6 text-center">
                {isGenerating ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin text-[#E8CA68]" />
                    <p className="font-mono text-[11px] text-white/75">
                      Rendering era-accurate {entity.type === 'character' ? 'portrait & clothes' : 'location'}...
                    </p>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-5 w-5 text-[#E8CA68]/70" />
                    <p className="text-xs text-white/65">
                      {entity.imageStatus === 'error'
                        ? 'Visual renderer busy. Tap below to retry.'
                        : 'No portrait generated yet.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => void onGenerateVisual(entity)}
                      className="rounded-full bg-[#E8CA68] px-4 py-1.5 text-xs font-semibold text-black transition hover:opacity-90"
                    >
                      Render Visual
                    </button>
                  </>
                )}
              </div>
            )}

            {/* Name overlay strip */}
            <div className="flex items-center justify-between gap-2 border-t border-white/10 bg-black/50 px-3.5 py-2.5">
              <div className="min-w-0">
                <h2 className="truncate font-serif text-xl font-medium text-white">
                  {entity.canonicalName}
                </h2>
                <p className="truncate text-xs text-white/60">{entity.role}</p>
              </div>
              <button
                type="button"
                disabled={isGenerating}
                onClick={() => setShowTweak((v) => !v)}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/15 px-3 py-1 text-[11px] text-white/80 transition hover:border-[#E8CA68] hover:text-[#E8CA68] disabled:opacity-40"
              >
                <RefreshCw className={`h-3 w-3 ${isGenerating ? 'animate-spin' : ''}`} />
                <span>Redraw</span>
              </button>
            </div>
          </div>

          {/* Optional redraw/outfit refinement bar */}
          {showTweak && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setShowTweak(false);
                void onGenerateVisual(entity, customNote);
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={customNote}
                onChange={(e) => setCustomNote(e.target.value)}
                placeholder="Optional tweak (e.g. heavier rain, lantern light)..."
                className="flex-1 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs text-white placeholder:text-white/40 outline-none focus:border-[#E8CA68]"
              />
              <button
                type="submit"
                disabled={isGenerating}
                className="rounded-xl bg-[#E8CA68] px-3.5 py-2 text-xs font-semibold text-black"
              >
                Go
              </button>
            </form>
          )}

          {/* Context & Meaning (Spoiler-safe) */}
          <section className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#E8CA68]">
                Context in Story (Up to Ch. {safe.asOfChapter + 1})
              </p>
              {onDeepSync && (
                <button
                  type="button"
                  disabled={deepAnalyzing}
                  onClick={() => void onDeepSync(entity)}
                  className="inline-flex items-center gap-1 rounded-full border border-[#E8CA68]/30 bg-[#E8CA68]/10 px-2.5 py-0.5 font-mono text-[10px] text-[#E8CA68] transition hover:bg-[#E8CA68]/20 disabled:opacity-45"
                >
                  <ScanSearch className="h-3 w-3" />
                  <span>{deepAnalyzing ? 'Syncing...' : `Deep Sync (Ch. 1-${Math.max(currentChapter + 1, 1)})`}</span>
                </button>
              )}
            </div>
            <p className="mt-2 text-sm leading-relaxed text-white/90">{safe.summary}</p>
            {entity.aliases.length > 0 && (
              <p className="mt-2 font-mono text-[10px] text-white/45">
                Also called: {entity.aliases.join(' · ')}
              </p>
            )}
          </section>

          {/* Character Clothes & Physical Traits OR Location Architecture & Atmosphere */}
          {entity.type === 'character' ? (
            <div className="space-y-3">
              <section className="rounded-2xl border border-[#E8CA68]/25 bg-[#E8CA68]/[0.06] p-4">
                <div className="flex items-center gap-2">
                  <Shirt className="h-3.5 w-3.5 text-[#E8CA68]" />
                  <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#E8CA68]">
                    Clothes &amp; Attire (Ch. {safe.asOfChapter + 1})
                  </p>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-white/90">
                  {safe.currentOutfit || world?.wardrobeRules || 'Period-accurate attire matching the book timeline.'}
                </p>
                {safe.currentAccessories && (
                  <p className="mt-1.5 font-mono text-[11px] text-white/60">
                    Carrying / wearing: {safe.currentAccessories}
                  </p>
                )}

                {safe.wardrobeHistory.length > 1 && (
                  <div className="mt-3 border-t border-white/10 pt-2.5">
                    <p className="mb-1.5 font-mono text-[9px] uppercase tracking-wider text-white/45">
                      Wardrobe Timeline
                    </p>
                    <ul className="space-y-1 text-[11px] text-white/70">
                      {safe.wardrobeHistory.map((w) => (
                        <li key={w.chapter}>
                          <span className="font-mono text-[#E8CA68]">Ch. {w.chapter + 1}:</span> {w.outfit}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </section>

              {entity.physicalTraits && (
                <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
                  <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-white/50">
                    Appearance
                  </p>
                  <p className="mt-1.5 text-xs leading-relaxed text-white/80">
                    {entity.physicalTraits}
                  </p>
                </section>
              )}
            </div>
          ) : (
            <section className="rounded-2xl border border-white/10 bg-white/[0.04] p-4 space-y-2.5">
              {entity.architecture && (
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#E8CA68]">
                    Architecture &amp; Details
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-white/85">{entity.architecture}</p>
                </div>
              )}
              {entity.atmosphere && (
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-white/50">
                    Lighting &amp; Atmosphere
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-white/80">{entity.atmosphere}</p>
                </div>
              )}
            </section>
          )}

          {/* World Era & Timeline Lock */}
          {world && (
            <section className="flex items-start gap-2.5 rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
              <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#E8CA68]" />
              <div className="min-w-0 text-xs">
                <p className="font-medium text-white/90">{world.eraAndTimeline}</p>
                <p className="mt-0.5 font-mono text-[10px] text-white/50">{world.genre}</p>
              </div>
            </section>
          )}

          {/* Relationships / Connections */}
          {safe.relationships.length > 0 && (
            <section className="space-y-2">
              <div className="flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5 text-white/50" />
                <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-white/50">
                  Connections
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {safe.relationships.map((rel) => (
                  <button
                    key={`${rel.name}-${rel.relation}`}
                    type="button"
                    onClick={() => handleFindRelated(rel.name)}
                    className="rounded-full border border-white/15 bg-white/[0.05] px-3 py-1 text-left text-[11px] text-white/85 transition hover:border-[#E8CA68] hover:text-[#E8CA68]"
                  >
                    <span className="font-medium">{rel.name}</span>
                    <span className="text-white/45"> · {rel.relation}</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Switch to standard Dictionary meaning if this is a word-like name (e.g. "Freckles") */}
          {onOpenDictionary && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => onOpenDictionary(entity.canonicalName)}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 font-mono text-[10px] text-white/60 transition hover:border-white/25 hover:text-white"
              >
                <BookOpen className="h-3 w-3" />
                <span>Look up dictionary meaning instead</span>
              </button>
            </div>
          )}
        </div>
      </motion.aside>

      {/* Fullscreen lightbox */}
      {lightboxOpen && imgUrl && (
        <div
          onClick={() => setLightboxOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/95 p-4 backdrop-blur-sm"
        >
          <button
            type="button"
            onClick={() => setLightboxOpen(false)}
            aria-label="Close fullscreen image"
            className="absolute right-4 top-4 inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={imgUrl}
            alt={entity.canonicalName}
            className="max-h-[90vh] max-w-full rounded-xl object-contain"
          />
        </div>
      )}
    </div>
  );
}
