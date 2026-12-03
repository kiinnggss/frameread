/**
 * Narration text chunking & browser Web Speech voice selection helpers.
 * Splitting into 180-280 character chunks avoids Android Chrome's Web Speech
 * long-utterance cutoff bug and enables smooth per-paragraph mood detection.
 */

export type NarratorGender = 'female' | 'male';

export function splitChapterIntoNarratableBlocks(chapterText: string, maxChars = 260): string[] {
  const cleaned = chapterText.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];

  // Split on sentence boundaries while keeping punctuation attached
  const sentences = cleaned.split(/(?<=[.!?]["”']?)\s+/).filter((s) => s.trim().length > 0);
  const blocks: string[] = [];
  let current = '';

  const flush = () => {
    const trimmed = current.trim();
    if (trimmed) blocks.push(trimmed);
    current = '';
  };

  for (const rawSentence of sentences) {
    const sentence = rawSentence.trim();
    if (!sentence) continue;

    // If a single sentence is longer than maxChars, split cleanly at commas/semicolons/spaces
    if (sentence.length > maxChars) {
      flush();
      const subParts = sentence.split(/(?<=[,;:])\s+/);
      let subBuf = '';
      for (const part of subParts) {
        if ((subBuf + ' ' + part).trim().length <= maxChars) {
          subBuf = (subBuf ? `${subBuf} ` : '') + part;
        } else {
          if (subBuf.trim()) blocks.push(subBuf.trim());
          if (part.length <= maxChars) {
            subBuf = part;
          } else {
            // Hard word-wrap fallback for very long unpunctuated lines
            const words = part.split(/\s+/);
            let line = '';
            for (const w of words) {
              if ((line + ' ' + w).trim().length > maxChars && line) {
                blocks.push(line.trim());
                line = w;
              } else {
                line = line ? `${line} ${w}` : w;
              }
            }
            subBuf = line;
          }
        }
      }
      if (subBuf.trim()) blocks.push(subBuf.trim());
      continue;
    }

    if (current && current.length + 1 + sentence.length > maxChars) {
      flush();
      current = sentence;
    } else {
      current = current ? `${current} ${sentence}` : sentence;
    }
  }

  flush();
  return blocks;
}

const NOVELTY_OR_ROBOTIC_REGEX =
  /\b(espeak|festival|zarvox|trinoids|whisper|boing|bubbles|cellos|bells|jester|wobble|bad news|good news|organ|albert|bahh|superstar|hysterical|pipe organ|deranged|junior|grandma|grandpa|eddy|flo|reed|rocko|sandy|shelley)\b/i;

const FEMALE_VOICE_REGEX =
  /\b(female|woman|samantha|ava|allison|susan|victoria|karen|moira|serena|martha|kate|tessa|veena|fiona|zoe|nicky|aria|jenny|sonia|libby|michelle|ana|emma|natasha|clara|zira|hazel|heera|sara|maya|chloe|olivia|emily|catherine|stephanie|google us english)\b|en-us-x-(sfg|tpf|iob|iog|tpc)|en-gb-x-(gba|gbc|fis)|en-au-x-(afa|afc)|en-in-x-(ena|enc)/i;

const MALE_VOICE_REGEX =
  /\b(male|man|daniel|alex|arthur|oliver|tom|aaron|gordon|rishi|lee|fred|guy|ryan|christopher|eric|roger|steffan|andrew|brian|william|david|george|mark|james|liam|connor|mitchell|wayne|prabhat)\b|en-us-x-(iom|iol|tpd)|en-gb-x-(gbb|gbd|rjs)|en-au-x-(afb|afd)|en-in-x-(enb|end)/i;

const NATURAL_VOICE_HINTS = [
  /natural/i,
  /neural/i,
  /enhanced/i,
  /premium/i,
  /network/i,
  /google\s+(us|uk)\s+english/i,
  /samantha|daniel|arthur|martha|ava|serena|oliver/i,
  /aria|jenny|guy|ryan|sonia|libby|andrew|emma/i,
];

export function inferVoiceGender(
  voice: Pick<SpeechSynthesisVoice, 'name' | 'voiceURI'>,
): NarratorGender | 'unknown' {
  const combined = `${voice.name} ${voice.voiceURI}`;
  // Check explicit "female" before "male" since "female" contains "male"
  if (/\bfemale\b/i.test(combined)) return 'female';
  if (/\bmale\b/i.test(combined)) return 'male';
  if (FEMALE_VOICE_REGEX.test(combined)) return 'female';
  if (MALE_VOICE_REGEX.test(combined)) return 'male';
  return 'unknown';
}

export function isRoboticOrNoveltyVoice(voice: Pick<SpeechSynthesisVoice, 'name' | 'voiceURI'>): boolean {
  return NOVELTY_OR_ROBOTIC_REGEX.test(`${voice.name} ${voice.voiceURI}`);
}

function scoreVoice(voice: SpeechSynthesisVoice): number {
  let score = 0;
  if (/^en-(US|GB)\b/i.test(voice.lang)) score += 35;
  else if (/^en\b/i.test(voice.lang)) score += 25;

  // Prefer higher-quality neural/network voices over older robotic local TTS voices
  if (!voice.localService && /google|microsoft|natural|neural|network/i.test(`${voice.name} ${voice.voiceURI}`)) {
    score += 18;
  }

  for (let i = 0; i < NATURAL_VOICE_HINTS.length; i++) {
    if (NATURAL_VOICE_HINTS[i].test(`${voice.name} ${voice.voiceURI}`)) {
      score += 24 - i * 2;
    }
  }

  if (isRoboticOrNoveltyVoice(voice)) score -= 80;
  if (/compact/i.test(voice.name)) score -= 20;
  return score;
}

export function formatVoiceDisplayName(voice: Pick<SpeechSynthesisVoice, 'name' | 'lang' | 'voiceURI'>): string {
  const gender = inferVoiceGender(voice);
  const genderTag = gender === 'female' ? 'Female' : gender === 'male' ? 'Male' : '';

  // Clean up cryptic Android voice IDs like "en-us-x-iom-local"
  const androidCode = voice.name.match(/^en-([a-z]{2})-x-([a-z0-9]+)-(local|network)$/i);
  if (androidCode) {
    const region = androidCode[1].toUpperCase();
    const code = androidCode[2].toUpperCase();
    const quality = androidCode[3].toLowerCase() === 'network' ? 'HD' : 'Offline';
    return `English (${region}) · ${genderTag || 'Voice'} ${code} (${quality})`;
  }

  const cleanName = voice.name
    .replace(/^Microsoft\s+/i, '')
    .replace(/\s+Online\s+\(Natural\)/i, ' (Natural)')
    .replace(/\s+-\s+English.*$/i, '')
    .trim();

  if (genderTag && !new RegExp(`\\b${genderTag}\\b`, 'i').test(cleanName)) {
    return `${cleanName} · ${genderTag} (${voice.lang})`;
  }
  return `${cleanName} (${voice.lang})`;
}

export function listNarratorVoices(gender?: NarratorGender): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  const raw = window.speechSynthesis.getVoices();
  if (!raw || raw.length === 0) return [];

  const nonRobotic = raw.filter((v) => !isRoboticOrNoveltyVoice(v));
  const cleanPool = nonRobotic.length > 0 ? nonRobotic : raw;
  const english = cleanPool.filter((v) => /^en\b/i.test(v.lang));
  const pool = english.length > 0 ? english : cleanPool;

  const sorted = [...pool].sort((a, b) => scoreVoice(b) - scoreVoice(a));
  if (!gender) return sorted;

  const matched = sorted.filter((v) => inferVoiceGender(v) === gender);
  return matched.length > 0 ? matched : sorted;
}

export function pickNarratorVoiceByGender(
  voices: SpeechSynthesisVoice[],
  gender: NarratorGender,
): { voice: SpeechSynthesisVoice | null; matchedGender: boolean; fallbackPitch: number } {
  if (!voices || voices.length === 0) {
    return { voice: null, matchedGender: false, fallbackPitch: 1.0 };
  }

  const nonRobotic = voices.filter((v) => !isRoboticOrNoveltyVoice(v));
  const pool = nonRobotic.length > 0 ? nonRobotic : voices;
  const sorted = [...pool].sort((a, b) => scoreVoice(b) - scoreVoice(a));

  const exact = sorted.find((v) => inferVoiceGender(v) === gender);
  if (exact) {
    return { voice: exact, matchedGender: true, fallbackPitch: 1.0 };
  }

  // Device only has voices of the opposite/unknown gender: pick cleanest voice with gentle pitch cue
  return {
    voice: sorted[0] ?? null,
    matchedGender: false,
    fallbackPitch: gender === 'male' ? 0.88 : 1.08,
  };
}

export function pickBestNarratorVoice(voices?: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  const list =
    voices && voices.length > 0
      ? [...voices].filter((v) => !isRoboticOrNoveltyVoice(v)).sort((a, b) => scoreVoice(b) - scoreVoice(a))
      : listNarratorVoices();
  return list[0] ?? voices?.[0] ?? null;
}

export interface NarrationLocationMatch {
  chapterArrayIdx: number;
  blockIdx: number;
}

function normalizeMatchText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Find the exact (chapterArrayIdx, blockIdx) matching a tapped word/sentence
 * or the currently visible viewport snippet in the book.
 */
export function findNarrationPositionForText(
  chapters: Array<{ index: number; text: string }>,
  snippet: string,
  preferredSpineChapter: number,
  maxChars = 280,
): NarrationLocationMatch {
  if (chapters.length === 0) return { chapterArrayIdx: 0, blockIdx: 0 };

  // Find the chapter array index matching the reader's current spine index
  let preferredArrIdx = chapters.findIndex((c) => c.index === preferredSpineChapter);
  if (preferredArrIdx < 0) {
    preferredArrIdx = Math.max(0, Math.min(chapters.length - 1, preferredSpineChapter));
  }

  const needle = normalizeMatchText(snippet);
  if (needle.length < 3) {
    return { chapterArrayIdx: preferredArrIdx, blockIdx: 0 };
  }

  // Search the current chapter first, then neighboring chapters, then the rest
  const searchOrder = [
    preferredArrIdx,
    ...chapters.map((_, i) => i).filter((i) => i !== preferredArrIdx),
  ];

  // 1) Exact normalized substring match (best for tapped sentences or visible paragraphs)
  const shortNeedle = needle.slice(0, 72);
  for (const chIdx of searchOrder) {
    const blocks = splitChapterIntoNarratableBlocks(chapters[chIdx].text, maxChars);
    for (let b = 0; b < blocks.length; b++) {
      const hay = normalizeMatchText(blocks[b]);
      if (hay.includes(shortNeedle) || (shortNeedle.length >= 16 && hay.includes(shortNeedle.slice(0, 32)))) {
        return { chapterArrayIdx: chIdx, blockIdx: b };
      }
    }
  }

  // 2) Word-overlap fallback (for partial phrases or single words in the current chapter)
  const needleWords = needle.split(' ').filter((w) => w.length >= 3).slice(0, 10);
  if (needleWords.length > 0) {
    const blocks = splitChapterIntoNarratableBlocks(chapters[preferredArrIdx].text, maxChars);
    let bestBlk = 0;
    let bestScore = 0;
    for (let b = 0; b < blocks.length; b++) {
      const hay = normalizeMatchText(blocks[b]);
      let hits = 0;
      for (const w of needleWords) {
        if (hay.includes(w)) hits += 1;
      }
      if (hits > bestScore) {
        bestScore = hits;
        bestBlk = b;
      }
    }
    if (bestScore > 0) {
      return { chapterArrayIdx: preferredArrIdx, blockIdx: bestBlk };
    }
  }

  return { chapterArrayIdx: preferredArrIdx, blockIdx: 0 };
}
