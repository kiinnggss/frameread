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
  { id: 'paper', name: 'Warm Paper', desc: '#F8F5EE · Daylight editorial print', swatch: '#F8F5EE' },
  { id: 'sepia', name: 'Soft Sepia', desc: '#EFE6D5 · Muted warm archival tint', swatch: '#EFE6D5' },
  { id: 'obsidian', name: 'OLED Obsidian', desc: '#0D0D0F · True low-glare night ink', swatch: '#0D0D0F' },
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

  const handleClearArtworkCache = async () => {
    setClearingCache(true);
    setCacheStatus(null);
    try {
      const cleared = await clearGeneratedArtworkCache();
      setCacheStats({ portraitCount: 0, totalBytes: 0 });
      setCacheStatus(
        cleared > 0
          ? `Cleared ${cleared} cached portrait${cleared === 1 ? '' : 's'}. Books, notes, and keys kept.`
          : 'No cached portraits to clear.',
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
      setPromptTestMsg('That looks like a Pollinations key (pk_/sk_). Paste it in Pollinations Flux Images below.');
      return;
    }

    // Auto-detect provider from key prefix so pasting never fails from wrong tab selection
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
        // List models endpoint is instant, free, and never hits generation-model 404/quota
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(trimmed)}`,
        );
        if (res.ok) {
          await onUpdateSettings({ promptProvider: 'gemini', promptApiKey: trimmed });
          setPromptTestMsg('Gemini API key verified and saved.');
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
          setPromptTestMsg('Groq API key verified and saved.');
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
      setPollinationsTestMsg('That looks like a Gemini/Groq key. Paste it in Story Bible & Director AI above.');
      return;
    }
    setTestingPollinations(true);
    setPollinationsTestMsg(null);
    try {
      // Use ?key= query param (no CORS preflight) and default fast model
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
    <div className="fixed inset-0 z-50 flex justify-end">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 bg-black/35 backdrop-blur-[2px]"
      />

      <motion.aside
        initial={{ x: '100%' }}
        animate={{ x: 0 }}
        exit={{ x: '100%' }}
        transition={{ type: 'spring', stiffness: 320, damping: 32 }}
        className="relative z-10 flex h-full w-full max-w-[400px] flex-col border-l border-paper-hairline bg-paper-bg text-paper-ink shadow-popover"
      >
        <div className="flex items-center justify-between border-b border-paper-hairline px-5 py-4 pt-safe">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-paper-muted">
              Preferences
            </p>
            <h2 className="font-serif text-lg font-medium">FrameRead Settings</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-paper-muted transition hover:bg-paper-surface hover:text-paper-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5 pb-safe">
          {/* Paper themes */}
          <section className="space-y-2.5">
            <h3 className="font-mono text-[10px] uppercase tracking-[0.18em] text-paper-muted">
              Reading Surface
            </h3>
            <div className="space-y-2">
              {THEME_OPTIONS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => void onUpdateSettings({ theme: t.id })}
                  className={`flex w-full items-center gap-3 rounded-2xl border p-3 text-left transition ${
                    settings.theme === t.id
                      ? 'border-paper-accent bg-paper-accentSoft/35'
                      : 'border-paper-hairline bg-paper-surface/40 hover:border-paper-muted/50'
                  }`}
                >
                  <span
                    style={{ backgroundColor: t.swatch }}
                    className="h-8 w-8 shrink-0 rounded-full border border-paper-hairline shadow-inner"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-paper-ink">{t.name}</p>
                    <p className="font-mono text-[10px] text-paper-muted">{t.desc}</p>
                  </div>
                </button>
              ))}
            </div>
          </section>

          {/* Collapsible Optional AI & Studio Voice Keys (preserves all saved keys) */}
          <section className="border-t border-paper-hairline pt-5">
            <button
              type="button"
              onClick={() => setKeysExpanded((v) => !v)}
              className="flex w-full items-center justify-between gap-2 rounded-2xl border border-paper-hairline bg-paper-surface/50 px-3.5 py-3 text-left transition hover:border-paper-accent/50"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <KeyRound className="h-4 w-4 shrink-0 text-paper-accent" />
                <div className="min-w-0">
                  <p className="text-xs font-medium text-paper-ink">AI &amp; Studio Voice Keys</p>
                  <p className="font-mono text-[10px] text-paper-muted">
                    {savedKeyCount === 2
                      ? '2 keys saved · Story Bible & Studio Voices active'
                      : savedKeyCount === 1
                        ? '1 key saved · Tap to view or add'
                        : 'Optional · Unlock Studio Voices & faster portraits'}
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
                {/* Story Bible & Director Key (Gemini / Groq) */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Wand2 className="h-3.5 w-3.5 text-paper-accent" />
                      <h3 className="font-mono text-[10px] uppercase tracking-[0.18em] text-paper-muted">
                        Story Bible &amp; Director AI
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
                      className="inline-flex items-center gap-1 font-mono text-[10px] text-paper-accent hover:underline"
                    >
                      <span>Get free key</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                  <p className="text-xs leading-relaxed text-paper-muted">
                    Powers full-chapter Character, Clothes, and World Bible extraction plus Gemini Studio Voices. Stored only on this device.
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
                        className={`rounded-lg py-1.5 text-xs font-medium transition ${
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
                      className="flex-1 rounded-xl border border-paper-hairline bg-paper-surface/60 px-3 py-2 font-mono text-xs text-paper-ink outline-none focus:border-paper-accent"
                    />
                    <button
                      type="button"
                      onClick={() => void handleSavePromptDirector()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-paper-ink px-3 py-2 text-xs font-medium text-paper-bg transition hover:opacity-90"
                    >
                      {promptSavedNotice ? <Check className="h-3.5 w-3.5" /> : null}
                      <span>{promptSavedNotice ? 'Saved' : 'Save'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={testingPrompt || !promptKey.trim()}
                      onClick={() => void handleTestPromptKey()}
                      className="inline-flex items-center gap-1 rounded-xl border border-paper-hairline px-2.5 py-2 text-xs font-medium text-paper-ink transition hover:border-paper-accent disabled:opacity-40"
                    >
                      {testingPrompt ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Test'}
                    </button>
                  </div>
                  {promptTestMsg && (
                    <p className="font-mono text-[10px] text-paper-accent">{promptTestMsg}</p>
                  )}
                </div>

                {/* Pollinations Images & Studio Voices */}
                <div className="space-y-2.5 border-t border-paper-hairline pt-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <KeyRound className="h-3.5 w-3.5 text-paper-accent" />
                      <h3 className="font-mono text-[10px] uppercase tracking-[0.18em] text-paper-muted">
                        Pollinations Images &amp; Studio Voices
                      </h3>
                    </div>
                    <a
                      href="https://enter.pollinations.ai"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-[10px] text-paper-accent hover:underline"
                    >
                      <span>Get free key</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                  <p className="text-xs leading-relaxed text-paper-muted">
                    Optional. Unlocks Studio narrator voices (same natural voice on every phone) and faster character portraits. Stored only on this device.
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="password"
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                      placeholder="Optional Pollinations key"
                      autoComplete="off"
                      className="flex-1 rounded-xl border border-paper-hairline bg-paper-surface/60 px-3 py-2 font-mono text-xs text-paper-ink outline-none focus:border-paper-accent"
                    />
                    <button
                      type="button"
                      onClick={() => void handleSaveKey()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-paper-ink px-3 py-2 text-xs font-medium text-paper-bg transition hover:opacity-90"
                    >
                      {savedNotice ? <Check className="h-3.5 w-3.5" /> : null}
                      <span>{savedNotice ? 'Saved' : 'Save'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={testingPollinations || !apiKey.trim()}
                      onClick={() => void handleTestPollinationsKey()}
                      className="inline-flex items-center gap-1 rounded-xl border border-paper-hairline px-2.5 py-2 text-xs font-medium text-paper-ink transition hover:border-paper-accent disabled:opacity-40"
                    >
                      {testingPollinations ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Test'}
                    </button>
                  </div>
                  {pollinationsTestMsg && (
                    <p className="font-mono text-[10px] text-paper-accent">{pollinationsTestMsg}</p>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* Storage & Cached Artwork */}
          <section className="space-y-2.5 border-t border-paper-hairline pt-5">
            <div className="flex items-center gap-2">
              <HardDrive className="h-3.5 w-3.5 text-paper-accent" />
              <h3 className="font-mono text-[10px] uppercase tracking-[0.18em] text-paper-muted">
                Offline Storage
              </h3>
            </div>
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-paper-hairline bg-paper-surface/50 px-3.5 py-3">
              <div className="min-w-0">
                <p className="text-xs font-medium text-paper-ink">
                  {cacheStats.portraitCount} cached character{' '}
                  {cacheStats.portraitCount === 1 ? 'portrait' : 'portraits'}
                </p>
                <p className="font-mono text-[10px] text-paper-muted">
                  {(cacheStats.totalBytes / (1024 * 1024)).toFixed(2)} MB · Safe to clear anytime
                </p>
              </div>
              <button
                type="button"
                disabled={clearingCache || cacheStats.portraitCount === 0}
                onClick={() => void handleClearArtworkCache()}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-paper-hairline px-3 py-1.5 text-xs text-paper-muted transition hover:border-paper-accent hover:text-paper-ink disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{clearingCache ? 'Clearing...' : 'Clear'}</span>
              </button>
            </div>
            {cacheStatus && (
              <p className="font-mono text-[10px] text-paper-accent">{cacheStatus}</p>
            )}
          </section>

          {/* Linked Folder */}
          {linkedFolderName && (
            <section className="space-y-2.5 border-t border-paper-hairline pt-5">
              <h3 className="font-mono text-[10px] uppercase tracking-[0.18em] text-paper-muted">
                Linked Local Folder
              </h3>
              <div className="flex items-center justify-between rounded-2xl border border-paper-hairline bg-paper-surface/50 px-3.5 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-paper-ink">{linkedFolderName}</p>
                  <p className="font-mono text-[10px] text-paper-muted">Read-only IndexedDB handle</p>
                </div>
                <button
                  type="button"
                  onClick={() => void onUnlinkFolder()}
                  className="inline-flex items-center gap-1.5 rounded-full border border-paper-hairline px-3 py-1.5 text-xs text-paper-muted transition hover:border-red-400 hover:text-red-500"
                >
                  <FolderX className="h-3.5 w-3.5" />
                  <span>Unlink</span>
                </button>
              </div>
            </section>
          )}

          {/* Backup & Restore */}
          <section className="space-y-2.5 border-t border-paper-hairline pt-5">
            <h3 className="font-mono text-[10px] uppercase tracking-[0.18em] text-paper-muted">
              Backup &amp; Restore Notes
            </h3>
            <p className="text-xs leading-relaxed text-paper-muted">
              Export your highlights, saved vocabulary, and pinned Story Board frames to a portable JSON file, or restore a previous backup.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void handleExportBackup()}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-paper-hairline bg-paper-surface/60 px-3 py-2 text-xs font-medium text-paper-ink transition hover:border-paper-accent"
              >
                <Download className="h-3.5 w-3.5 text-paper-accent" />
                <span>Export JSON</span>
              </button>
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-paper-hairline bg-paper-surface/60 px-3 py-2 text-xs font-medium text-paper-ink transition hover:border-paper-accent"
              >
                <Upload className="h-3.5 w-3.5 text-paper-accent" />
                <span>Import JSON</span>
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
              <p className="font-mono text-[10px] text-paper-accent">{backupStatus}</p>
            )}
          </section>

          {/* Offline & Privacy guarantee */}
          <section className="rounded-2xl border border-paper-hairline bg-paper-surface/40 p-4">
            <div className="flex items-center gap-2 text-xs font-medium text-paper-ink">
              <ShieldCheck className="h-4 w-4 text-paper-accent" />
              <span>Zero-Backend Offline Architecture</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-paper-muted">
              Your EPUBs, PDFs, highlights, saved vocabulary, and pinned Story Board frames remain inside this browser&apos;s IndexedDB storage. Shared files from Android arrive offline via the Service Worker.
            </p>
          </section>
        </div>
      </motion.aside>
    </div>
  );
}
