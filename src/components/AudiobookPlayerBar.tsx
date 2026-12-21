import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ChevronLeft,
  ChevronRight,
  Headphones,
  Loader2,
  LocateFixed,
  Music2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  splitChapterIntoNarratableBlocks,
  type NarratorGender,
} from '../services/audiobookService';
import {
  CloudNarrationCache,
  CloudNarrationError,
  createSilentWavUrl,
  defaultCloudVoice,
  listAvailableCloudProviders,
  listCloudVoices,
  type CloudNarratorKeys,
  type CloudVoiceProvider,
} from '../services/cloudNarratorService';
import {
  detectSceneMood,
  DualDeckMoodPlayer,
  inferBookBaselineMood,
  STORY_MOOD_LIST,
  STORY_MOODS,
} from '../services/moodMusicService';
import type { ChapterTextSlice } from '../services/storyBibleService';
import type { AudiobookPreferences, BookWorldBible, PromptProvider, StoryMood } from '../types';

export interface AudiobookStartTarget {
  chapterArrayIdx: number;
  blockIdx: number;
  autoPlay?: boolean;
  nonce: number;
}

interface AudiobookPlayerBarProps {
  bookTitle: string;
  bookAuthor: string;
  coverDataUrl: string | null;
  chapters: ChapterTextSlice[];
  currentChapter: number;
  world: BookWorldBible | null;
  pollinationsApiKey: string;
  promptProvider: PromptProvider;
  promptApiKey: string;
  initialPrefs?: AudiobookPreferences;
  startTarget?: AudiobookStartTarget | null;
  onRequestSyncToPage?: () => { chapterArrayIdx: number; blockIdx: number } | null;
  onActiveBlockChange?: (
    info: { chapterIndex: number; blockIdx: number; text: string; isPlaying: boolean } | null,
  ) => void;
  onSavePrefs?: (patch: Partial<AudiobookPreferences>) => void;
  onOpenSettings?: () => void;
  onClose: () => void;
}

const SPEED_OPTIONS = [0.8, 0.9, 1.0, 1.15, 1.3, 1.5];
export const NARRATION_BLOCK_CHARS = 1100;
const PREFETCH_AHEAD = 1;

export function AudiobookPlayerBar({
  bookTitle,
  bookAuthor,
  coverDataUrl,
  chapters,
  currentChapter,
  world,
  pollinationsApiKey,
  promptProvider,
  promptApiKey,
  initialPrefs,
  startTarget,
  onRequestSyncToPage,
  onActiveBlockChange,
  onSavePrefs,
  onOpenSettings,
  onClose,
}: AudiobookPlayerBarProps) {
  const cloudKeys: CloudNarratorKeys = useMemo(
    () => ({ pollinationsApiKey, promptProvider, promptApiKey }),
    [pollinationsApiKey, promptProvider, promptApiKey],
  );
  const availableProviders = useMemo(() => listAvailableCloudProviders(cloudKeys), [cloudKeys]);
  const [activeProvider, setActiveProvider] = useState<CloudVoiceProvider | null>(
    availableProviders[0] ?? null,
  );

  // Resolve initial chapter index cleanly by matching spine index rather than raw array offset
  const initialChapterArrayIdx = useMemo(() => {
    if (startTarget && chapters[startTarget.chapterArrayIdx]) {
      return startTarget.chapterArrayIdx;
    }
    const bySpine = chapters.findIndex((c) => c.index === currentChapter);
    if (bySpine >= 0) return bySpine;
    return Math.max(0, Math.min(chapters.length - 1, currentChapter));
  }, [chapters, currentChapter, startTarget]);

  const [chapterIdx, setChapterIdx] = useState(initialChapterArrayIdx);
  const [blockIdx, setBlockIdx] = useState(startTarget?.blockIdx ?? 0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [showMixer, setShowMixer] = useState(false);

  const baselineMood = useMemo(
    () => inferBookBaselineMood(world, bookTitle, chapters[initialChapterArrayIdx]?.text ?? ''),
    [world, bookTitle, chapters, initialChapterArrayIdx],
  );

  const [musicMode, setMusicMode] = useState<'auto' | 'off' | StoryMood>(initialPrefs?.musicMode ?? 'auto');
  const [activeMood, setActiveMood] = useState<StoryMood>(
    initialPrefs?.musicMode && initialPrefs.musicMode !== 'auto' && initialPrefs.musicMode !== 'off'
      ? initialPrefs.musicMode
      : baselineMood,
  );
  const [musicVolume, setMusicVolume] = useState(initialPrefs?.musicVolume ?? 0.35);
  const [rate, setRate] = useState(initialPrefs?.rate ?? 1.0);
  const [narratorGender, setNarratorGender] = useState<NarratorGender>(initialPrefs?.gender ?? 'female');
  const [cloudVoiceId, setCloudVoiceId] = useState<string>(() => {
    const prov = availableProviders[0];
    if (!prov) return '';
    if (
      initialPrefs?.cloudVoiceId &&
      listCloudVoices(prov).some((v) => v.id === initialPrefs.cloudVoiceId)
    ) {
      return initialPrefs.cloudVoiceId;
    }
    return defaultCloudVoice(prov, initialPrefs?.gender ?? 'female').id;
  });
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const playerRef = useRef<DualDeckMoodPlayer | null>(null);
  const sessionTokenRef = useRef(0);
  const pauseTimerRef = useRef<number | null>(null);
  const isPlayingRef = useRef(false);
  const rateRef = useRef(rate);
  const genderRef = useRef<NarratorGender>(narratorGender);
  const musicModeRef = useRef(musicMode);
  const baselineMoodRef = useRef(baselineMood);
  const providerRef = useRef<CloudVoiceProvider | null>(activeProvider);
  const availableProvidersRef = useRef<CloudVoiceProvider[]>(availableProviders);
  const cloudVoiceRef = useRef(cloudVoiceId);
  const cloudKeysRef = useRef(cloudKeys);
  const narratorAudioRef = useRef<HTMLAudioElement | null>(null);
  const narratorUrlRef = useRef<string | null>(null);
  const silentUrlRef = useRef<string | null>(null);
  const cacheRef = useRef(new CloudNarrationCache(16));
  const lastHandledNonceRef = useRef<number | null>(null);

  rateRef.current = rate;
  genderRef.current = narratorGender;
  musicModeRef.current = musicMode;
  baselineMoodRef.current = baselineMood;
  providerRef.current = activeProvider;
  availableProvidersRef.current = availableProviders;
  cloudVoiceRef.current = cloudVoiceId;
  cloudKeysRef.current = cloudKeys;

  // Keep activeProvider and cloudVoiceId valid if keys change in Settings
  useEffect(() => {
    if (availableProviders.length === 0) {
      setActiveProvider(null);
      setCloudVoiceId('');
      return;
    }
    const nextProv =
      activeProvider && availableProviders.includes(activeProvider)
        ? activeProvider
        : availableProviders[0];
    if (nextProv !== activeProvider) {
      setActiveProvider(nextProv);
      providerRef.current = nextProv;
    }
    setCloudVoiceId((prev) =>
      listCloudVoices(nextProv).some((v) => v.id === prev)
        ? prev
        : defaultCloudVoice(nextProv, genderRef.current).id,
    );
  }, [availableProviders, activeProvider]);

  const activeChapter = chapters[chapterIdx] ?? null;
  const blocks = useMemo(
    () => (activeChapter ? splitChapterIntoNarratableBlocks(activeChapter.text, NARRATION_BLOCK_CHARS) : []),
    [activeChapter],
  );
  const currentBlockText = blocks[blockIdx] ?? '';
  const progressPct =
    blocks.length <= 1 ? 0 : Math.round((blockIdx / (blocks.length - 1)) * 100);

  // Emit active spoken block for read-along highlighting in the reader
  useEffect(() => {
    if (!onActiveBlockChange) return;
    if (!activeChapter || !currentBlockText) {
      onActiveBlockChange(null);
      return;
    }
    onActiveBlockChange({
      chapterIndex: activeChapter.index,
      blockIdx,
      text: currentBlockText,
      isPlaying,
    });
  }, [activeChapter, blockIdx, currentBlockText, isPlaying, onActiveBlockChange]);

  useEffect(() => {
    return () => {
      onActiveBlockChange?.(null);
    };
  }, [onActiveBlockChange]);

  // Keep baseline mood synced if World Bible arrives after opening player
  useEffect(() => {
    if (musicMode === 'auto' && !isPlaying) {
      setActiveMood(baselineMood);
    }
  }, [baselineMood, musicMode, isPlaying]);

  // Initialize DualDeckMoodPlayer & Studio HTMLAudioElement once and dispose cleanly on unmount
  useEffect(() => {
    const player = new DualDeckMoodPlayer({ cooldownMs: 45_000, crossfadeMs: 3_200 });
    player.setMasterVolume(musicVolume * 0.65);
    playerRef.current = player;

    const narratorAudio = new Audio();
    narratorAudio.preload = 'auto';
    narratorAudioRef.current = narratorAudio;
    silentUrlRef.current = createSilentWavUrl();
    const cache = cacheRef.current;

    return () => {
      sessionTokenRef.current += 1;
      if (pauseTimerRef.current !== null) {
        window.clearTimeout(pauseTimerRef.current);
      }
      narratorAudio.onended = null;
      narratorAudio.onerror = null;
      narratorAudio.pause();
      narratorAudio.removeAttribute('src');
      narratorAudio.load();
      narratorAudioRef.current = null;
      if (narratorUrlRef.current) URL.revokeObjectURL(narratorUrlRef.current);
      if (silentUrlRef.current) URL.revokeObjectURL(silentUrlRef.current);
      narratorUrlRef.current = null;
      silentUrlRef.current = null;
      cache.clear();
      player.dispose();
      playerRef.current = null;
      if ('mediaSession' in navigator) {
        navigator.mediaSession.playbackState = 'none';
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync music volume slider to DualDeckMoodPlayer
  useEffect(() => {
    playerRef.current?.setMasterVolume(musicVolume * 0.65);
  }, [musicVolume]);

  const stopSpeechOnly = useCallback(() => {
    sessionTokenRef.current += 1;
    if (pauseTimerRef.current !== null) {
      window.clearTimeout(pauseTimerRef.current);
      pauseTimerRef.current = null;
    }
    const narratorAudio = narratorAudioRef.current;
    if (narratorAudio) {
      narratorAudio.onended = null;
      narratorAudio.onerror = null;
      narratorAudio.pause();
    }
    setIsBuffering(false);
  }, []);

  /** Prefetch the next Studio voice clips so sentences flow smoothly. */
  const prefetchAhead = useCallback(
    (provider: CloudVoiceProvider, voiceId: string, chIdx: number, blkIdx: number) => {
      let ch = chIdx;
      let blk = blkIdx;
      let chBlocks = splitChapterIntoNarratableBlocks(chapters[ch]?.text ?? '', NARRATION_BLOCK_CHARS);
      for (let n = 0; n < PREFETCH_AHEAD; n++) {
        blk += 1;
        if (blk >= chBlocks.length) {
          ch += 1;
          blk = 0;
          if (!chapters[ch]) return;
          chBlocks = splitChapterIntoNarratableBlocks(chapters[ch].text, NARRATION_BLOCK_CHARS);
        }
        const text = chBlocks[blk];
        if (text) {
          cacheRef.current.get(provider, voiceId, text, cloudKeysRef.current).catch(() => {});
        }
      }
    },
    [chapters],
  );

  const speakFrom = useCallback(
    (targetChIdx: number, targetBlkIdx: number, forceMusicStart = false) => {
      const ch = chapters[targetChIdx];
      if (!ch) {
        isPlayingRef.current = false;
        setIsPlaying(false);
        playerRef.current?.pause();
        return;
      }

      const chBlocks = splitChapterIntoNarratableBlocks(ch.text, NARRATION_BLOCK_CHARS);
      if (chBlocks.length === 0) {
        if (targetChIdx + 1 < chapters.length) {
          setChapterIdx(targetChIdx + 1);
          setBlockIdx(0);
          speakFrom(targetChIdx + 1, 0, forceMusicStart);
        } else {
          isPlayingRef.current = false;
          setIsPlaying(false);
          playerRef.current?.pause();
        }
        return;
      }

      const clampedBlk = Math.max(0, Math.min(chBlocks.length - 1, targetBlkIdx));
      const text = chBlocks[clampedBlk];

      setChapterIdx(targetChIdx);
      setBlockIdx(clampedBlk);
      setStatusMessage(null);

      // Update vibe-matched background music
      const mode = musicModeRef.current;
      if (mode === 'off') {
        playerRef.current?.pause();
      } else {
        const desiredMood =
          mode === 'auto' ? detectSceneMood(text, baselineMoodRef.current).mood : mode;
        void playerRef.current
          ?.playMood(desiredMood, { force: forceMusicStart || mode !== 'auto' })
          .then((switched) => {
            if (switched || forceMusicStart || mode !== 'auto') {
              setActiveMood(desiredMood);
            }
          });
      }

      const primaryProvider = providerRef.current ?? availableProvidersRef.current[0] ?? null;
      const narratorAudio = narratorAudioRef.current;
      if (!primaryProvider || !narratorAudio) {
        isPlayingRef.current = false;
        setIsPlaying(false);
        setStatusMessage('Add a free Pollinations or Gemini key in Settings to enable Studio voices.');
        return;
      }

      stopSpeechOnly();
      const token = sessionTokenRef.current;
      setIsBuffering(true);

      const goNext = () => {
        if (clampedBlk + 1 < chBlocks.length) {
          speakFrom(targetChIdx, clampedBlk + 1, false);
        } else if (targetChIdx + 1 < chapters.length) {
          speakFrom(targetChIdx + 1, 0, false);
        } else {
          isPlayingRef.current = false;
          setIsPlaying(false);
          playerRef.current?.pause();
        }
      };

      // Build Studio-only failover order (never falls back to phone speechSynthesis)
      const providerOrder: CloudVoiceProvider[] = [
        primaryProvider,
        ...availableProvidersRef.current.filter((p) => p !== primaryProvider),
      ];

      const tryProviders = async (): Promise<{ blob: Blob; provider: CloudVoiceProvider; voiceId: string }> => {
        let lastErr: unknown = null;
        for (const prov of providerOrder) {
          const voiceId =
            prov === primaryProvider &&
            cloudVoiceRef.current &&
            listCloudVoices(prov).some((v) => v.id === cloudVoiceRef.current)
              ? cloudVoiceRef.current
              : defaultCloudVoice(prov, genderRef.current).id;
          try {
            const blob = await cacheRef.current.get(prov, voiceId, text, cloudKeysRef.current);
            return { blob, provider: prov, voiceId };
          } catch (err) {
            // Brief polite backoff once on 429 rate-limit before failing over or pausing
            if (err instanceof CloudNarrationError && err.status === 429 && sessionTokenRef.current === token) {
              setStatusMessage('Cooling down briefly for Studio voice limit...');
              await new Promise((r) => window.setTimeout(r, 4000));
              if (sessionTokenRef.current !== token) throw err;
              try {
                const retryBlob = await cacheRef.current.get(prov, voiceId, text, cloudKeysRef.current);
                setStatusMessage(null);
                return { blob: retryBlob, provider: prov, voiceId };
              } catch (retryErr) {
                lastErr = retryErr;
                continue;
              }
            }
            lastErr = err;
          }
        }
        throw lastErr ?? new CloudNarrationError('Studio voice could not load.', null);
      };

      void tryProviders()
        .then(async ({ blob, provider: usedProvider, voiceId: usedVoice }) => {
          if (sessionTokenRef.current !== token || !isPlayingRef.current) return;

          if (usedProvider !== providerRef.current) {
            setActiveProvider(usedProvider);
            providerRef.current = usedProvider;
            setCloudVoiceId(usedVoice);
            cloudVoiceRef.current = usedVoice;
          }

          prefetchAhead(usedProvider, usedVoice, targetChIdx, clampedBlk);

          if (narratorUrlRef.current) URL.revokeObjectURL(narratorUrlRef.current);
          const url = URL.createObjectURL(blob);
          narratorUrlRef.current = url;
          narratorAudio.src = url;
          narratorAudio.playbackRate = rateRef.current;

          narratorAudio.onended = () => {
            if (sessionTokenRef.current !== token || !isPlayingRef.current) return;
            playerRef.current?.setDucked(false);
            pauseTimerRef.current = window.setTimeout(() => {
              if (sessionTokenRef.current !== token || !isPlayingRef.current) return;
              goNext();
            }, 220);
          };

          // Never auto-skip on error (prevents runaway jump to 100%)
          narratorAudio.onerror = () => {
            if (sessionTokenRef.current !== token) return;
            isPlayingRef.current = false;
            setIsPlaying(false);
            setIsBuffering(false);
            playerRef.current?.setDucked(false);
            setStatusMessage('Studio audio paused. Tap Listen to retry.');
          };

          await narratorAudio.play();
          if (sessionTokenRef.current !== token) return;
          setIsBuffering(false);
          playerRef.current?.setDucked(true);
        })
        .catch((err: unknown) => {
          if (sessionTokenRef.current !== token) return;
          isPlayingRef.current = false;
          setIsPlaying(false);
          setIsBuffering(false);
          playerRef.current?.setDucked(false);
          const detail = err instanceof Error ? err.message : 'Studio voice request failed.';
          const status = err instanceof CloudNarrationError ? err.status : null;
          if (status === 401 || status === 403) {
            setStatusMessage('Studio voice key was rejected. Check your Pollinations or Gemini key in Settings.');
          } else if (status === 402 || status === 429) {
            setStatusMessage('Studio voice provider is rate-limited right now. Wait a few seconds and tap Listen.');
          } else {
            setStatusMessage(`Studio voice error: ${detail}`);
          }
        });
    },
    [chapters, stopSpeechOnly, prefetchAhead],
  );

  // React to explicit "Listen from here" or page-sync targets from ReaderView
  useEffect(() => {
    if (!startTarget || lastHandledNonceRef.current === startTarget.nonce) return;
    if (!chapters[startTarget.chapterArrayIdx]) return;
    lastHandledNonceRef.current = startTarget.nonce;

    setChapterIdx(startTarget.chapterArrayIdx);
    setBlockIdx(startTarget.blockIdx);
    setStatusMessage(null);

    if (startTarget.autoPlay) {
      isPlayingRef.current = true;
      setIsPlaying(true);
      const narratorAudio = narratorAudioRef.current;
      if (narratorAudio && silentUrlRef.current) {
        narratorAudio.src = silentUrlRef.current;
        void narratorAudio.play().catch(() => {});
      }
      speakFrom(startTarget.chapterArrayIdx, startTarget.blockIdx, true);
    }
  }, [startTarget, chapters, speakFrom]);

  const handleTogglePlay = useCallback(() => {
    if (chapters.length === 0) return;

    if (isPlayingRef.current) {
      isPlayingRef.current = false;
      setIsPlaying(false);
      stopSpeechOnly();
      playerRef.current?.pause();
      if ('mediaSession' in navigator) {
        navigator.mediaSession.playbackState = 'paused';
      }
      return;
    }

    if (availableProvidersRef.current.length === 0) {
      setStatusMessage('Add a free Pollinations or Gemini key in Settings to use Studio voices.');
      return;
    }

    isPlayingRef.current = true;
    setIsPlaying(true);

    // Unlock the narrator <audio> element inside the tap so later async plays work on iOS/Android
    const narratorAudio = narratorAudioRef.current;
    if (narratorAudio && silentUrlRef.current) {
      narratorAudio.src = silentUrlRef.current;
      void narratorAudio.play().catch(() => {});
    }

    // Unlock music audio element directly inside the click gesture
    const initialMood =
      musicModeRef.current === 'auto'
        ? detectSceneMood(currentBlockText, baselineMoodRef.current).mood
        : musicModeRef.current === 'off'
          ? null
          : musicModeRef.current;

    if (initialMood) {
      setActiveMood(initialMood);
      void playerRef.current?.playMood(initialMood, { force: true });
    }

    if ('mediaSession' in navigator) {
      navigator.mediaSession.playbackState = 'playing';
    }

    speakFrom(chapterIdx, blockIdx, true);
  }, [chapters.length, currentBlockText, chapterIdx, blockIdx, speakFrom, stopSpeechOnly]);

  const handleSkip = useCallback(
    (delta: number) => {
      if (chapters.length === 0) return;
      let nextCh = chapterIdx;
      let nextBlk = blockIdx + delta;

      if (nextBlk < 0) {
        if (nextCh > 0) {
          nextCh -= 1;
          const prevBlocks = splitChapterIntoNarratableBlocks(chapters[nextCh].text, NARRATION_BLOCK_CHARS);
          nextBlk = Math.max(0, prevBlocks.length - 1);
        } else {
          nextBlk = 0;
        }
      } else if (nextBlk >= blocks.length) {
        if (nextCh + 1 < chapters.length) {
          nextCh += 1;
          nextBlk = 0;
        } else {
          nextBlk = Math.max(0, blocks.length - 1);
        }
      }

      setChapterIdx(nextCh);
      setBlockIdx(nextBlk);
      if (isPlayingRef.current) {
        speakFrom(nextCh, nextBlk, false);
      }
    },
    [chapters, chapterIdx, blockIdx, blocks.length, speakFrom],
  );

  const handleScrubBlock = useCallback(
    (nextBlk: number) => {
      const clamped = Math.max(0, Math.min(Math.max(0, blocks.length - 1), nextBlk));
      setBlockIdx(clamped);
      if (isPlayingRef.current) {
        speakFrom(chapterIdx, clamped, false);
      }
    },
    [blocks.length, chapterIdx, speakFrom],
  );

  const handleSyncToPage = useCallback(() => {
    const loc = onRequestSyncToPage?.();
    if (!loc) return;
    setChapterIdx(loc.chapterArrayIdx);
    setBlockIdx(loc.blockIdx);
    setStatusMessage(null);
    if (isPlayingRef.current) {
      speakFrom(loc.chapterArrayIdx, loc.blockIdx, false);
    }
  }, [onRequestSyncToPage, speakFrom]);

  const handleJumpChapter = useCallback(
    (delta: number) => {
      const nextCh = Math.max(0, Math.min(chapters.length - 1, chapterIdx + delta));
      setChapterIdx(nextCh);
      setBlockIdx(0);
      if (isPlayingRef.current) {
        speakFrom(nextCh, 0, false);
      }
    },
    [chapters.length, chapterIdx, speakFrom],
  );

  const handleSelectMusicMode = useCallback(
    (nextMode: 'auto' | 'off' | StoryMood) => {
      setMusicMode(nextMode);
      musicModeRef.current = nextMode;
      onSavePrefs?.({ musicMode: nextMode });

      if (nextMode === 'off') {
        playerRef.current?.pause();
        return;
      }

      const moodToPlay: StoryMood =
        nextMode === 'auto'
          ? detectSceneMood(currentBlockText, baselineMoodRef.current).mood
          : nextMode;
      setActiveMood(moodToPlay);
      if (isPlayingRef.current) {
        void playerRef.current?.playMood(moodToPlay, { force: true });
      }
    },
    [currentBlockText, onSavePrefs],
  );

  const handleRateChange = useCallback(
    (nextRate: number) => {
      setRate(nextRate);
      rateRef.current = nextRate;
      onSavePrefs?.({ rate: nextRate });
      if (narratorAudioRef.current) {
        narratorAudioRef.current.playbackRate = nextRate;
      }
    },
    [onSavePrefs],
  );

  const handleGenderChange = useCallback(
    (nextGender: NarratorGender) => {
      setNarratorGender(nextGender);
      genderRef.current = nextGender;
      const prov = providerRef.current;
      let nextCloud = cloudVoiceRef.current;
      if (prov) {
        nextCloud = defaultCloudVoice(prov, nextGender).id;
        setCloudVoiceId(nextCloud);
        cloudVoiceRef.current = nextCloud;
      }
      onSavePrefs?.({ gender: nextGender, cloudVoiceId: nextCloud });
      if (isPlayingRef.current) {
        speakFrom(chapterIdx, blockIdx, false);
      }
    },
    [chapterIdx, blockIdx, speakFrom, onSavePrefs],
  );

  const handleVoiceChange = useCallback(
    (voiceKey: string) => {
      setCloudVoiceId(voiceKey);
      cloudVoiceRef.current = voiceKey;
      onSavePrefs?.({ cloudVoiceId: voiceKey });
      if (isPlayingRef.current) {
        speakFrom(chapterIdx, blockIdx, false);
      }
    },
    [chapterIdx, blockIdx, speakFrom, onSavePrefs],
  );

  const handleSwitchProvider = useCallback(
    (nextProv: CloudVoiceProvider) => {
      setActiveProvider(nextProv);
      providerRef.current = nextProv;
      const nextVoice = defaultCloudVoice(nextProv, genderRef.current).id;
      setCloudVoiceId(nextVoice);
      cloudVoiceRef.current = nextVoice;
      onSavePrefs?.({ cloudVoiceId: nextVoice });
      if (isPlayingRef.current) {
        speakFrom(chapterIdx, blockIdx, false);
      }
    },
    [chapterIdx, blockIdx, speakFrom, onSavePrefs],
  );

  const cloudVoiceOptions = useMemo(
    () => (activeProvider ? listCloudVoices(activeProvider, narratorGender) : []),
    [activeProvider, narratorGender],
  );

  // Wire OS lock-screen & headphone controls via Media Session API
  useEffect(() => {
    if (!('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return;
    const chLabel = activeChapter?.title || `Chapter ${chapterIdx + 1}`;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: `${bookTitle} · ${chLabel}`,
      artist: bookAuthor || 'FrameRead',
      album: `Story Audio · ${STORY_MOODS[activeMood].label}`,
      artwork: coverDataUrl ? [{ src: coverDataUrl, sizes: '256x256', type: 'image/jpeg' }] : [],
    });

    try {
      navigator.mediaSession.setActionHandler('play', () => {
        if (!isPlayingRef.current) handleTogglePlay();
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        if (isPlayingRef.current) handleTogglePlay();
      });
      navigator.mediaSession.setActionHandler('previoustrack', () => handleSkip(-1));
      navigator.mediaSession.setActionHandler('nexttrack', () => handleSkip(1));
      navigator.mediaSession.setActionHandler('stop', () => {
        isPlayingRef.current = false;
        setIsPlaying(false);
        stopSpeechOnly();
        playerRef.current?.stop();
      });
    } catch {
      // Some mobile browsers only support a subset of MediaSession actions
    }
  }, [bookTitle, bookAuthor, coverDataUrl, activeChapter?.title, chapterIdx, activeMood, handleTogglePlay, handleSkip, stopSpeechOnly]);

  const moodMeta = STORY_MOODS[activeMood];

  return (
    <motion.div
      initial={{ y: 120, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      exit={{ y: 120, opacity: 0 }}
      transition={{ type: 'spring', stiffness: 320, damping: 30 }}
      className="fixed inset-x-0 bottom-0 z-40 mx-auto w-full max-w-2xl px-2.5 pb-2.5 pb-safe sm:px-4"
    >
      {/* Expanded Vibe & Studio Voice Mixer Drawer */}
      <AnimatePresence>
        {showMixer && (
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.98 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className="glass-surface mb-2 max-h-[60dvh] overflow-y-auto rounded-3xl border border-paper-hairline p-4 text-paper-ink shadow-popover"
          >
            {/* Mood selector */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Music2 className="h-3.5 w-3.5 text-paper-accent" />
                <p className="font-mono text-[11px] uppercase tracking-wider text-paper-accent">
                  Story Soundtrack Vibe
                </p>
              </div>
              <span className="font-mono text-[11px] text-paper-muted">
                {musicMode === 'off'
                  ? 'Music muted'
                  : musicMode === 'auto'
                    ? `Auto · ${moodMeta.label}`
                    : `Locked · ${moodMeta.label}`}
              </span>
            </div>

            <div className="mt-2.5 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => handleSelectMusicMode('auto')}
                className={`min-h-[34px] rounded-full px-3.5 py-1 text-xs font-medium transition ${
                  musicMode === 'auto'
                    ? 'bg-paper-accent font-semibold text-paper-accentInk'
                    : 'border border-paper-hairline bg-paper-surface/60 text-paper-muted hover:border-paper-accent hover:text-paper-ink'
                }`}
              >
                Auto (Story)
              </button>
              <button
                type="button"
                onClick={() => handleSelectMusicMode('off')}
                className={`min-h-[34px] rounded-full px-3.5 py-1 text-xs font-medium transition ${
                  musicMode === 'off'
                    ? 'bg-paper-ink text-paper-bg'
                    : 'border border-paper-hairline bg-paper-surface/60 text-paper-muted hover:border-paper-accent hover:text-paper-ink'
                }`}
              >
                Off
              </button>
              {STORY_MOOD_LIST.map((m) => {
                const selected = musicMode === m.id;
                const activeInAuto = musicMode === 'auto' && activeMood === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handleSelectMusicMode(m.id)}
                    className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-medium transition ${
                      selected
                        ? 'bg-paper-ink text-paper-bg'
                        : activeInAuto
                          ? 'border border-paper-accent/60 bg-paper-accentSoft text-paper-accent'
                          : 'border border-paper-hairline bg-paper-surface/60 text-paper-muted hover:border-paper-accent hover:text-paper-ink'
                    }`}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: m.accentHex }}
                    />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>

            {musicMode !== 'off' && (
              <p className="mt-2 text-xs text-paper-muted">{moodMeta.description}</p>
            )}

            {/* Music Volume */}
            <div className="mt-3.5 flex items-center gap-3 border-t border-paper-hairline pt-3">
              <button
                type="button"
                onClick={() => setMusicVolume((v) => (v > 0 ? 0 : 0.35))}
                aria-label="Toggle music mute"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full text-paper-muted hover:bg-paper-surface hover:text-paper-ink"
              >
                {musicVolume === 0 || musicMode === 'off' ? (
                  <VolumeX className="h-4 w-4" />
                ) : (
                  <Volume2 className="h-4 w-4 text-paper-accent" />
                )}
              </button>
              <span className="w-12 font-mono text-[11px] uppercase tracking-wider text-paper-muted">
                Music
              </span>
              <input
                type="range"
                min={0}
                max={100}
                value={musicMode === 'off' ? 0 : Math.round(musicVolume * 100)}
                onChange={(e) => {
                  const pct = Number(e.target.value) / 100;
                  setMusicVolume(pct);
                  onSavePrefs?.({ musicVolume: pct });
                  if (pct > 0 && musicMode === 'off') handleSelectMusicMode('auto');
                }}
                aria-label="Background music volume"
                className="fr-slider flex-1"
              />
              <span className="w-10 text-right font-mono text-xs tabular-nums text-paper-muted">
                {musicMode === 'off' ? '0%' : `${Math.round(musicVolume * 100)}%`}
              </span>
            </div>

            {/* Narration Speed */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-paper-hairline pt-3">
              <span className="font-mono text-[11px] uppercase tracking-wider text-paper-muted">
                Speed
              </span>
              <div className="flex flex-wrap gap-1.5">
                {SPEED_OPTIONS.map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => handleRateChange(sp)}
                    className={`min-h-[32px] rounded-full px-3 py-0.5 font-mono text-[11px] tabular-nums transition ${
                      rate === sp
                        ? 'bg-paper-accent font-semibold text-paper-accentInk'
                        : 'border border-paper-hairline text-paper-muted hover:text-paper-ink'
                    }`}
                  >
                    {sp}x
                  </button>
                ))}
              </div>
            </div>

            {/* Studio Provider Switcher */}
            {availableProviders.length > 1 && (
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-paper-hairline pt-3">
                <span className="font-mono text-[11px] uppercase tracking-wider text-paper-muted">
                  Voice Engine
                </span>
                <div className="inline-flex rounded-full border border-paper-hairline bg-paper-surface/60 p-0.5">
                  {availableProviders.map((prov) => (
                    <button
                      key={prov}
                      type="button"
                      onClick={() => handleSwitchProvider(prov)}
                      className={`min-h-[32px] rounded-full px-3.5 py-1 text-xs font-medium capitalize transition ${
                        activeProvider === prov
                          ? 'bg-paper-accent font-semibold text-paper-accentInk'
                          : 'text-paper-muted hover:text-paper-ink'
                      }`}
                    >
                      {prov}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Narrator Gender */}
            <div className="mt-3 flex items-center justify-between gap-2 border-t border-paper-hairline pt-3">
              <span className="font-mono text-[11px] uppercase tracking-wider text-paper-muted">
                Narrator
              </span>
              <div className="inline-flex rounded-full border border-paper-hairline bg-paper-surface/60 p-0.5">
                {(['female', 'male'] as NarratorGender[]).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => handleGenderChange(g)}
                    className={`min-h-[32px] rounded-full px-3.5 py-1 text-xs font-medium capitalize transition ${
                      narratorGender === g
                        ? 'bg-paper-accent font-semibold text-paper-accentInk'
                        : 'text-paper-muted hover:text-paper-ink'
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </div>

            {/* Voice Selector + Chapter Jump */}
            <div className="mt-3 flex flex-col gap-2.5 border-t border-paper-hairline pt-3 sm:flex-row sm:items-center sm:justify-between">
              {cloudVoiceOptions.length > 0 ? (
                <label className="flex min-w-0 flex-1 items-center gap-2">
                  <span className="shrink-0 font-mono text-[11px] uppercase tracking-wider text-paper-muted">
                    Voice
                  </span>
                  <select
                    value={cloudVoiceId}
                    onChange={(e) => handleVoiceChange(e.target.value)}
                    className="min-h-[38px] min-w-0 flex-1 truncate rounded-xl border border-paper-hairline bg-paper-surface px-2.5 py-1.5 text-xs text-paper-ink outline-none focus:border-paper-accent"
                  >
                    {cloudVoiceOptions.map((v) => (
                      <option key={v.id} value={v.id} className="bg-paper-bg text-paper-ink">
                        {v.label}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <div className="flex flex-wrap items-center gap-2 text-xs text-paper-muted">
                  <span>Add a free Pollinations or Gemini key to enable narration.</span>
                  {onOpenSettings && (
                    <button
                      type="button"
                      onClick={onOpenSettings}
                      className="font-medium text-paper-accent underline underline-offset-4"
                    >
                      Open Settings
                    </button>
                  )}
                </div>
              )}

              {chapters.length > 1 && (
                <div className="flex shrink-0 items-center justify-end gap-1.5">
                  <button
                    type="button"
                    disabled={chapterIdx <= 0}
                    onClick={() => handleJumpChapter(-1)}
                    className="inline-flex min-h-[34px] items-center gap-0.5 rounded-full border border-paper-hairline px-3 py-1 font-mono text-[11px] text-paper-ink transition hover:border-paper-accent disabled:opacity-35"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    <span>Prev Ch</span>
                  </button>
                  <button
                    type="button"
                    disabled={chapterIdx >= chapters.length - 1}
                    onClick={() => handleJumpChapter(1)}
                    className="inline-flex min-h-[34px] items-center gap-0.5 rounded-full border border-paper-hairline px-3 py-1 font-mono text-[11px] text-paper-ink transition hover:border-paper-accent disabled:opacity-35"
                  >
                    <span>Next Ch</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Compact Story Audiobook Mini-Player Dock */}
      <div className="glass-surface overflow-hidden rounded-3xl border border-paper-hairline text-paper-ink shadow-popover">
        <div className="px-4 py-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <Headphones className="h-3.5 w-3.5 shrink-0 text-paper-accent" />
                <p className="truncate font-mono text-[11px] uppercase tracking-wider tabular-nums text-paper-muted">
                  {activeChapter
                    ? `${activeChapter.title} · ${progressPct}%`
                    : 'Loading chapters...'}
                </p>
                {onRequestSyncToPage && (
                  <button
                    type="button"
                    onClick={handleSyncToPage}
                    title="Jump narration to what is visible on screen"
                    className="inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-full border border-paper-accent/35 bg-paper-accentSoft px-2.5 py-0.5 font-mono text-[11px] text-paper-accent transition hover:opacity-90"
                  >
                    <LocateFixed className="h-3 w-3" />
                    <span>My spot</span>
                  </button>
                )}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                <p className="line-clamp-2 font-serif text-xs leading-relaxed text-paper-ink">
                  {chapters.length === 0
                    ? 'Preparing chapters for narration...'
                    : statusMessage || currentBlockText || 'Tap Listen or select any line in the book to start here.'}
                </p>
                {availableProviders.length === 0 && onOpenSettings && (
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="shrink-0 font-sans text-xs font-semibold text-paper-accent underline underline-offset-4"
                  >
                    Open Settings
                  </button>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close audiobook player"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-paper-muted transition hover:bg-paper-surface hover:text-paper-ink"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {blocks.length > 1 && (
            <div className="mt-2 flex items-center gap-2">
              <input
                type="range"
                min={0}
                max={blocks.length - 1}
                value={blockIdx}
                onChange={(e) => handleScrubBlock(Number(e.target.value))}
                aria-label="Chapter narration position"
                className="fr-slider w-full"
              />
            </div>
          )}

          <div className="mt-2 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowMixer((v) => !v)}
              className="inline-flex min-h-[36px] min-w-0 items-center gap-1.5 rounded-full border border-paper-hairline bg-paper-surface/70 px-3 py-1 text-xs text-paper-ink transition hover:border-paper-accent"
            >
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${isPlaying && musicMode !== 'off' ? 'animate-pulse' : ''}`}
                style={{ backgroundColor: musicMode === 'off' ? '#666' : moodMeta.accentHex }}
              />
              <span className="truncate font-mono text-[11px]">
                {musicMode === 'off'
                  ? 'Music Off'
                  : musicMode === 'auto'
                    ? `Auto · ${moodMeta.label}`
                    : moodMeta.label}
              </span>
            </button>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={chapters.length === 0}
                onClick={() => handleSkip(-1)}
                aria-label="Previous section"
                className="inline-flex h-10 w-10 items-center justify-center rounded-full text-paper-ink transition hover:bg-paper-surface disabled:opacity-35"
              >
                <SkipBack className="h-4 w-4" />
              </button>

              <button
                type="button"
                disabled={chapters.length === 0}
                onClick={handleTogglePlay}
                aria-label={isPlaying ? 'Pause story audio' : 'Play story audio'}
                className="inline-flex h-10 items-center gap-1.5 rounded-full bg-paper-accent px-4 text-xs font-semibold text-paper-accentInk shadow transition hover:opacity-90 disabled:opacity-40"
              >
                {chapters.length === 0 || (isPlaying && isBuffering) ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : isPlaying ? (
                  <Pause className="h-3.5 w-3.5 fill-current" />
                ) : (
                  <Play className="h-3.5 w-3.5 fill-current" />
                )}
                <span>{isPlaying ? 'Pause' : 'Listen'}</span>
              </button>

              <button
                type="button"
                disabled={chapters.length === 0}
                onClick={() => handleSkip(1)}
                aria-label="Next section"
                className="inline-flex h-10 w-10 items-center justify-center rounded-full text-paper-ink transition hover:bg-paper-surface disabled:opacity-35"
              >
                <SkipForward className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowMixer((v) => !v)}
              aria-label="Open soundtrack and voice mixer"
              className={`inline-flex h-10 w-10 items-center justify-center rounded-full border transition ${
                showMixer
                  ? 'border-paper-accent bg-paper-accentSoft text-paper-accent'
                  : 'border-paper-hairline text-paper-muted hover:text-paper-ink'
              }`}
            >
              <SlidersHorizontal className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </motion.div>
  );
}
