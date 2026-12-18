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

  useEffect(() => {
    if (!entity.imageBlob) {
      setImgUrl(null);
      return;
    }
    const url = URL.createObjectURL(entity.imageBlob);
    setImgUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [entity.imageBlob]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (lightboxOpen) setLightboxOpen(false);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxOpen, onClose]);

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
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="entity-xray-title"
      className="fixed inset-0 z-50 flex items-end justify-end lg:items-stretch"
    >
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 bg-black/45 backdrop-blur-[2px]"
      />

      <motion.aside
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={{ duration: 0.22, ease: 'easeOut' }}
        drag="y"
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 0.4 }}
        onDragEnd={(_, info) => {
          if (info.offset.y > 110 || info.velocity.y > 500) onClose();
        }}
        className="relative z-10 flex max-h-[90vh] w-full flex-col rounded-t-[28px] border-t border-paper-hairline bg-paper-bg text-paper-ink shadow-popover lg:h-full lg:max-h-none lg:w-[440px] lg:rounded-none lg:border-l lg:border-t-0"
      >
        <div className="flex justify-center pt-2.5 pb-1 lg:hidden">
          <div className="h-1 w-10 rounded-full bg-paper-hairline" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between border-b border-paper-hairline px-5 py-3.5">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-paper-accentSoft px-2.5 py-0.5 font-mono text-[11px] uppercase tracking-wider text-paper-accent">
              {entity.type === 'character' ? (
                <User className="h-3 w-3" />
              ) : (
                <MapPin className="h-3 w-3" />
              )}
              <span>{entity.type}</span>
            </span>
            <span className="font-mono text-[11px] tabular-nums text-paper-muted">
              Spoiler-safe · Ch. {safe.asOfChapter + 1}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close entity card"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full text-paper-muted transition hover:bg-paper-surface hover:text-paper-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 pb-safe">
          {deepAnalyzing && (
            <div className="flex items-center gap-2.5 rounded-2xl border border-paper-accent/30 bg-paper-accentSoft/60 px-3.5 py-2.5 text-xs text-paper-ink">
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-paper-accent" />
              <span>{deepStatusText || `Reading mentions across Chapters 1-${currentChapter + 1}...`}</span>
            </div>
          )}

          {/* Portrait / Location Artwork (renders only on user request) */}
          <div className="relative overflow-hidden rounded-2xl border border-paper-hairline bg-paper-surface">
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
                  className="absolute right-2.5 top-2.5 inline-flex h-9 w-9 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-sm transition hover:bg-black/80"
                >
                  <Expand className="h-4 w-4" />
                </button>
              </>
            ) : (
              <div className="flex aspect-[16/10] w-full flex-col items-center justify-center gap-2.5 px-6 text-center">
                {isGenerating ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin text-paper-accent" />
                    <p className="font-mono text-xs text-paper-muted">
                      Rendering {entity.type === 'character' ? 'character portrait' : 'location'}...
                    </p>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-5 w-5 text-paper-accent" />
                    <p className="text-xs text-paper-muted">
                      {entity.imageStatus === 'error'
                        ? 'Image service is busy. Tap below to retry.'
                        : 'Generate an illustration for this entry on demand.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => void onGenerateVisual(entity)}
                      className="min-h-[38px] rounded-full bg-paper-accent px-4 py-1.5 text-xs font-semibold text-paper-accentInk transition hover:opacity-90"
                    >
                      Render Visual
                    </button>
                  </>
                )}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 border-t border-paper-hairline bg-paper-bg/85 px-3.5 py-2.5">
              <div className="min-w-0">
                <h2 id="entity-xray-title" className="truncate font-serif text-xl font-medium text-paper-ink">
                  {entity.canonicalName}
                </h2>
                <p className="truncate text-xs text-paper-muted">{entity.role}</p>
              </div>
              {imgUrl && (
                <button
                  type="button"
                  disabled={isGenerating}
                  onClick={() => setShowTweak((v) => !v)}
                  className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full border border-paper-hairline px-3 py-1 text-xs text-paper-ink transition hover:border-paper-accent hover:text-paper-accent disabled:opacity-40"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isGenerating ? 'animate-spin' : ''}`} />
                  <span>Redraw</span>
                </button>
              )}
            </div>
          </div>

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
                className="flex-1 rounded-xl border border-paper-hairline bg-paper-surface px-3 py-2 text-xs text-paper-ink placeholder:text-paper-muted outline-none focus:border-paper-accent"
              />
              <button
                type="submit"
                disabled={isGenerating}
                className="rounded-xl bg-paper-accent px-4 py-2 text-xs font-semibold text-paper-accentInk"
              >
                Go
              </button>
            </form>
          )}

          {/* Context & Meaning (Spoiler-safe) */}
          <section className="rounded-2xl border border-paper-hairline bg-paper-surface/55 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-mono text-[11px] uppercase tracking-wider text-paper-accent">
                In Story (Up to Ch. {safe.asOfChapter + 1})
              </p>
              {onDeepSync && (
                <button
                  type="button"
                  disabled={deepAnalyzing}
                  onClick={() => void onDeepSync(entity)}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-full border border-paper-accent/35 bg-paper-accentSoft/60 px-3 py-0.5 font-mono text-[11px] text-paper-accent transition hover:bg-paper-accentSoft disabled:opacity-45"
                >
                  <ScanSearch className="h-3 w-3" />
                  <span>{deepAnalyzing ? 'Syncing...' : `Refresh (Ch. 1-${Math.max(currentChapter + 1, 1)})`}</span>
                </button>
              )}
            </div>
            <p className="mt-2 text-sm leading-relaxed text-paper-ink">{safe.summary}</p>
            {entity.aliases.length > 0 && (
              <p className="mt-2 font-mono text-[11px] text-paper-muted">
                Also called: {entity.aliases.join(' · ')}
              </p>
            )}
          </section>

          {entity.type === 'character' ? (
            <div className="space-y-3">
              <section className="rounded-2xl border border-paper-hairline bg-paper-surface/55 p-4">
                <div className="flex items-center gap-2">
                  <Shirt className="h-3.5 w-3.5 text-paper-accent" />
                  <p className="font-mono text-[11px] uppercase tracking-wider text-paper-accent">
                    Attire (Ch. {safe.asOfChapter + 1})
                  </p>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-paper-ink">
                  {safe.currentOutfit || world?.wardrobeRules || 'Period attire matching the book.'}
                </p>
                {safe.currentAccessories && (
                  <p className="mt-1.5 font-mono text-[11px] text-paper-muted">
                    Carrying: {safe.currentAccessories}
                  </p>
                )}

                {safe.wardrobeHistory.length > 1 && (
                  <div className="mt-3 border-t border-paper-hairline pt-2.5">
                    <p className="mb-1.5 font-mono text-[11px] uppercase tracking-wider text-paper-muted">
                      Earlier Chapters
                    </p>
                    <ul className="space-y-1 text-xs text-paper-muted">
                      {safe.wardrobeHistory.map((w) => (
                        <li key={w.chapter}>
                          <span className="font-mono text-paper-accent">Ch. {w.chapter + 1}:</span> {w.outfit}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </section>

              {entity.physicalTraits && (
                <section className="rounded-2xl border border-paper-hairline bg-paper-surface/40 p-3.5">
                  <p className="font-mono text-[11px] uppercase tracking-wider text-paper-muted">
                    Appearance
                  </p>
                  <p className="mt-1.5 text-xs leading-relaxed text-paper-ink">
                    {entity.physicalTraits}
                  </p>
                </section>
              )}
            </div>
          ) : (
            <section className="space-y-2.5 rounded-2xl border border-paper-hairline bg-paper-surface/55 p-4">
              {entity.architecture && (
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-wider text-paper-accent">
                    Architecture &amp; Details
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-paper-ink">{entity.architecture}</p>
                </div>
              )}
              {entity.atmosphere && (
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-wider text-paper-muted">
                    Lighting &amp; Atmosphere
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-paper-ink">{entity.atmosphere}</p>
                </div>
              )}
            </section>
          )}

          {world && (
            <section className="flex items-start gap-2.5 rounded-2xl border border-paper-hairline bg-paper-surface/40 p-3.5">
              <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-paper-accent" />
              <div className="min-w-0 text-xs">
                <p className="font-medium text-paper-ink">{world.eraAndTimeline}</p>
                <p className="mt-0.5 font-mono text-[11px] text-paper-muted">{world.genre}</p>
              </div>
            </section>
          )}

          {safe.relationships.length > 0 && (
            <section className="space-y-2">
              <div className="flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5 text-paper-muted" />
                <p className="font-mono text-[11px] uppercase tracking-wider text-paper-muted">
                  Connections
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {safe.relationships.map((rel) => (
                  <button
                    key={`${rel.name}-${rel.relation}`}
                    type="button"
                    onClick={() => handleFindRelated(rel.name)}
                    className="min-h-[34px] rounded-full border border-paper-hairline bg-paper-surface/60 px-3 py-1 text-left text-xs text-paper-ink transition hover:border-paper-accent hover:text-paper-accent"
                  >
                    <span className="font-medium">{rel.name}</span>
                    <span className="text-paper-muted"> · {rel.relation}</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {onOpenDictionary && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => onOpenDictionary(entity.canonicalName)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-paper-hairline bg-paper-surface/60 px-3.5 py-1.5 font-mono text-xs text-paper-muted transition hover:border-paper-accent hover:text-paper-ink"
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>Look up dictionary meaning instead</span>
              </button>
            </div>
          )}
        </div>
      </motion.aside>

      {lightboxOpen && imgUrl && (
        <div
          onClick={() => setLightboxOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/95 p-4 backdrop-blur-sm"
        >
          <button
            type="button"
            onClick={() => setLightboxOpen(false)}
            aria-label="Close fullscreen image"
            className="absolute right-4 top-4 inline-flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white"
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
