import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Camera,
  Check,
  ChevronDown,
  Expand,
  Image as ImageIcon,
  Loader2,
  Pin,
  RefreshCw,
  Search,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import {
  VISUAL_FRAMINGS,
  VISUAL_STYLES,
  analyzeSceneExcerpt,
  compressImageForOfflinePin,
  enhanceScenePromptWithDirector,
  generateSceneVisual,
  getBookVisualMemory,
  inferBookWorldCue,
  searchWikimediaReferences,
  type GeneratedVisualResult,
  type GenerationProgress,
} from '../services/visualizerService';
import type {
  PinnedSceneRecord,
  PromptProvider,
  SceneCategory,
  VisualFraming,
  VisualStyle,
  WikimediaReference,
} from '../types';

interface VisualizeSceneSheetProps {
  bookId: string;
  bookTitle: string;
  bookAuthor: string;
  excerpt: string;
  pinnedScenes: PinnedSceneRecord[];
  pollinationsApiKey: string;
  promptProvider: PromptProvider;
  promptApiKey: string;
  onPinScene: (scene: PinnedSceneRecord) => Promise<void>;
  onClose: () => void;
}

const CATEGORIES: SceneCategory[] = ['Scene', 'Location', 'Character'];

export function VisualizeSceneSheet({
  bookId,
  bookTitle,
  bookAuthor,
  excerpt,
  pinnedScenes,
  pollinationsApiKey,
  promptProvider,
  promptApiKey,
  onPinScene,
  onClose,
}: VisualizeSceneSheetProps) {
  const analysis = useMemo(() => analyzeSceneExcerpt(excerpt), [excerpt]);
  const worldCue = useMemo(
    () => inferBookWorldCue(bookTitle, bookAuthor, excerpt),
    [bookTitle, bookAuthor, excerpt],
  );
  const memoryItems = useMemo(
    () => getBookVisualMemory(excerpt, pinnedScenes),
    [excerpt, pinnedScenes],
  );

  const [activeMemoryIds, setActiveMemoryIds] = useState<string[]>(() =>
    memoryItems.filter((m) => m.matchedInExcerpt).map((m) => m.id),
  );
  const [mode, setMode] = useState<'ai' | 'reference'>('ai');
  const [style, setStyle] = useState<VisualStyle>('cinematic');
  const [framing, setFraming] = useState<VisualFraming>('wide');
  const [prompt, setPrompt] = useState(analysis.basePrompt);
  const [showCustomize, setShowCustomize] = useState(false);
  const [enhancing, setEnhancing] = useState(false);
  const [directorBadge, setDirectorBadge] = useState<string | null>(null);
  const [category, setCategory] = useState<SceneCategory>('Scene');
  const [pinLabel, setPinLabel] = useState(analysis.subjects[0] ?? '');
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const [generating, setGenerating] = useState(false);
  const [progress, setProgress] = useState<GenerationProgress | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [result, setResult] = useState<GeneratedVisualResult | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [refQuery, setRefQuery] = useState(analysis.referenceQuery);
  const [refs, setRefs] = useState<WikimediaReference[]>([]);
  const [refsLoading, setRefsLoading] = useState(false);
  const [refsError, setRefsError] = useState<string | null>(null);
  const [selectedRef, setSelectedRef] = useState<WikimediaReference | null>(null);

  const [pinning, setPinning] = useState(false);
  const [pinnedSuccess, setPinnedSuccess] = useState(false);

  useEffect(() => {
    setPrompt(analysis.basePrompt);
    setRefQuery(analysis.referenceQuery);
    setPinLabel(analysis.subjects[0] ?? '');
    setDirectorBadge(null);
    setPinnedSuccess(false);
    setActiveMemoryIds(memoryItems.filter((m) => m.matchedInExcerpt).map((m) => m.id));
  }, [analysis, memoryItems]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (lightboxUrl) setLightboxUrl(null);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxUrl, onClose]);

  const activeMemoryNotes = useMemo(
    () =>
      memoryItems
        .filter((m) => activeMemoryIds.includes(m.id))
        .map((m) => `${m.label} (${m.category}): ${m.summary}`),
    [memoryItems, activeMemoryIds],
  );

  const toggleMemoryItem = (id: string) => {
    setActiveMemoryIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleDirectorEnhance = async () => {
    if (enhancing) return;
    setEnhancing(true);
    setAiError(null);
    try {
      const enhanced = await enhanceScenePromptWithDirector({
        excerpt: analysis.excerpt,
        bookTitle,
        bookAuthor,
        style,
        framing,
        memoryNotes: activeMemoryNotes,
        promptProvider,
        promptApiKey,
      });
      setPrompt(enhanced.prompt);
      setDirectorBadge(enhanced.providerLabel);
    } catch {
      // Fallback handled inside service
    } finally {
      setEnhancing(false);
    }
  };

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (result?.objectUrl) {
        URL.revokeObjectURL(result.objectUrl);
      }
    };
  }, [result]);

  const handleGenerate = async (customStyle?: VisualStyle) => {
    const activeStyle = customStyle ?? style;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    if (result?.objectUrl) {
      URL.revokeObjectURL(result.objectUrl);
      setResult(null);
    }

    setGenerating(true);
    setAiError(null);
    setPinnedSuccess(false);
    setProgress({
      phase: 'pollinations',
      message: 'Generating illustration...',
      progressPct: 16,
    });

    try {
      const generated = await generateSceneVisual({
        prompt,
        style: activeStyle,
        framing,
        memoryNotes: activeMemoryNotes,
        worldCue,
        pollinationsApiKey,
        onProgress: (p) => setProgress(p),
        signal: controller.signal,
      });
      setResult(generated);
    } catch (err) {
      if ((err as DOMException)?.name === 'AbortError') return;
      setAiError(err instanceof Error ? err.message : 'Unable to generate image right now.');
    } finally {
      setGenerating(false);
    }
  };

  const handleSearchReferences = async (queryOverride?: string) => {
    const q = (queryOverride ?? refQuery).trim();
    if (!q) return;
    setRefsLoading(true);
    setRefsError(null);
    try {
      const items = await searchWikimediaReferences(q);
      setRefs(items);
      setSelectedRef(items[0] ?? null);
      if (items.length === 0) {
        setRefsError(`No reference photos found for "${q}". Try broader place or object terms.`);
      }
    } catch (err) {
      setRefsError(err instanceof Error ? err.message : 'Reference photo lookup failed.');
    } finally {
      setRefsLoading(false);
    }
  };

  useEffect(() => {
    if (mode === 'reference' && refs.length === 0 && !refsLoading && !refsError) {
      void handleSearchReferences();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const handlePinToBoard = async () => {
    if (pinning) return;
    setPinning(true);
    try {
      let imageBlob: Blob | null = null;
      let source: PinnedSceneRecord['source'] = 'card';
      let attribution: string | undefined;

      if (mode === 'ai' && result) {
        imageBlob = await compressImageForOfflinePin(result.blob, 800, 0.82);
        source = result.source;
        attribution = result.attribution;
      } else if (mode === 'reference' && selectedRef) {
        imageBlob = await compressImageForOfflinePin(selectedRef.thumbUrl, 800, 0.82);
        source = 'wikimedia';
        attribution = `${selectedRef.attribution} · ${selectedRef.license}`;
      }

      const trimmedLabel = pinLabel.trim() || analysis.subjects[0] || category;
      const record: PinnedSceneRecord = {
        id: `scene-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        bookId,
        label: trimmedLabel,
        visualSummary: prompt.trim().slice(0, 140),
        quote: analysis.excerpt,
        prompt: mode === 'reference' && selectedRef ? selectedRef.title : prompt,
        category,
        style: mode === 'reference' ? 'reference' : style,
        source,
        imageBlob,
        attribution,
        palette: analysis.palette,
        createdAt: Date.now(),
      };

      await onPinScene(record);
      setPinnedSuccess(true);
    } finally {
      setPinning(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="visualize-scene-title"
      className="fixed inset-0 z-50 flex items-end justify-end lg:items-stretch"
    >
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 bg-black/40 backdrop-blur-[2px]"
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
        className="relative z-10 flex max-h-[88vh] w-full flex-col rounded-t-3xl border-t border-paper-hairline bg-paper-bg text-paper-ink shadow-popover lg:h-full lg:max-h-none lg:w-[440px] lg:rounded-none lg:border-l lg:border-t-0"
      >
        <div className="flex justify-center pt-2.5 pb-1 lg:hidden">
          <div className="h-1 w-10 rounded-full bg-paper-hairline" />
        </div>

        <div className="flex items-center justify-between border-b border-paper-hairline px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-paper-accent" />
            <h2 id="visualize-scene-title" className="font-serif text-lg font-medium tracking-tight">
              Visualize Scene
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close scene visualizer"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full text-paper-muted transition hover:bg-paper-surface hover:text-paper-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 pb-safe">
          {/* Quoted passage */}
          <blockquote className="border-l-2 border-paper-accent pl-3.5 font-serif text-[15px] italic leading-relaxed text-paper-ink/90">
            &ldquo;{analysis.excerpt.length > 240 ? `${analysis.excerpt.slice(0, 237)}...` : analysis.excerpt}&rdquo;
          </blockquote>

          {/* Mode switch: Illustration vs Real Photo */}
          <div className="inline-flex rounded-full border border-paper-hairline bg-paper-surface p-0.5">
            <button
              type="button"
              onClick={() => setMode('ai')}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-medium transition ${
                mode === 'ai'
                  ? 'bg-paper-bg text-paper-ink shadow-sm'
                  : 'text-paper-muted hover:text-paper-ink'
              }`}
            >
              <Wand2 className="h-3.5 w-3.5" />
              <span>Illustration</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('reference')}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-medium transition ${
                mode === 'reference'
                  ? 'bg-paper-bg text-paper-ink shadow-sm'
                  : 'text-paper-muted hover:text-paper-ink'
              }`}
            >
              <Camera className="h-3.5 w-3.5" />
              <span>Real Photo</span>
            </button>
          </div>

          {mode === 'ai' ? (
            <div className="space-y-3.5">
              {/* Clean style pills */}
              <div className="flex flex-wrap gap-1.5">
                {VISUAL_STYLES.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setStyle(opt.id)}
                    className={`min-h-[34px] rounded-full border px-3.5 py-1 text-xs transition ${
                      style === opt.id
                        ? 'border-paper-accent bg-paper-accentSoft font-medium text-paper-accent'
                        : 'border-paper-hairline bg-paper-bg text-paper-muted hover:text-paper-ink'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {/* Primary one-tap Generate button */}
              <button
                type="button"
                onClick={() => void handleGenerate()}
                disabled={generating || !prompt.trim()}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-paper-accent px-4 py-2.5 text-sm font-semibold text-paper-accentInk transition hover:opacity-92 disabled:opacity-50"
              >
                {generating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Rendering...</span>
                  </>
                ) : result ? (
                  <>
                    <RefreshCw className="h-4 w-4" />
                    <span>Regenerate Illustration</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    <span>Generate Illustration</span>
                  </>
                )}
              </button>

              {generating && progress && (
                <div className="rounded-xl border border-paper-hairline bg-paper-surface/60 p-3">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-paper-ink">{progress.message}</span>
                    {progress.progressPct !== undefined && (
                      <span className="font-mono text-xs tabular-nums text-paper-muted">{progress.progressPct}%</span>
                    )}
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-paper-hairline">
                    <div
                      style={{ width: `${progress.progressPct ?? 20}%` }}
                      className="h-full rounded-full bg-paper-accent transition-all duration-500"
                    />
                  </div>
                </div>
              )}

              {aiError && !generating && (
                <div className="rounded-xl border border-paper-hairline bg-paper-surface/70 p-3 text-xs leading-relaxed text-paper-muted">
                  <p>{aiError}</p>
                  <button
                    type="button"
                    onClick={() => setMode('reference')}
                    className="mt-2 font-medium text-paper-accent underline underline-offset-4"
                  >
                    Search real reference photos instead
                  </button>
                </div>
              )}

              {result && (
                <div className="overflow-hidden rounded-2xl border border-paper-hairline bg-paper-surface">
                  <div className="relative">
                    <img
                      src={result.objectUrl}
                      alt="Generated literary scene"
                      onClick={() => setLightboxUrl(result.objectUrl)}
                      className="aspect-[3/2] w-full cursor-zoom-in object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setLightboxUrl(result.objectUrl)}
                      aria-label="Expand artwork fullscreen"
                      className="absolute right-2.5 top-2.5 inline-flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm transition hover:bg-black/80"
                    >
                      <Expand className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="px-3 py-2 font-mono text-[11px] text-paper-muted">
                    {result.attribution}
                  </div>
                </div>
              )}

              {/* Progressive disclosure for prompt, framing, mood breakdown, and pin options */}
              <div className="border-t border-paper-hairline pt-3">
                <button
                  type="button"
                  onClick={() => setShowCustomize((v) => !v)}
                  aria-expanded={showCustomize}
                  className="flex min-h-[40px] w-full items-center justify-between rounded-xl px-1 text-xs font-medium text-paper-muted transition hover:text-paper-ink"
                >
                  <span>Customize prompt &amp; scene details</span>
                  <ChevronDown
                    className={`h-4 w-4 transition-transform ${showCustomize ? 'rotate-180' : ''}`}
                  />
                </button>

                {showCustomize && (
                  <div className="mt-3 space-y-3.5">
                    {/* Camera / framing pills */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-[11px] uppercase tracking-wider text-paper-muted">
                        Framing
                      </span>
                      {VISUAL_FRAMINGS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setFraming(opt.id)}
                          className={`min-h-[32px] rounded-full px-3 py-0.5 text-xs transition ${
                            framing === opt.id
                              ? 'bg-paper-ink font-medium text-paper-bg'
                              : 'border border-paper-hairline text-paper-muted hover:text-paper-ink'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    {/* Visual continuity memory */}
                    {memoryItems.length > 0 && (
                      <div className="rounded-xl border border-paper-hairline bg-paper-surface/40 p-3">
                        <div className="mb-1.5 flex items-center justify-between gap-2">
                          <span className="font-mono text-[11px] uppercase tracking-wider text-paper-muted">
                            Keep Consistent
                          </span>
                          <span className="font-mono text-[11px] tabular-nums text-paper-accent">
                            {activeMemoryIds.length} active
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {memoryItems.map((item) => {
                            const active = activeMemoryIds.includes(item.id);
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => toggleMemoryItem(item.id)}
                                className={`inline-flex min-h-[32px] items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs transition ${
                                  active
                                    ? 'border-paper-accent bg-paper-accentSoft font-medium text-paper-accent'
                                    : 'border-paper-hairline bg-paper-bg text-paper-muted hover:text-paper-ink'
                                }`}
                              >
                                <span>{item.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Editable prompt + Director Enhance */}
                    <div>
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <label
                          htmlFor="scene-prompt-input"
                          className="font-mono text-[11px] uppercase tracking-wider text-paper-muted"
                        >
                          Scene Prompt {directorBadge ? `· ${directorBadge}` : ''}
                        </label>
                        <button
                          type="button"
                          onClick={() => void handleDirectorEnhance()}
                          disabled={enhancing}
                          className="inline-flex min-h-[32px] items-center gap-1 rounded-full border border-paper-hairline bg-paper-bg px-3 py-0.5 text-xs font-medium text-paper-ink transition hover:border-paper-accent hover:text-paper-accent disabled:opacity-50"
                        >
                          {enhancing ? (
                            <Loader2 className="h-3 w-3 animate-spin text-paper-accent" />
                          ) : (
                            <Wand2 className="h-3 w-3 text-paper-accent" />
                          )}
                          <span>{enhancing ? 'Refining...' : 'Refine Prompt'}</span>
                        </button>
                      </div>
                      <textarea
                        id="scene-prompt-input"
                        rows={3}
                        value={prompt}
                        onChange={(e) => setPrompt(e.target.value)}
                        className="w-full resize-none rounded-xl border border-paper-hairline bg-paper-surface/50 px-3 py-2 text-xs leading-relaxed text-paper-ink outline-none transition focus:border-paper-accent"
                      />
                    </div>

                    {/* Offline mood & cues summary */}
                    <div className="rounded-xl border border-paper-hairline bg-paper-surface/50 p-3 text-xs">
                      <div className="mb-2 flex items-center justify-between">
                        <span className="font-mono text-[11px] uppercase tracking-wider text-paper-muted">
                          Detected Mood
                        </span>
                        <span className="font-mono text-[11px] text-paper-accent">{analysis.moodLabel}</span>
                      </div>
                      <div className="grid h-4 grid-cols-5 overflow-hidden rounded-lg border border-paper-hairline">
                        {analysis.palette.map((hex) => (
                          <div key={hex} style={{ backgroundColor: hex }} title={hex} />
                        ))}
                      </div>
                    </div>

                    {/* Story Board category & label */}
                    <div className="space-y-2 rounded-xl border border-paper-hairline bg-paper-surface/40 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-[11px] uppercase tracking-wider text-paper-muted">
                          Save Category
                        </span>
                        <div className="flex gap-1">
                          {CATEGORIES.map((cat) => (
                            <button
                              key={cat}
                              type="button"
                              onClick={() => setCategory(cat)}
                              className={`min-h-[30px] rounded-full px-3 py-0.5 text-xs transition ${
                                category === cat
                                  ? 'bg-paper-ink font-medium text-paper-bg'
                                  : 'border border-paper-hairline text-paper-muted hover:text-paper-ink'
                              }`}
                            >
                              {cat}
                            </button>
                          ))}
                        </div>
                      </div>
                      {(category === 'Character' || category === 'Location') && (
                        <input
                          type="text"
                          value={pinLabel}
                          onChange={(e) => setPinLabel(e.target.value)}
                          placeholder={`Name this ${category.toLowerCase()}...`}
                          className="w-full rounded-xl border border-paper-hairline bg-paper-bg px-3 py-2 text-xs text-paper-ink outline-none focus:border-paper-accent"
                        />
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSearchReferences();
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={refQuery}
                  onChange={(e) => setRefQuery(e.target.value)}
                  placeholder="Search real places, objects, eras..."
                  className="min-h-[40px] flex-1 rounded-xl border border-paper-hairline bg-paper-surface/50 px-3 py-2 text-xs text-paper-ink outline-none focus:border-paper-accent"
                />
                <button
                  type="submit"
                  disabled={refsLoading}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-paper-hairline bg-paper-surface px-3.5 py-2 text-xs font-medium text-paper-ink transition hover:border-paper-accent"
                >
                  {refsLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
                  <span>Find</span>
                </button>
              </form>

              {refsError && (
                <p className="rounded-xl border border-paper-hairline bg-paper-surface/60 p-3 text-xs text-paper-muted">
                  {refsError}
                </p>
              )}

              {selectedRef && (
                <div className="overflow-hidden rounded-2xl border border-paper-hairline bg-paper-surface">
                  <img
                    src={selectedRef.thumbUrl}
                    alt={selectedRef.title}
                    className="aspect-[3/2] w-full object-cover"
                  />
                  <div className="space-y-0.5 px-3 py-2">
                    <p className="truncate text-xs font-medium text-paper-ink">{selectedRef.title}</p>
                    <p className="truncate font-mono text-[11px] text-paper-muted">
                      {selectedRef.attribution} · {selectedRef.license}
                    </p>
                  </div>
                </div>
              )}

              {refs.length > 1 && (
                <div className="grid grid-cols-3 gap-2">
                  {refs.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setSelectedRef(item);
                        setPinnedSuccess(false);
                      }}
                      className={`overflow-hidden rounded-xl border transition ${
                        selectedRef?.id === item.id
                          ? 'border-paper-accent ring-2 ring-paper-accentSoft'
                          : 'border-paper-hairline opacity-80 hover:opacity-100'
                      }`}
                    >
                      <img src={item.thumbUrl} alt={item.title} className="aspect-[4/3] w-full object-cover" />
                    </button>
                  ))}
                </div>
              )}

              {!refsLoading && refs.length === 0 && !refsError && (
                <div className="flex items-center gap-2 py-4 text-xs text-paper-muted">
                  <ImageIcon className="h-4 w-4" />
                  <span>Searching reference photos...</span>
                </div>
              )}
            </div>
          )}

          {/* Simple Save / Pin button */}
          <button
            type="button"
            onClick={() => void handlePinToBoard()}
            disabled={pinning || pinnedSuccess}
            className={`flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-medium transition ${
              pinnedSuccess
                ? 'border-paper-accent/40 bg-paper-accentSoft text-paper-accent'
                : 'border-paper-hairline bg-paper-surface/60 text-paper-ink hover:border-paper-accent'
            }`}
          >
            {pinnedSuccess ? (
              <>
                <Check className="h-3.5 w-3.5" />
                <span>Saved to Story Board</span>
              </>
            ) : pinning ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Saving...</span>
              </>
            ) : (
              <>
                <Pin className="h-3.5 w-3.5 text-paper-accent" />
                <span>{result || selectedRef ? 'Save Visual to Story Board' : 'Save Scene Note'}</span>
              </>
            )}
          </button>
        </div>
      </motion.aside>

      {lightboxUrl && (
        <div
          onClick={() => setLightboxUrl(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 backdrop-blur-sm"
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            aria-label="Close fullscreen preview"
            className="absolute right-4 top-4 inline-flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={lightboxUrl}
            alt="Fullscreen scene preview"
            className="max-h-[90vh] max-w-full rounded-xl object-contain shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}
