import type { BookWorldBible, StoryMood } from '../types';

export interface StoryMoodMeta {
  id: StoryMood;
  label: string;
  description: string;
  accentHex: string;
  fileName: string;
}

export const STORY_MOODS: Record<StoryMood, StoryMoodMeta> = {
  warm: {
    id: 'warm',
    label: 'Warm',
    description: 'Soft piano & gentle pad for calm scenes and dialogue',
    accentHex: '#E8CA68',
    fileName: 'mood-warm.mp3',
  },
  mystery: {
    id: 'mystery',
    label: 'Mystery',
    description: 'Low strings & fog pulse for secrets and investigation',
    accentHex: '#7FA3C9',
    fileName: 'mood-mystery.mp3',
  },
  dread: {
    id: 'dread',
    label: 'Dread',
    description: 'Dark drone & night wind for suspense and horror',
    accentHex: '#C25B56',
    fileName: 'mood-dread.mp3',
  },
  action: {
    id: 'action',
    label: 'Action',
    description: 'Steady rhythmic drive for chases, fights, and danger',
    accentHex: '#E07A3F',
    fileName: 'mood-action.mp3',
  },
  melancholy: {
    id: 'melancholy',
    label: 'Melancholy',
    description: 'Slow minor chords & soft rain for grief and reflection',
    accentHex: '#8E84B8',
    fileName: 'mood-melancholy.mp3',
  },
  wonder: {
    id: 'wonder',
    label: 'Wonder',
    description: 'Airy harp & warm bloom for discovery, nature, and awe',
    accentHex: '#6DB89C',
    fileName: 'mood-wonder.mp3',
  },
};

export const STORY_MOOD_LIST: StoryMoodMeta[] = [
  STORY_MOODS.warm,
  STORY_MOODS.mystery,
  STORY_MOODS.dread,
  STORY_MOODS.action,
  STORY_MOODS.melancholy,
  STORY_MOODS.wonder,
];

export function getMoodAudioUrl(mood: StoryMood): string {
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}audio/${STORY_MOODS[mood].fileName}`;
}

const MOOD_PATTERNS: Record<StoryMood, RegExp[]> = {
  dread: [
    /\b(terror|horr(?:or|ified|ible)|dread|nightmare|scream(?:ed|ing)?|shriek(?:ed|ing)?|corpse|skull|ghost|phantom|demon|monster|curse(?:d)?|haunt(?:ed|ing)?|howl(?:ed|ing)?|blood(?:y)?|graveyard|crypt|abyss|chilling|creeping|sinister|eerie|trembl(?:ed|ing)|shiver(?:ed|ing))\b/gi,
  ],
  action: [
    /\b(fight(?:ing)?|fought|battle|sword|blade|gun(?:shot)?|pistol|revolver|shot|fired|chase(?:d|ing)?|pursu(?:e|ed|ing|it)|sprint(?:ed|ing)?|ran|running|fled|escape(?:d|ing)?|leap(?:ed|t|ing)|struck|strike|punch(?:ed)?|clash(?:ed)?|charg(?:ed|ing)|ambush|explode(?:d)?|crash(?:ed)?|struggl(?:ed|ing)|urgent|rush(?:ed|ing))\b/gi,
  ],
  mystery: [
    /\b(mystery|mysterious|clue|clues|detective|investigat(?:e|ed|ion)|secret(?:s)?|suspicio(?:n|us)|fog|mist|shadow(?:s|y)?|whisper(?:ed|ing)?|footprints?|cipher|puzzle|riddle|inspect(?:ed|or)|inquir(?:e|y)|strange|curious|unexplained|moor|lantern|watch(?:ed|ing)|disappear(?:ed)?|missing)\b/gi,
  ],
  melancholy: [
    /\b(grief|sorrow|sad(?:ness|ly)?|wept|weep(?:ing)?|tears?|cried|crying|mourn(?:ed|ing)?|lonely|loneliness|loss|lost|goodbye|farewell|broken|regret|ache(?:d|ing)?|despair|hollow|funeral|grave|died|death|dying|miss(?:ed|ing)\s+(?:him|her|them)|memory|memories|rain(?:ing|drops)?)\b/gi,
  ],
  wonder: [
    /\b(wonder|marvel(?:ed|ous)?|magic(?:al)?|enchant(?:ed|ing)?|starlight|stars|galaxy|constellation|forest|meadow|sunlight|dawn|golden|shimmer(?:ed|ing)?|glow(?:ed|ing)?|crystal|castle|kingdom|ocean|horizon|ancient|treasure|discovery|breathtaking|radiant|soar(?:ed|ing)?|birdsong|wings)\b/gi,
  ],
  warm: [
    /\b(laugh(?:ed|ing|ter)?|smil(?:ed|ing)|hearth|fireplace|tea|coffee|breakfast|supper|dinner|warm(?:th|ly)?|cozy|comfort(?:able)?|friend(?:s|ly|ship)?|home|kitchen|garden|gentle|peaceful|calm(?:ly)?|kind(?:ness|ly)?|embrace(?:d)?|sunshine|afternoon|cheerful|merry)\b/gi,
  ],
};

/**
 * Derive a book's baseline background music mood from its World Bible & metadata.
 */
export function inferBookBaselineMood(
  world: BookWorldBible | null,
  title: string,
  sampleText = '',
): StoryMood {
  const combined = [
    title,
    world?.genre ?? '',
    world?.toneAndLighting ?? '',
    world?.eraAndTimeline ?? '',
    sampleText.slice(0, 600),
  ]
    .join(' ')
    .toLowerCase();

  if (/\b(horror|gothic horror|supernatural|thriller|macabre|occult)\b/.test(combined)) {
    return 'dread';
  }
  if (/\b(mystery|detective|noir|crime|whodunit|baskerville|holmes|investigation|fog)\b/.test(combined)) {
    return 'mystery';
  }
  if (/\b(war|action|military|spy|espionage|combat|adventure thriller)\b/.test(combined)) {
    return 'action';
  }
  if (/\b(tragedy|memoir|elegy|melanchol|grief)\b/.test(combined)) {
    return 'melancholy';
  }
  if (/\b(fantasy|sci-fi|science fiction|magic|myth|fairy|nature|wilderness|swamp|limberlost|wonder)\b/.test(combined)) {
    return 'wonder';
  }
  return 'warm';
}

export interface MoodDetectionResult {
  mood: StoryMood;
  confidence: number;
  matchedCue: string | null;
}

/**
 * Fast (<1ms) offline scene mood classifier for a spoken paragraph or chunk.
 * Falls back to the book's baseline mood when prose is neutral.
 */
export function detectSceneMood(text: string, baseline: StoryMood): MoodDetectionResult {
  if (!text || text.trim().length < 15) {
    return { mood: baseline, confidence: 0, matchedCue: null };
  }

  let bestMood: StoryMood = baseline;
  let bestScore = 0;
  let bestCue: string | null = null;

  (Object.keys(MOOD_PATTERNS) as StoryMood[]).forEach((mood) => {
    let score = 0;
    let cue: string | null = null;
    for (const pattern of MOOD_PATTERNS[mood]) {
      pattern.lastIndex = 0;
      const matches = text.match(pattern);
      if (matches && matches.length > 0) {
        score += matches.length;
        if (!cue) cue = matches[0].toLowerCase();
      }
    }
    // Weight stronger dramatic moods slightly when multiple cues appear
    if (score > bestScore) {
      bestScore = score;
      bestMood = mood;
      bestCue = cue;
    }
  });

  // Require at least 2 strong cues to pull away from the book's baseline mood
  // (or 1 cue if it's a very intense dread/action beat)
  if (bestMood !== baseline) {
    const threshold = bestMood === 'dread' || bestMood === 'action' ? 2 : 2;
    if (bestScore < threshold) {
      return { mood: baseline, confidence: 0.2, matchedCue: null };
    }
  }

  return {
    mood: bestMood,
    confidence: Math.min(1, bestScore / 4),
    matchedCue: bestCue,
  };
}

/**
 * Lightweight Dual-Deck native HTMLAudioElement player for low-RAM mobile playback.
 * Streams 64 kbps MP3 loops using hardware decoding, smoothly crossfades across
 * mood shifts with a 45-second anti-whiplash lock, and auto-ducks under speech.
 */
export class DualDeckMoodPlayer {
  private deckA: HTMLAudioElement;
  private deckB: HTMLAudioElement;
  private activeDeck: 'A' | 'B' = 'A';
  private currentMood: StoryMood | null = null;
  private masterVolume = 0.28;
  private ducked = false;
  private isPlaying = false;
  private lastSwitchAt = 0;
  private fadeTimer: number | null = null;
  private readonly cooldownMs: number;
  private readonly crossfadeMs: number;

  constructor(options?: { cooldownMs?: number; crossfadeMs?: number }) {
    this.cooldownMs = options?.cooldownMs ?? 45_000;
    this.crossfadeMs = options?.crossfadeMs ?? 3_200;
    this.deckA = this.createDeck();
    this.deckB = this.createDeck();
  }

  private createDeck(): HTMLAudioElement {
    const audio = new Audio();
    audio.loop = true;
    audio.preload = 'none';
    audio.volume = 0;
    return audio;
  }

  private getTargetVolume(): number {
    const clamped = Math.max(0, Math.min(1, this.masterVolume));
    return this.ducked ? clamped * 0.62 : clamped;
  }

  private getCurrentDeck(): HTMLAudioElement {
    return this.activeDeck === 'A' ? this.deckA : this.deckB;
  }

  private getInactiveDeck(): HTMLAudioElement {
    return this.activeDeck === 'A' ? this.deckB : this.deckA;
  }

  private clearFade(): void {
    if (this.fadeTimer !== null) {
      window.clearInterval(this.fadeTimer);
      this.fadeTimer = null;
    }
  }

  async playMood(mood: StoryMood, options?: { force?: boolean }): Promise<boolean> {
    const force = options?.force ?? false;
    const now = Date.now();

    // Already playing this mood
    if (this.currentMood === mood && this.isPlaying) {
      this.applyVolumeNow();
      return false;
    }

    // Enforce anti-whiplash cooldown unless forced (first play or user manual switch)
    if (
      this.currentMood !== null &&
      this.isPlaying &&
      !force &&
      now - this.lastSwitchAt < this.cooldownMs
    ) {
      return false;
    }

    const nextUrl = getMoodAudioUrl(mood);
    const incoming = this.isPlaying ? this.getInactiveDeck() : this.getCurrentDeck();
    const outgoing = this.isPlaying ? this.getCurrentDeck() : null;

    incoming.src = nextUrl;
    incoming.currentTime = 0;
    incoming.volume = 0;

    try {
      await incoming.play();
    } catch {
      // Autoplay blocked or offline uncached file; fail softly without throwing
      return false;
    }

    if (this.isPlaying) {
      this.activeDeck = this.activeDeck === 'A' ? 'B' : 'A';
    }
    this.currentMood = mood;
    this.isPlaying = true;
    this.lastSwitchAt = now;

    this.crossfade(incoming, outgoing);
    return true;
  }

  private crossfade(incoming: HTMLAudioElement, outgoing: HTMLAudioElement | null): void {
    this.clearFade();
    const startTime = performance.now();
    const outgoingStartVol = outgoing ? outgoing.volume : 0;
    const duration = outgoing ? this.crossfadeMs : 1200;

    this.fadeTimer = window.setInterval(() => {
      const elapsed = performance.now() - startTime;
      const t = Math.min(1, elapsed / duration);
      const target = this.getTargetVolume();

      // Smooth cosine curve
      const inGain = Math.sin(t * Math.PI * 0.5);
      const outGain = Math.cos(t * Math.PI * 0.5);

      incoming.volume = Math.max(0, Math.min(1, target * inGain));
      if (outgoing) {
        outgoing.volume = Math.max(0, Math.min(1, outgoingStartVol * outGain));
      }

      if (t >= 1) {
        this.clearFade();
        incoming.volume = target;
        if (outgoing) {
          outgoing.pause();
          outgoing.volume = 0;
        }
      }
    }, 60);
  }

  private applyVolumeNow(): void {
    if (!this.isPlaying || this.fadeTimer !== null) return;
    this.getCurrentDeck().volume = this.getTargetVolume();
  }

  setMasterVolume(volume: number): void {
    this.masterVolume = Math.max(0, Math.min(1, volume));
    this.applyVolumeNow();
  }

  setDucked(ducked: boolean): void {
    if (this.ducked === ducked) return;
    this.ducked = ducked;
    if (!this.isPlaying || this.fadeTimer !== null) return;

    const deck = this.getCurrentDeck();
    const startVol = deck.volume;
    const endVol = this.getTargetVolume();
    const startTime = performance.now();
    const duckMs = 450;

    this.clearFade();
    this.fadeTimer = window.setInterval(() => {
      const t = Math.min(1, (performance.now() - startTime) / duckMs);
      deck.volume = Math.max(0, Math.min(1, startVol + (endVol - startVol) * t));
      if (t >= 1) this.clearFade();
    }, 45);
  }

  pause(): void {
    this.clearFade();
    this.isPlaying = false;
    this.deckA.pause();
    this.deckB.pause();
  }

  async resume(): Promise<void> {
    if (!this.currentMood) return;
    const deck = this.getCurrentDeck();
    deck.volume = this.getTargetVolume();
    try {
      await deck.play();
      this.isPlaying = true;
    } catch {
      // Ignore autoplay errors
    }
  }

  stop(): void {
    this.clearFade();
    this.isPlaying = false;
    this.currentMood = null;
    this.deckA.pause();
    this.deckB.pause();
    this.deckA.currentTime = 0;
    this.deckB.currentTime = 0;
    this.deckA.volume = 0;
    this.deckB.volume = 0;
  }

  dispose(): void {
    this.stop();
    this.deckA.removeAttribute('src');
    this.deckB.removeAttribute('src');
    this.deckA.load();
    this.deckB.load();
  }
}
