import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { BookMarked, Check, Highlighter, Pencil, Pin, Search, Trash2, X } from 'lucide-react';
import type { HighlightRecord, PinnedSceneRecord, SavedWordRecord, SceneCategory } from '../types';

export type CompanionTab = 'words' | 'scenes' | 'highlights';

interface CompanionDrawerProps {
  bookTitle: string;
  initialTab?: CompanionTab;
  savedWords: SavedWordRecord[];
  pinnedScenes: PinnedSceneRecord[];
  highlights: HighlightRecord[];
  onDeleteWord: (id: string) => Promise<void>;
  onDeleteScene: (id: string) => Promise<void>;
  onDeleteHighlight: (id: string) => Promise<void>;
  onUpdateHighlightNote?: (id: string, note: string | undefined) => Promise<void>;
  onJumpToHighlight: (highlight: HighlightRecord) => void;
  onClose: () => void;
}

function ConfirmDeleteButton({
  ariaLabel,
  onConfirm,
}: {
  ariaLabel: string;
  onConfirm: () => Promise<void>;
}) {
  const [confirming, setConfirming] = useState(false);

  if (confirming) {
    return (
      <div className="inline-flex items-center gap-1">
        <button
          type="button"
          onClick={() => void onConfirm()}
          className="min-h-[32px] rounded-full bg-red-600 px-2.5 text-[11px] font-semibold text-white transition hover:bg-red-700"
        >
          Remove
        </button>
        <button
          type="button"
          onClick={() => setConfirming(false)}
          className="min-h-[32px] rounded-full border border-paper-hairline px-2 text-[11px] text-paper-muted hover:text-paper-ink"
        >
          Cancel
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => setConfirming(true)}
      aria-label={ariaLabel}
      className="inline-flex h-9 w-9 items-center justify-center rounded-full text-paper-muted transition hover:bg-paper-bg hover:text-paper-ink"
    >
      <Trash2 className="h-3.5 w-3.5" />
    </button>
  );
}

function PinnedSceneCard({
  scene,
  onDelete,
}: {
  scene: PinnedSceneRecord;
  onDelete: (id: string) => Promise<void>;
}) {
  const [imgUrl, setImgUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!scene.imageBlob) {
      setImgUrl(null);
      return;
    }
    const url = URL.createObjectURL(scene.imageBlob);
    setImgUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [scene.imageBlob]);

  return (
    <article className="overflow-hidden rounded-2xl border border-paper-hairline bg-paper-surface/55">
      {imgUrl ? (
        <img src={imgUrl} alt={scene.prompt} className="aspect-[3/2] w-full object-cover" />
      ) : (
        <div className="grid h-12 grid-cols-5">
          {scene.palette.map((hex) => (
            <div key={hex} style={{ backgroundColor: hex }} />
          ))}
        </div>
      )}

      <div className="p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="shrink-0 rounded-full bg-paper-accentSoft px-2 py-0.5 font-mono text-[11px] uppercase tracking-wider text-paper-accent">
              {scene.category}
            </span>
            {scene.label && (
              <span className="truncate font-serif text-sm font-medium text-paper-ink">
                {scene.label}
              </span>
            )}
          </div>
          <ConfirmDeleteButton
            ariaLabel="Remove pinned scene"
            onConfirm={() => onDelete(scene.id)}
          />
        </div>

        <blockquote className="mt-2 font-serif text-[13px] italic leading-relaxed text-paper-ink/90">
          &ldquo;{scene.quote.length > 160 ? `${scene.quote.slice(0, 157)}...` : scene.quote}&rdquo;
        </blockquote>

        {imgUrl && scene.palette.length > 0 && (
          <div className="mt-2.5 flex h-1.5 overflow-hidden rounded-full">
            {scene.palette.map((hex) => (
              <span key={hex} style={{ backgroundColor: hex }} className="flex-1" />
            ))}
          </div>
        )}

        {scene.attribution && (
          <p className="mt-2 truncate font-mono text-[10px] text-paper-muted">{scene.attribution}</p>
        )}
      </div>
    </article>
  );
}

export function CompanionDrawer({
  bookTitle,
  initialTab = 'words',
  savedWords,
  pinnedScenes,
  highlights,
  onDeleteWord,
  onDeleteScene,
  onDeleteHighlight,
  onUpdateHighlightNote,
  onJumpToHighlight,
  onClose,
}: CompanionDrawerProps) {
  const [tab, setTab] = useState<CompanionTab>(initialTab);
  const [wordFilter, setWordFilter] = useState('');
  const [sceneCategory, setSceneCategory] = useState<'All' | SceneCategory>('All');
  const [highlightFilter, setHighlightFilter] = useState<'all' | 'highlights' | 'bookmarks'>('all');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingNoteValue, setEditingNoteValue] = useState('');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const filteredWords = useMemo(() => {
    const q = wordFilter.trim().toLowerCase();
    if (!q) return savedWords;
    return savedWords.filter(
      (w) => w.word.toLowerCase().includes(q) || w.definition.toLowerCase().includes(q),
    );
  }, [savedWords, wordFilter]);

  const filteredScenes = useMemo(() => {
    if (sceneCategory === 'All') return pinnedScenes;
    return pinnedScenes.filter((s) => s.category === sceneCategory);
  }, [pinnedScenes, sceneCategory]);

  const filteredHighlights = useMemo(() => {
    if (highlightFilter === 'bookmarks') return highlights.filter((h) => h.isBookmark);
    if (highlightFilter === 'highlights') return highlights.filter((h) => !h.isBookmark);
    return highlights;
  }, [highlights, highlightFilter]);

  const bookmarkCount = highlights.filter((h) => h.isBookmark).length;
  const passageCount = highlights.length - bookmarkCount;

  const saveEditedNote = async (id: string) => {
    if (!onUpdateHighlightNote) return;
    await onUpdateHighlightNote(id, editingNoteValue);
    setEditingNoteId(null);
    setEditingNoteValue('');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="companion-drawer-title"
      className="fixed inset-0 z-50 flex justify-end"
    >
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 bg-black/40 backdrop-blur-[2px]"
      />

      <motion.aside
        initial={{ x: '100%' }}
        animate={{ x: 0 }}
        exit={{ x: '100%' }}
        transition={{ duration: 0.22, ease: 'easeOut' }}
        className="relative z-10 flex h-full w-full max-w-[420px] flex-col border-l border-paper-hairline bg-paper-bg text-paper-ink shadow-popover"
      >
        <div className="flex items-center justify-between border-b border-paper-hairline px-5 py-4 pt-safe">
          <div className="min-w-0">
            <p className="font-mono text-[11px] uppercase tracking-wider text-paper-muted">
              Reading Companion
            </p>
            <h2 id="companion-drawer-title" className="truncate font-serif text-lg font-medium">
              {bookTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close companion drawer"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-paper-muted transition hover:bg-paper-surface hover:text-paper-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-3 border-b border-paper-hairline px-2">
          {(
            [
              { id: 'words', label: 'Words', count: savedWords.length, icon: BookMarked },
              { id: 'scenes', label: 'Scenes', count: pinnedScenes.length, icon: Pin },
              { id: 'highlights', label: 'Notes', count: highlights.length, icon: Highlighter },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`relative flex min-h-[44px] items-center justify-center gap-1.5 py-3 text-xs font-medium transition ${
                  active ? 'text-paper-ink' : 'text-paper-muted hover:text-paper-ink'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="truncate">{item.label}</span>
                <span className="font-mono text-[11px] tabular-nums opacity-75">{item.count}</span>
                {active && (
                  <motion.div
                    layoutId="companion-tab-underline"
                    className="absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-paper-accent"
                  />
                )}
              </button>
            );
          })}
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 pb-safe">
          {tab === 'words' && (
            <div className="space-y-3">
              {savedWords.length > 0 && (
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-paper-muted" />
                  <input
                    type="text"
                    value={wordFilter}
                    onChange={(e) => setWordFilter(e.target.value)}
                    placeholder="Filter saved words..."
                    className="min-h-[40px] w-full rounded-xl border border-paper-hairline bg-paper-surface/50 py-2 pl-9 pr-3 text-xs text-paper-ink outline-none focus:border-paper-accent"
                  />
                </div>
              )}

              {filteredWords.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-paper-hairline p-6 text-center">
                  <p className="font-serif text-base text-paper-ink">No saved words yet</p>
                  <p className="mt-1 text-xs leading-relaxed text-paper-muted">
                    Select any single word while reading to look up its contextual meaning and save it here.
                  </p>
                </div>
              ) : (
                <ul className="space-y-2.5">
                  {filteredWords.map((item) => (
                    <li
                      key={item.id}
                      className="rounded-2xl border border-paper-hairline bg-paper-surface/55 p-3.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-baseline gap-2">
                            <span className="font-serif text-lg font-medium text-paper-ink">
                              {item.word}
                            </span>
                            {item.phonetic && (
                              <span className="font-mono text-[11px] text-paper-muted">
                                {item.phonetic}
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-[11px] uppercase tracking-wider text-paper-accent">
                            {item.partOfSpeech}
                          </span>
                        </div>
                        <ConfirmDeleteButton
                          ariaLabel={`Remove ${item.word}`}
                          onConfirm={() => onDeleteWord(item.id)}
                        />
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-paper-ink">{item.definition}</p>
                      {item.sentence && (
                        <p className="mt-2 border-l border-paper-hairline pl-2.5 font-serif text-xs italic text-paper-muted">
                          &ldquo;{item.sentence}&rdquo;
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {tab === 'scenes' && (
            <div className="space-y-3.5">
              {pinnedScenes.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {(['All', 'Scene', 'Location', 'Character'] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSceneCategory(cat)}
                      className={`min-h-[34px] rounded-full px-3.5 py-1 text-xs transition ${
                        sceneCategory === cat
                          ? 'bg-paper-ink font-medium text-paper-bg'
                          : 'border border-paper-hairline text-paper-muted hover:text-paper-ink'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              )}

              {filteredScenes.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-paper-hairline p-6 text-center">
                  <p className="font-serif text-base text-paper-ink">Your Story Board is empty</p>
                  <p className="mt-1 text-xs leading-relaxed text-paper-muted">
                    Highlight any passage and tap Visualize to save scenes and reference images offline.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredScenes.map((scene) => (
                    <PinnedSceneCard key={scene.id} scene={scene} onDelete={onDeleteScene} />
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'highlights' && (
            <div className="space-y-3">
              {highlights.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: 'all', label: `All (${highlights.length})` },
                      { id: 'highlights', label: `Highlights (${passageCount})` },
                      { id: 'bookmarks', label: `Bookmarks (${bookmarkCount})` },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setHighlightFilter(f.id)}
                      className={`min-h-[34px] rounded-full px-3.5 py-1 text-xs tabular-nums transition ${
                        highlightFilter === f.id
                          ? 'bg-paper-ink font-medium text-paper-bg'
                          : 'border border-paper-hairline text-paper-muted hover:text-paper-ink'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              )}

              {filteredHighlights.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-paper-hairline p-6 text-center">
                  <p className="font-serif text-base text-paper-ink">
                    {highlightFilter === 'bookmarks' ? 'No bookmarks yet' : 'No highlights yet'}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-paper-muted">
                    {highlightFilter === 'bookmarks'
                      ? 'Tap the bookmark icon in the reader header to mark your spot.'
                      : 'Select any word or passage while reading to highlight it and jump back anytime.'}
                  </p>
                </div>
              ) : (
                filteredHighlights.map((hl) => {
                  const borderColor =
                    hl.color === 'sage'
                      ? '#6E9F7B'
                      : hl.color === 'violet'
                        ? '#8B74C9'
                        : '#D9A438';
                  const isEditing = editingNoteId === hl.id;
                  return (
                    <div
                      key={hl.id}
                      className="rounded-2xl border border-paper-hairline bg-paper-surface/55 p-3.5 transition hover:border-paper-accent/50"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onJumpToHighlight(hl);
                          onClose();
                        }}
                        className="w-full text-left"
                      >
                        <p
                          style={{ borderLeftColor: borderColor }}
                          className="border-l-2 pl-3 font-serif text-sm leading-relaxed text-paper-ink"
                        >
                          {hl.isBookmark ? hl.quote : <>&ldquo;{hl.quote}&rdquo;</>}
                        </p>
                      </button>

                      {isEditing ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void saveEditedNote(hl.id);
                          }}
                          className="mt-2.5 flex gap-1.5 pl-3"
                        >
                          <input
                            type="text"
                            value={editingNoteValue}
                            onChange={(e) => setEditingNoteValue(e.target.value)}
                            placeholder="Write a note..."
                            autoFocus
                            className="min-h-[36px] flex-1 rounded-xl border border-paper-hairline bg-paper-bg px-3 py-1.5 text-xs text-paper-ink outline-none focus:border-paper-accent"
                          />
                          <button
                            type="submit"
                            aria-label="Save note"
                            className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-paper-accent text-paper-accentInk"
                          >
                            <Check className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingNoteId(null)}
                            aria-label="Cancel note edit"
                            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-paper-hairline text-paper-muted"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </form>
                      ) : (
                        hl.note && (
                          <p className="mt-1.5 pl-3 text-xs leading-relaxed text-paper-muted">
                            {hl.note}
                          </p>
                        )
                      )}

                      <div className="mt-2.5 flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] uppercase tracking-wider text-paper-muted">
                          {hl.isBookmark
                            ? hl.pageNumber
                              ? `Bookmark · Page ${hl.pageNumber}`
                              : 'Bookmark'
                            : hl.pageNumber
                              ? `Page ${hl.pageNumber}`
                              : 'Highlight'}
                        </span>
                        <div className="flex items-center gap-1">
                          {onUpdateHighlightNote && !isEditing && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingNoteId(hl.id);
                                setEditingNoteValue(hl.note ?? '');
                              }}
                              aria-label={hl.note ? 'Edit note' : 'Add note'}
                              className="inline-flex h-9 w-9 items-center justify-center rounded-full text-paper-muted transition hover:bg-paper-bg hover:text-paper-ink"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <ConfirmDeleteButton
                            ariaLabel="Delete highlight"
                            onConfirm={() => onDeleteHighlight(hl.id)}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </motion.aside>
    </div>
  );
}
