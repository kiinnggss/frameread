/**
 * Narration text chunking & browser Web Speech voice selection helpers.
 * Splitting into 180-280 character chunks avoids Android Chrome's Web Speech
 * long-utterance cutoff bug and enables smooth per-paragraph mood detection.
 */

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

const NATURAL_VOICE_HINTS = [
  /natural/i,
  /neural/i,
  /enhanced/i,
  /premium/i,
  /google\s+(us|uk)\s+english/i,
  /samantha|daniel|karen|moira|serena|arthur|martha/i,
  /aria|jenny|guy|ryan|sonia|libby/i,
];

function scoreVoice(voice: SpeechSynthesisVoice): number {
  let score = 0;
  if (/^en\b/i.test(voice.lang)) score += 30;
  if (voice.localService) score += 8;
  for (let i = 0; i < NATURAL_VOICE_HINTS.length; i++) {
    if (NATURAL_VOICE_HINTS[i].test(voice.name)) {
      score += 20 - i;
    }
  }
  if (/compact|espeak|festival/i.test(voice.name)) score -= 25;
  return score;
}

export function listNarratorVoices(): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  const raw = window.speechSynthesis.getVoices();
  if (!raw || raw.length === 0) return [];
  const english = raw.filter((v) => /^en\b/i.test(v.lang));
  const pool = english.length > 0 ? english : raw;
  return [...pool].sort((a, b) => scoreVoice(b) - scoreVoice(a));
}

export function pickBestNarratorVoice(voices?: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  const list = voices && voices.length > 0 ? [...voices].sort((a, b) => scoreVoice(b) - scoreVoice(a)) : listNarratorVoices();
  return list[0] ?? null;
}
