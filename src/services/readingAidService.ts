import type {
  PromptProvider,
  ReadingStreakState,
  RecapResult,
  SimplifyResult,
} from '../types';
import type { ChapterTextSlice } from './storyBibleService';

const STREAK_KEY = 'fr_reading_streak_v1';

function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function yesterdayIsoDate(): string {
  const now = new Date();
  now.setDate(now.getDate() - 1);
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const DEFAULT_STREAK: ReadingStreakState = {
  currentStreak: 0,
  longestStreak: 0,
  lastReadDate: null,
  todayMinutes: 0,
  dailyGoalMinutes: 5,
  totalSprintsCompleted: 0,
};

export function loadReadingStreak(): ReadingStreakState {
  try {
    const raw = localStorage.getItem(STREAK_KEY);
    if (!raw) return { ...DEFAULT_STREAK };
    const parsed = JSON.parse(raw) as Partial<ReadingStreakState>;
    const today = todayIsoDate();
    const yesterday = yesterdayIsoDate();
    const last = typeof parsed.lastReadDate === 'string' ? parsed.lastReadDate : null;
    const isToday = last === today;
    const isConsecutive = last === today || last === yesterday;

    return {
      currentStreak: isConsecutive ? Math.max(0, Number(parsed.currentStreak) || 0) : 0,
      longestStreak: Math.max(0, Number(parsed.longestStreak) || 0),
      lastReadDate: last,
      todayMinutes: isToday ? Math.max(0, Number(parsed.todayMinutes) || 0) : 0,
      dailyGoalMinutes: Math.max(5, Math.min(60, Number(parsed.dailyGoalMinutes) || 5)),
      totalSprintsCompleted: Math.max(0, Number(parsed.totalSprintsCompleted) || 0),
    };
  } catch {
    return { ...DEFAULT_STREAK };
  }
}

export function saveReadingStreak(state: ReadingStreakState): void {
  try {
    localStorage.setItem(STREAK_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function recordReadingMinutes(
  minutes: number,
  completedSprint = false,
): ReadingStreakState {
  const prev = loadReadingStreak();
  const today = todayIsoDate();
  const yesterday = yesterdayIsoDate();
  const added = Math.max(0, Math.round(minutes * 10) / 10);

  let nextStreak = prev.currentStreak;
  if (prev.lastReadDate !== today) {
    if (prev.lastReadDate === yesterday && prev.currentStreak > 0) {
      nextStreak = prev.currentStreak + 1;
    } else {
      nextStreak = 1;
    }
  } else if (nextStreak === 0) {
    nextStreak = 1;
  }

  const next: ReadingStreakState = {
    currentStreak: nextStreak,
    longestStreak: Math.max(prev.longestStreak, nextStreak),
    lastReadDate: today,
    todayMinutes: Math.round((prev.todayMinutes + added) * 10) / 10,
    dailyGoalMinutes: prev.dailyGoalMinutes,
    totalSprintsCompleted: prev.totalSprintsCompleted + (completedSprint ? 1 : 0),
  };
  saveReadingStreak(next);
  return next;
}

export function setDailyGoalMinutes(goalMinutes: number): ReadingStreakState {
  const prev = loadReadingStreak();
  const next: ReadingStreakState = {
    ...prev,
    dailyGoalMinutes: Math.max(5, Math.min(60, Math.round(goalMinutes))),
  };
  saveReadingStreak(next);
  return next;
}

/**
 * Estimate minutes remaining in the active chapter using word count
 * scaled by displayed page ratio (defaults to 220 WPM).
 */
export function estimateChapterMinutesRemaining(
  chapterText: string | undefined,
  displayedPage: number,
  displayedTotal: number,
  wpm = 220,
): number | null {
  if (!chapterText) return null;
  const words = chapterText.trim().split(/\s+/).filter(Boolean).length;
  if (words < 40) return null;

  const fractionLeft =
    displayedTotal > 1 && displayedPage >= 1
      ? Math.max(0.08, (displayedTotal - displayedPage + 1) / displayedTotal)
      : 1;
  const remainingWords = words * fractionLeft;
  return Math.max(1, Math.round(remainingWords / wpm));
}

async function callPromptLlmJson<T>(
  provider: PromptProvider,
  apiKey: string,
  systemPrompt: string,
  userPrompt: string,
): Promise<T | null> {
  const key = apiKey.trim();
  if (!key) return null;

  try {
    if (provider === 'groq') {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${key}`,
        },
        body: JSON.stringify({
          model: 'llama-3.1-8b-instant',
          temperature: 0.3,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const raw = data.choices?.[0]?.message?.content;
      if (!raw) return null;
      return JSON.parse(raw) as T;
    }

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(key)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          generationConfig: {
            temperature: 0.3,
            responseMimeType: 'application/json',
          },
          contents: [
            {
              role: 'user',
              parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }],
            },
          ],
        }),
      },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const raw = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function buildOfflineRecap(
  bookId: string,
  chapters: ChapterTextSlice[],
  upToChapter: number,
): RecapResult {
  const safeChapters = chapters.filter((c) => c.index <= upToChapter);
  const recent = safeChapters.slice(-3);
  const bullets: string[] = [];

  for (const ch of recent) {
    const sentences = ch.text
      .replace(/\s+/g, ' ')
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 35 && s.length <= 220);
    const pick = sentences[0] || sentences[1] || ch.text.slice(0, 160).trim();
    if (pick) {
      bullets.push(`${ch.title}: ${pick}`);
    }
  }

  if (bullets.length === 0) {
    bullets.push('You are right near the opening pages of this book.');
  }

  const latest = recent[recent.length - 1];
  const latestSentences = (latest?.text || '')
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 25);
  const lastSceneLine =
    latestSentences[Math.min(2, Math.max(0, latestSentences.length - 1))] ||
    `Resuming in ${latest?.title || 'the current chapter'}.`;

  return {
    bookId,
    upToChapter,
    bullets: bullets.slice(0, 3),
    lastSceneLine: lastSceneLine.slice(0, 200),
    source: 'offline',
    createdAt: Date.now(),
  };
}

export async function generateSpoilerSafeRecap(params: {
  bookId: string;
  bookTitle: string;
  chapters: ChapterTextSlice[];
  upToChapter: number;
  promptProvider: PromptProvider;
  promptApiKey: string;
  forceRefresh?: boolean;
}): Promise<RecapResult> {
  const { bookId, bookTitle, chapters, upToChapter, promptProvider, promptApiKey, forceRefresh } = params;
  const cacheKey = `fr_recap_${bookId}_${upToChapter}`;

  if (!forceRefresh) {
    try {
      const cached = localStorage.getItem(cacheKey);
      if (cached) {
        const parsed = JSON.parse(cached) as RecapResult;
        if (parsed && Array.isArray(parsed.bullets) && parsed.bullets.length > 0) {
          // If user now has an API key and cache was offline-only, upgrade it
          if (parsed.source === 'ai' || !promptApiKey.trim()) {
            return parsed;
          }
        }
      }
    } catch {
      // Ignore cache read issues
    }
  }

  const safeChapters = chapters.filter((c) => c.index <= upToChapter);
  if (safeChapters.length === 0) {
    return buildOfflineRecap(bookId, chapters, upToChapter);
  }

  // Sample recent chapters strictly up to the reader's current chapter
  const sampleText = safeChapters
    .slice(-4)
    .map((ch) => `[${ch.title}]\n${ch.text.slice(0, 2200)}`)
    .join('\n\n')
    .slice(0, 8200);

  if (promptApiKey.trim()) {
    const ai = await callPromptLlmJson<{ bullets?: string[]; lastSceneLine?: string }>(
      promptProvider,
      promptApiKey,
      'You write short, spoiler-free TV-style "Previously on..." recaps for book readers. Never invent events beyond the provided chapters. Return strict JSON: {"bullets": ["...","...","..."], "lastSceneLine": "..."}. Each bullet must be 1 concrete, plain-English sentence under 24 words.',
      `Book: "${bookTitle}". Summarize what happened up through chapter ${upToChapter + 1} using ONLY these excerpts:\n\n${sampleText}`,
    );

    if (ai?.bullets && ai.bullets.length > 0) {
      const result: RecapResult = {
        bookId,
        upToChapter,
        bullets: ai.bullets.slice(0, 3).map((b) => String(b).trim()).filter(Boolean),
        lastSceneLine: String(ai.lastSceneLine || '').trim() || `Ready to pick up in chapter ${upToChapter + 1}.`,
        source: 'ai',
        createdAt: Date.now(),
      };
      try {
        localStorage.setItem(cacheKey, JSON.stringify(result));
      } catch {
        // Ignore quota
      }
      return result;
    }
  }

  const offline = buildOfflineRecap(bookId, chapters, upToChapter);
  try {
    localStorage.setItem(cacheKey, JSON.stringify(offline));
  } catch {
    // Ignore quota
  }
  return offline;
}

function buildOfflineSimplification(passage: string): SimplifyResult {
  const clean = passage.replace(/\s+/g, ' ').trim();
  const clauses = clean
    .split(/(?:;|—|--|\.\s+)/)
    .map((c) => c.trim())
    .filter((c) => c.length > 8);

  const plainEnglish =
    clauses.length > 1
      ? clauses
          .slice(0, 3)
          .map((c) => (c.endsWith('.') ? c : `${c}.`))
          .join(' ')
      : clean.slice(0, 260);

  const words = clean.split(/\s+/).filter(Boolean);
  const longWords = Array.from(
    new Set(
      words
        .map((w) => w.replace(/[^a-zA-Z'-]/g, ''))
        .filter((w) => w.length >= 10),
    ),
  ).slice(0, 3);

  const subtext =
    longWords.length > 0
      ? `Offline breakdown split into shorter clauses. Tap ${longWords.join(', ')} for definitions, or add a free Gemini/Groq key in Settings for full plain-English rewrites.`
      : 'Offline breakdown split into shorter clauses. Add a free Gemini or Groq key in Settings for full plain-English rewrites.';

  return {
    plainEnglish,
    subtext,
    source: 'offline',
  };
}

export async function simplifyPassage(params: {
  passage: string;
  surroundingContext?: string;
  bookTitle: string;
  promptProvider: PromptProvider;
  promptApiKey: string;
}): Promise<SimplifyResult> {
  const { passage, surroundingContext, bookTitle, promptProvider, promptApiKey } = params;

  if (promptApiKey.trim()) {
    const ai = await callPromptLlmJson<{ plainEnglish?: string; subtext?: string }>(
      promptProvider,
      promptApiKey,
      'You help readers understand dense, archaic, or confusing book passages. Return strict JSON: {"plainEnglish": "...", "subtext": "..."}. Keep plainEnglish to 1-2 short, clear everyday sentences explaining literally what is happening. Keep subtext to 1 short sentence about tone, emotion, or why it matters.',
      `Book: "${bookTitle}"\nPassage: "${passage.slice(0, 900)}"${
        surroundingContext ? `\nNearby context: "${surroundingContext.slice(0, 500)}"` : ''
      }`,
    );

    if (ai?.plainEnglish) {
      return {
        plainEnglish: String(ai.plainEnglish).trim(),
        subtext: String(ai.subtext || '').trim(),
        source: 'ai',
      };
    }
  }

  return buildOfflineSimplification(passage);
}

/**
 * Split a chapter into bite-sized 1-to-2-paragraph reading beats (~300 chars each)
 * for Beat Mode so walls of text become calm, tappable cards.
 */
export function splitChapterIntoBeats(chapterText: string): string[] {
  const rawParagraphs = chapterText
    .split(/\n{2,}|\r\n\r\n/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter((p) => p.length > 0);

  const source =
    rawParagraphs.length > 1
      ? rawParagraphs
      : chapterText
          .replace(/\s+/g, ' ')
          .split(/(?<=[.!?])\s+/)
          .reduce<string[]>((acc, sentence) => {
            const last = acc[acc.length - 1];
            if (last && last.length + sentence.length < 240) {
              acc[acc.length - 1] = `${last} ${sentence}`;
            } else {
              acc.push(sentence);
            }
            return acc;
          }, []);

  const beats: string[] = [];
  let buffer = '';

  for (const para of source) {
    if (!buffer) {
      buffer = para;
      continue;
    }
    if (buffer.length < 150 && buffer.length + para.length < 360) {
      buffer = `${buffer}\n\n${para}`;
    } else {
      beats.push(buffer);
      buffer = para;
    }
  }
  if (buffer) beats.push(buffer);

  return beats.length > 0 ? beats : ['This section has no readable text.'];
}
