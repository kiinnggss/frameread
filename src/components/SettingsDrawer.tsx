import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Check,
  ChevronDown,
  Download,
  ExternalLink,
  FolderX,
  HardDrive,
  KeyRound,
  Loader2,
  ShieldCheck,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import {
  clearGeneratedArtworkCache,
  exportReaderBackup,
  getArtworkCacheStats,
  importReaderBackup,
  type FrameReadBackupPayload,
} from '../storage/bookStore';
import type { AppSettings, PromptProvider, ReaderTheme } from '../types';

interface SettingsDrawerProps {
  settings: AppSettings;
  linkedFolderName: string | null;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  onUnlinkFolder: () => Promise<void>;
  onClose: () => void;
}

const THEME_OPTIONS: Array<{ id: ReaderTheme; name: string; desc: string; swatch: string }> = [
  { id: 'paper', name: 'Warm Paper', desc: 'Bright daylight reading surface', swatch: '#F8F5EE' },
  { id: 'sepia', name: 'Soft Sepia', desc: 'Warm low-contrast tint for long sessions', swatch: '#EFE6D5' },
  { id: 'obsidian', name: 'Obsidian Night', desc: 'Low-glare dark mode for night reading', swatch: '#0D0D0F' },
];

export function SettingsDrawer({
  settings,
  linkedFolderName,
  onUpdateSettings,
  onUnlinkFolder,
  onClose,
}: SettingsDrawerProps) {
  const [apiKey, setApiKey] = useState(settings.pollinationsApiKey);
  const [savedNotice, setSavedNotice] = useState(false);
  const [testingPollinations, setTestingPollinations] = useState(false);
  const [pollinationsTestMsg, setPollinationsTestMsg] = useState<string | null>(null);
  const [promptProvider, setPromptProvider] = useState<PromptProvider>(settings.promptProvider);
  const [promptKey, setPromptKey] = useState(settings.promptApiKey);
  const [promptSavedNotice, setPromptSavedNotice] = useState(false);
  const [testingPrompt, setTestingPrompt] = useState(false);
  const [promptTestMsg, setPromptTestMsg] = useState<string | null>(null);
  const [backupStatus, setBackupStatus] = useState<string | null>(null);
  const [keysExpanded, setKeysExpanded] = useState(false);
  const [cacheStats, setCacheStats] = useState<{ portraitCount: number; totalBytes: number }>({
    portraitCount: 0,
    totalBytes: 0,
  });
  const [clearingCache, setClearingCache] = useState(false);
  const [cacheStatus, setCacheStatus] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const savedKeyCount =
    (settings.promptApiKey.trim() ? 1 : 0) + (settings.pollinationsApiKey.trim() ? 1 : 0);

  useEffect(() => {
    void getArtworkCacheStats()
      .then(setCacheStats)
      .catch(() => {});
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleClearArtworkCache = async () => {
    setClearingCache(true);
    setCacheStatus(null);
    try {
      const cleared = await clearGeneratedArtworkCache();
      setCacheStats({ portraitCount: 0, totalBytes: 0 });
      setCacheStatus(
        cleared > 0
          ? `Cleared ${cleared} cached illustration${cleared === 1 ? '' : 's'}. Books, notes, and keys kept.`
          : 'No cached illustrations to clear.',
      );
    } finally {
      setClearingCache(false);
    }
  };

  const handleTestPromptKey = async () => {
    const trimmed = promptKey.trim().replace(/^["']+|["']+$/g, '');
    if (!trimmed) {
      setPromptTestMsg('Paste a key first to test it.');
      return;
    }

    if (trimmed.startsWith('pk_') || trimmed.startsWith('sk_')) {
      setPromptTestMsg('That looks like a Pollinations key. Paste it in the Pollinations section below.');
      return;
    }

    let effectiveProvider: PromptProvider = promptProvider;
    if (trimmed.startsWith('AIza')) {
      effectiveProvider = 'gemini';
      setPromptProvider('gemini');
    } else if (trimmed.startsWith('gsk_')) {
      effectiveProvider = 'groq';
      setPromptProvider('groq');
    }

    setTestingPrompt(true);
    setPromptTestMsg(null);
    try {
      if (effectiveProvider === 'gemini') {
        const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
          headers: { 'x-goog-api-key': trimmed },
        });
        if (res.ok) {
          await onUpdateSettings({ promptProvider: 'gemini', promptApiKey: trimmed });
          setPromptTestMsg('Gemini key verified and saved.');
        } else {
          const errJson = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
          const detail = errJson?.error?.message || `HTTP ${res.status}`;
          setPromptTestMsg(`Gemini rejected key: ${detail}`);
        }
      } else {
        const res = await fetch('https://api.groq.com/openai/v1/models', {
          headers: { Authorization: `Bearer ${trimmed}` },
        });
        if (res.ok) {
          await onUpdateSettings({ promptProvider: 'groq', promptApiKey: trimmed });
          setPromptTestMsg('Groq key verified and saved.');
        } else {
          const errJson = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
          const detail = errJson?.error?.message || `HTTP ${res.status}`;
          setPromptTestMsg(`Groq rejected key: ${detail}`);
        }
      }
    } catch {
      setPromptTestMsg('Network error testing key. Check your internet connection.');
    } finally {
      setTestingPrompt(false);
    }
  };

  const handleTestPollinationsKey = async () => {
    const trimmed = apiKey.trim().replace(/^["']+|["']+$/g, '');
    if (!trimmed) {
      setPollinationsTestMsg('Paste a Pollinations key first to test it.');
      return;
    }
    if (trimmed.startsWith('AIza') || trimmed.startsWith('gsk_')) {
      setPollinationsTestMsg('That looks like a Gemini or Groq key. Paste it in the section above.');
      return;
    }
    setTestingPollinations(true);
    setPollinationsTestMsg(null);
    try {
      const res = await fetch(
        `https://gen.pollinations.ai/image/paper%20lantern?width=256&height=256&seed=1&key=${encodeURIComponent(trimmed)}`,
      );
      if (res.ok) {
        await onUpdateSettings({ pollinationsApiKey: trimmed });
        setPollinationsTestMsg('Pollinations key verified and saved.');
      } else {
        const body = (await res.text().catch(() => '')).slice(0, 120);
        setPollinationsTestMsg(`Pollinations returned HTTP ${res.status}${body ? `: ${body}` : ''}`);
      }
    } catch {
      setPollinationsTestMsg('Network error testing Pollinations key.');
    } finally {
      setTestingPollinations(false);
    }
  };

  const handleExportBackup = async () => {
    try {
      const payload = await exportReaderBackup();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `frameread-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setBackupStatus(
        `Exported ${payload.highlights.length} highlights, ${payload.savedWords.length} words, and ${payload.pinnedScenes.length} scenes.`,
      );
    } catch {
      setBackupStatus('Unable to export backup right now.');
    }
  };

  const handleImportBackup = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as FrameReadBackupPayload;
      const counts = await importReaderBackup(parsed);
      setBackupStatus(
        `Restored ${counts.highlights} highlights, ${counts.savedWords} words, and ${counts.pinnedScenes} scenes.`,
      );
    } catch (err) {
      setBackupStatus(err instanceof Error ? err.message : 'Invalid backup JSON file.');
    }
  };

  const handleSaveKey = async () => {
    await onUpdateSettings({ pollinationsApiKey: apiKey.trim() });
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1800);
  };

  const handleSavePromptDirector = async () => {
    await onUpdateSettings({ promptProvider, promptApiKey: promptKey.trim() });
    setPromptSavedNotice(true);
    window.setTimeout(() => setPromptSavedNotice(false), 1800);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-drawer-title"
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
        className="relative z-10 flex h-full w-full max-w-[400px] flex-col border-l border-paper-hairline bg-paper-bg text-paper-ink shadow-popover"
      >
        <div className="flex items-center justify-between border-b border-paper-hairline px-5 py-4 pt-safe">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-wider text-paper-muted">
              Preferences
            </p>
            <h2 id="settings-drawer-title" className="font-serif text-lg font-medium">
              Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full text-paper-muted transition hover:bg-paper-surface hover:text-paper-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5 pb-safe">
          {/* Reading themes */}
          <section className="space-y-2.5">
            <h3 className="font-mono text-[11px] uppercase tracking-wider text-paper-muted">
              Reading Theme
            </h3>
            <div className="space-y-2">
              {THEME_OPTIONS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => void onUpdateSettings({ theme: t.id })}
                  className={`flex min-h-[56px] w-full items-center gap-3 rounded-2xl border p-3 text-left transition ${
                    settings.theme === t.id
                      ? 'border-paper-accent bg-paper-accentSoft/40'
                      : 'border-paper-hairline bg-paper-surface/40 hover:border-paper-muted/50'
                  }`}
                >
                  <span
                    style={{ backgroundColor: t.swatch }}
                    className="h-8 w-8 shrink-0 rounded-full border border-paper-hairline shadow-inner"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-paper-ink">{t.name}</p>
                    <p className="text-xs text-paper-muted">{t.desc}</p>
                  </div>
                </button>
              ))}
            </div>
          </section>

          {/* Optional AI & Studio Voice Keys */}
          <section className="border-t border-paper-hairline pt-5">
            <button
              type="button"
              onClick={() => setKeysExpanded((v) => !v)}
              aria-expanded={keysExpanded}
              className="flex min-h-[52px] w-full items-center justify-between gap-2 rounded-2xl border border-paper-hairline bg-paper-surface/50 px-3.5 py-3 text-left transition hover:border-paper-accent/50"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <KeyRound className="h-4 w-4 shrink-0 text-paper-accent" />
                <div className="min-w-0">
                  <p className="text-xs font-medium text-paper-ink">Optional AI &amp; Audio Keys</p>
                  <p className="text-[11px] text-paper-muted">
                    {savedKeyCount === 2
                      ? '2 keys saved · Cast analysis & audio narration active'
                      : savedKeyCount === 1
                        ? '1 key saved · Tap to view or add'
                        : 'Not required for reading, highlights, or dictionary'}
                  </p>
                </div>
              </div>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-paper-muted transition-transform ${
                  keysExpanded ? 'rotate-180' : ''
                }`}
              />
            </button>

            {keysExpanded && (
              <div className="mt-4 space-y-5 px-0.5">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Wand2 className="h-3.5 w-3.5 text-paper-accent" />
                      <h3 className="font-mono text-[11px] uppercase tracking-wider text-paper-muted">
                        Story Cast &amp; Voice AI
                      </h3>
                    </div>
                    <a
                      href={
                        promptProvider === 'gemini'
                          ? 'https://aistudio.google.com/apikey'
                          : 'https://console.groq.com/keys'
                      }
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-[11px] text-paper-accent hover:underline"
                    >
                      <span>Get free key</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                  <p className="text-xs leading-relaxed text-paper-muted">
                    Improves chapter character summaries and unlocks Gemini narration voices. Keys stay on this device.
                  </p>
                  <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-paper-hairline bg-paper-surface/70 p-1">
                    {(['gemini', 'groq'] as const).map((prov) => (
                      <button
                        key={prov}
                        type="button"
                        onClick={() => {
                          setPromptProvider(prov);
                          setPromptTestMsg(null);
                        }}
                        className={`min-h-[36px] rounded-lg py-1.5 text-xs font-medium transition ${
                          promptProvider === prov
                            ? 'bg-paper-bg text-paper-ink shadow-sm'
                            : 'text-paper-muted hover:text-paper-ink'
                        }`}
                      >
                        {prov === 'gemini' ? 'Gemini (Recommended)' : 'Groq (Fast)'}
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="password"
                      value={promptKey}
                      onChange={(e) => setPromptKey(e.target.value)}
                      placeholder={promptProvider === 'gemini' ? 'AIza... (optional)' : 'gsk_... (optional)'}
                      autoComplete="off"
                      className="min-h-[40px] flex-1 rounded-xl border border-paper-hairline bg-paper-surface/60 px-3 py-2 font-mono text-xs text-paper-ink outline-none focus:border-paper-accent"
                    />
                    <button
                      type="button"
                      onClick={() => void handleSavePromptDirector()}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-paper-ink px-3.5 py-2 text-xs font-medium text-paper-bg transition hover:opacity-90"
                    >
                      {promptSavedNotice ? <Check className="h-3.5 w-3.5" /> : null}
                      <span>{promptSavedNotice ? 'Saved' : 'Save'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={testingPrompt || !promptKey.trim()}
                      onClick={() => void handleTestPromptKey()}
                      className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-paper-hairline px-3 py-2 text-xs font-medium text-paper-ink transition hover:border-paper-accent disabled:opacity-40"
                    >
                      {testingPrompt ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Test'}
                    </button>
                  </div>
                  {promptTestMsg && (
                    <p className="font-mono text-[11px] text-paper-accent">{promptTestMsg}</p>
                  )}
                </div>

                <div className="space-y-2.5 border-t border-paper-hairline pt-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <KeyRound className="h-3.5 w-3.5 text-paper-accent" />
                      <h3 className="font-mono text-[11px] uppercase tracking-wider text-paper-muted">
                        Pollinations Images &amp; Voices
                      </h3>
                    </div>
                    <a
                      href="https://enter.pollinations.ai"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-[11px] text-paper-accent hover:underline"
                    >
                      <span>Get free key</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                  <p className="text-xs leading-relaxed text-paper-muted">
                    Optional. Enables Studio audiobook voices and faster scene illustrations. Stored only on this device.
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="password"
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                      placeholder="Optional Pollinations key"
                      autoComplete="off"
                      className="min-h-[40px] flex-1 rounded-xl border border-paper-hairline bg-paper-surface/60 px-3 py-2 font-mono text-xs text-paper-ink outline-none focus:border-paper-accent"
                    />
                    <button
                      type="button"
                      onClick={() => void handleSaveKey()}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-paper-ink px-3.5 py-2 text-xs font-medium text-paper-bg transition hover:opacity-90"
                    >
                      {savedNotice ? <Check className="h-3.5 w-3.5" /> : null}
                      <span>{savedNotice ? 'Saved' : 'Save'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={testingPollinations || !apiKey.trim()}
                      onClick={() => void handleTestPollinationsKey()}
                      className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-paper-hairline px-3 py-2 text-xs font-medium text-paper-ink transition hover:border-paper-accent disabled:opacity-40"
                    >
                      {testingPollinations ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Test'}
                    </button>
                  </div>
                  {pollinationsTestMsg && (
                    <p className="font-mono text-[11px] text-paper-accent">{pollinationsTestMsg}</p>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* Storage & Cached Artwork */}
          <section className="space-y-2.5 border-t border-paper-hairline pt-5">
            <div className="flex items-center gap-2">
              <HardDrive className="h-3.5 w-3.5 text-paper-accent" />
              <h3 className="font-mono text-[11px] uppercase tracking-wider text-paper-muted">
                Saved Illustrations
              </h3>
            </div>
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-paper-hairline bg-paper-surface/50 px-3.5 py-3">
              <div className="min-w-0">
                <p className="text-xs font-medium tabular-nums text-paper-ink">
                  {cacheStats.portraitCount} cached{' '}
                  {cacheStats.portraitCount === 1 ? 'illustration' : 'illustrations'}
                </p>
                <p className="font-mono text-[11px] tabular-nums text-paper-muted">
                  {(cacheStats.totalBytes / (1024 * 1024)).toFixed(2)} MB · Safe to clear anytime
                </p>
              </div>
              <button
                type="button"
                disabled={clearingCache || cacheStats.portraitCount === 0}
                onClick={() => void handleClearArtworkCache()}
                className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full border border-paper-hairline px-3.5 py-1.5 text-xs text-paper-muted transition hover:border-paper-accent hover:text-paper-ink disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{clearingCache ? 'Clearing...' : 'Clear'}</span>
              </button>
            </div>
            {cacheStatus && (
              <p className="font-mono text-[11px] text-paper-accent">{cacheStatus}</p>
            )}
          </section>

          {/* Linked Folder */}
          {linkedFolderName && (
            <section className="space-y-2.5 border-t border-paper-hairline pt-5">
              <h3 className="font-mono text-[11px] uppercase tracking-wider text-paper-muted">
                Synced Books Folder
              </h3>
              <div className="flex items-center justify-between rounded-2xl border border-paper-hairline bg-paper-surface/50 px-3.5 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-paper-ink">{linkedFolderName}</p>
                  <p className="text-xs text-paper-muted">Read-only folder on this device</p>
                </div>
                <button
                  type="button"
                  onClick={() => void onUnlinkFolder()}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-paper-hairline px-3.5 py-1.5 text-xs text-paper-muted transition hover:border-red-500 hover:text-red-600"
                >
                  <FolderX className="h-3.5 w-3.5" />
                  <span>Unlink</span>
                </button>
              </div>
            </section>
          )}

          {/* Backup & Restore */}
          <section className="space-y-2.5 border-t border-paper-hairline pt-5">
            <h3 className="font-mono text-[11px] uppercase tracking-wider text-paper-muted">
              Backup &amp; Restore Notes
            </h3>
            <p className="text-xs leading-relaxed text-paper-muted">
              Export your highlights, bookmarks, saved words, and pinned scenes to a file, or restore a previous backup.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void handleExportBackup()}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-paper-hairline bg-paper-surface/60 px-3 py-2 text-xs font-medium text-paper-ink transition hover:border-paper-accent"
              >
                <Download className="h-3.5 w-3.5 text-paper-accent" />
                <span>Export Backup</span>
              </button>
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-paper-hairline bg-paper-surface/60 px-3 py-2 text-xs font-medium text-paper-ink transition hover:border-paper-accent"
              >
                <Upload className="h-3.5 w-3.5 text-paper-accent" />
                <span>Import Backup</span>
              </button>
              <input
                ref={importInputRef}
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    void handleImportBackup(file);
                    e.target.value = '';
                  }
                }}
              />
            </div>
            {backupStatus && (
              <p className="font-mono text-[11px] text-paper-accent">{backupStatus}</p>
            )}
          </section>

          {/* Privacy guarantee */}
          <section className="rounded-2xl border border-paper-hairline bg-paper-surface/40 p-4">
            <div className="flex items-center gap-2 text-xs font-medium text-paper-ink">
              <ShieldCheck className="h-4 w-4 text-paper-accent" />
              <span>Stored Privately on This Device</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-paper-muted">
              Your books, highlights, saved words, and notes stay on your device and work offline without an account or server.
            </p>
          </section>
        </div>
      </motion.aside>
    </div>
  );
}
