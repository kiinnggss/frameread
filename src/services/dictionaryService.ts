import nlp from 'compromise';
import { STARTER_OFFLINE_GLOSSARY } from '../data/starterBook';
import { getCachedDictionaryEntry, putCachedDictionaryEntry } from '../storage/bookStore';
import type { DictionaryEntry, DictionarySense } from '../types';

export type CanonicalPos = 'noun' | 'verb' | 'adjective' | 'adverb' | 'preposition' | 'pronoun' | 'conjunction' | 'interjection';

function normalizeWord(raw: string): string {
  return raw
    .trim()
    .replace(/^[^a-zA-Z'-]+|[^a-zA-Z'-]+$/g, '')
    .toLowerCase();
}

function normalizePosLabel(pos: string | undefined): string {
  if (!pos) return 'other';
  const lower = pos.toLowerCase().trim();
  if (lower.startsWith('noun') || lower === 'n') return 'noun';
  if (lower.startsWith('verb') || lower === 'v') return 'verb';
  if (lower.startsWith('adj')) return 'adjective';
  if (lower.startsWith('adv')) return 'adverb';
  if (lower.startsWith('prep')) return 'preposition';
  if (lower.startsWith('pron')) return 'pronoun';
  if (lower.startsWith('conj')) return 'conjunction';
  if (lower.startsWith('interj')) return 'interjection';
  return lower;
}

/**
 * Use compromise (client-side NLP) to inspect the surrounding sentence
 * and infer whether the tapped word acts as a noun, verb, adjective, or adverb.
 */
export function inferContextualPos(word: string, sentence: string): {
  pos: CanonicalPos | null;
  baseForm: string | null;
} {
  const cleanWord = normalizeWord(word);
  if (!cleanWord) return { pos: null, baseForm: null };

  const source = sentence.trim().length > 0 ? sentence : cleanWord;
  const doc = nlp(source);

  interface TermEntry {
    text?: string;
    normal?: string;
    tags?: string[];
  }
  interface SentenceJson {
    terms?: TermEntry[];
  }

  const parsed = doc.json() as SentenceJson[];
  let matchedTags: string[] = [];

  for (const s of parsed) {
    if (!s.terms) continue;
    for (const term of s.terms) {
      const normalized = normalizeWord(term.normal || term.text || '');
      if (normalized === cleanWord) {
        matchedTags = term.tags ?? [];
        break;
      }
    }
    if (matchedTags.length > 0) break;
  }

  let pos: CanonicalPos | null = null;
  if (matchedTags.includes('Adverb')) {
    pos = 'adverb';
  } else if (matchedTags.includes('Adjective')) {
    pos = 'adjective';
  } else if (matchedTags.includes('Verb') || matchedTags.includes('Infinitive') || matchedTags.includes('Gerund') || matchedTags.includes('PastTense')) {
    pos = 'verb';
  } else if (matchedTags.includes('Noun') || matchedTags.includes('ProperNoun') || matchedTags.includes('Singular') || matchedTags.includes('Plural')) {
    pos = 'noun';
  } else if (matchedTags.includes('Preposition')) {
    pos = 'preposition';
  } else if (matchedTags.includes('Pronoun')) {
    pos = 'pronoun';
  } else if (matchedTags.includes('Conjunction')) {
    pos = 'conjunction';
  }

  // Compute a simple base form fallback via compromise for inflected forms (e.g., "glinting" -> "glint")
  let baseForm: string | null = null;
  const wordDoc = nlp(cleanWord);
  if (pos === 'verb') {
    const inf = normalizeWord(wordDoc.verbs().toInfinitive().text());
    if (inf && inf !== cleanWord) baseForm = inf;
  } else if (pos === 'noun') {
    const sing = normalizeWord(wordDoc.nouns().toSingular().text());
    if (sing && sing !== cleanWord) baseForm = sing;
  }

  return { pos, baseForm };
}

function rankSensesByContext(senses: DictionarySense[], inferredPos: CanonicalPos | null): DictionarySense[] {
  const tagged = senses.map((sense) => ({
    ...sense,
    inContextMatch: inferredPos !== null && normalizePosLabel(sense.partOfSpeech) === inferredPos,
  }));

  if (!inferredPos) return tagged;

  return [...tagged].sort((a, b) => {
    if (a.inContextMatch && !b.inContextMatch) return -1;
    if (!a.inContextMatch && b.inContextMatch) return 1;
    return 0;
  });
}

async function fetchWithTimeout(url: string, timeoutMs = 6500): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

interface FreeDictionaryV1Sense {
  definition?: string;
  examples?: string[];
  synonyms?: string[];
  subsenses?: FreeDictionaryV1Sense[];
}

interface FreeDictionaryV1Entry {
  partOfSpeech?: string;
  pronunciations?: Array<{ text?: string; audio?: string }>;
  senses?: FreeDictionaryV1Sense[];
}

interface FreeDictionaryV1Response {
  word?: string;
  entries?: FreeDictionaryV1Entry[];
}

async function fetchFromFreeDictionaryV1(word: string): Promise<Omit<DictionaryEntry, 'inferredPos'> | null> {
  const url = `https://freedictionaryapi.com/api/v1/entries/en/${encodeURIComponent(word)}`;
  const res = await fetchWithTimeout(url);
  if (!res.ok) return null;

  const data = (await res.json()) as FreeDictionaryV1Response;
  if (!data || !Array.isArray(data.entries) || data.entries.length === 0) {
    return null;
  }

  let phonetic: string | null = null;
  let audioUrl: string | null = null;
  const senses: DictionarySense[] = [];

  for (const entry of data.entries) {
    if (Array.isArray(entry.pronunciations)) {
      for (const pron of entry.pronunciations) {
        if (!phonetic && pron.text) phonetic = pron.text;
        if (!audioUrl && pron.audio) audioUrl = pron.audio;
      }
    }

    const pos = normalizePosLabel(entry.partOfSpeech);
    if (Array.isArray(entry.senses)) {
      for (const s of entry.senses) {
        if (s.definition) {
          senses.push({
            partOfSpeech: pos,
            definition: s.definition,
            example: Array.isArray(s.examples) && s.examples.length > 0 ? s.examples[0] : undefined,
            synonyms: Array.isArray(s.synonyms) ? s.synonyms.slice(0, 4) : undefined,
            inContextMatch: false,
          });
        }
        if (Array.isArray(s.subsenses)) {
          for (const sub of s.subsenses.slice(0, 1)) {
            if (sub.definition) {
              senses.push({
                partOfSpeech: pos,
                definition: sub.definition,
                example: Array.isArray(sub.examples) && sub.examples.length > 0 ? sub.examples[0] : undefined,
                inContextMatch: false,
              });
            }
          }
        }
      }
    }
  }

  if (senses.length === 0) return null;

  return {
    word: data.word || word,
    lookupWord: word.toLowerCase(),
    phonetic,
    audioUrl,
    senses: senses.slice(0, 8),
    source: 'freedictionaryapi',
    attribution: 'Definitions via FreeDictionaryAPI · Wiktionary (CC BY-SA)',
    cachedAt: Date.now(),
  };
}

interface DictionaryApiDevItem {
  word?: string;
  phonetic?: string;
  phonetics?: Array<{ text?: string; audio?: string }>;
  meanings?: Array<{
    partOfSpeech?: string;
    definitions?: Array<{
      definition?: string;
      example?: string;
      synonyms?: string[];
    }>;
  }>;
}

async function fetchFromDictionaryApiDev(word: string): Promise<Omit<DictionaryEntry, 'inferredPos'> | null> {
  const url = `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`;
  const res = await fetchWithTimeout(url);
  if (!res.ok) return null;

  const payload = (await res.json()) as DictionaryApiDevItem[];
  if (!Array.isArray(payload) || payload.length === 0) return null;

  const first = payload[0];
  let phonetic: string | null = first.phonetic || null;
  let audioUrl: string | null = null;

  for (const item of payload) {
    if (Array.isArray(item.phonetics)) {
      for (const p of item.phonetics) {
        if (!phonetic && p.text) phonetic = p.text;
        if (!audioUrl && p.audio) audioUrl = p.audio;
      }
    }
  }

  const senses: DictionarySense[] = [];
  for (const item of payload) {
    if (!Array.isArray(item.meanings)) continue;
    for (const meaning of item.meanings) {
      const pos = normalizePosLabel(meaning.partOfSpeech);
      for (const def of (meaning.definitions ?? []).slice(0, 3)) {
        if (!def.definition) continue;
        senses.push({
          partOfSpeech: pos,
          definition: def.definition,
          example: def.example,
          synonyms: Array.isArray(def.synonyms) ? def.synonyms.slice(0, 4) : undefined,
          inContextMatch: false,
        });
      }
    }
  }

  if (senses.length === 0) return null;

  return {
    word: first.word || word,
    lookupWord: word.toLowerCase(),
    phonetic,
    audioUrl,
    senses: senses.slice(0, 8),
    source: 'dictionaryapi',
    attribution: 'Fallback definitions via dictionaryapi.dev · Wiktionary',
    cachedAt: Date.now(),
  };
}

async function fetchWordOnline(candidate: string): Promise<Omit<DictionaryEntry, 'inferredPos'> | null> {
  // Primary: freedictionaryapi.com v1
  try {
    const primary = await fetchFromFreeDictionaryV1(candidate);
    if (primary) return primary;
  } catch {
    // Fall through cleanly to secondary API
  }

  // Fallback: api.dictionaryapi.dev v2
  try {
    const secondary = await fetchFromDictionaryApiDev(candidate);
    if (secondary) return secondary;
  } catch {
    // Offline or both providers failed
  }

  return null;
}

export async function lookupWordInContext(rawWord: string, sentence: string): Promise<DictionaryEntry> {
  const cleanWord = normalizeWord(rawWord);
  if (!cleanWord) {
    throw new Error('Select a valid word to look up.');
  }

  const { pos: inferredPos, baseForm } = inferContextualPos(cleanWord, sentence);

  // 1. Check IndexedDB offline cache first
  const cached = await getCachedDictionaryEntry(cleanWord);
  if (cached) {
    return {
      ...cached,
      inferredPos,
      senses: rankSensesByContext(cached.senses, inferredPos),
    };
  }

  // 2. Try online APIs (exact word, then compromise base form)
  let fetched = await fetchWordOnline(cleanWord);
  if (!fetched && baseForm) {
    const cachedBase = await getCachedDictionaryEntry(baseForm);
    if (cachedBase) {
      return {
        ...cachedBase,
        word: cleanWord,
        inferredPos,
        senses: rankSensesByContext(cachedBase.senses, inferredPos),
      };
    }
    fetched = await fetchWordOnline(baseForm);
  }

  if (fetched) {
    const entry: DictionaryEntry = {
      ...fetched,
      lookupWord: cleanWord,
      inferredPos,
      senses: rankSensesByContext(fetched.senses, inferredPos),
    };
    await putCachedDictionaryEntry(entry);
    return entry;
  }

  // 3. Offline fallback glossary for the bundled starter classic
  const starterMatch =
    STARTER_OFFLINE_GLOSSARY[cleanWord] ?? (baseForm ? STARTER_OFFLINE_GLOSSARY[baseForm] : undefined);
  if (starterMatch) {
    const entry: DictionaryEntry = {
      word: cleanWord,
      lookupWord: cleanWord,
      phonetic: starterMatch.phonetic,
      audioUrl: null,
      inferredPos,
      senses: rankSensesByContext(
        starterMatch.senses.map((s) => ({ ...s, inContextMatch: false })),
        inferredPos,
      ),
      source: 'offline-starter',
      attribution: 'Offline Starter Glossary · FrameRead',
      cachedAt: Date.now(),
    };
    await putCachedDictionaryEntry(entry);
    return entry;
  }

  throw new Error(
    navigator.onLine
      ? `No definition found for "${cleanWord}".`
      : `You're offline and "${cleanWord}" isn't cached yet.`,
  );
}
