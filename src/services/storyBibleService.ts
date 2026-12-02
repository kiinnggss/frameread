import nlp from 'compromise';
import { STARTER_BOOK_ID } from '../data/starterBook';
import {
  getBookBlob,
  getStoryBible,
  listStoryEntities,
  saveStoryBible,
  saveStoryEntitiesBulk,
  saveStoryEntity,
} from '../storage/bookStore';
import type {
  BookRecord,
  BookStoryBibleRecord,
  BookWorldBible,
  PromptProvider,
  StoryEntityRecord,
  StoryEntityType,
} from '../types';
import { compressImageForOfflinePin, generateSceneVisual, inferBookWorldCue } from './visualizerService';

export interface ChapterTextSlice {
  index: number;
  title: string;
  text: string;
}

export interface SpoilerSafeEntityView {
  entity: StoryEntityRecord;
  summary: string;
  currentOutfit: string | null;
  currentAccessories: string | null;
  wardrobeHistory: StoryEntityRecord['wardrobeTimeline'];
  relationships: StoryEntityRecord['relationships'];
  asOfChapter: number;
}

const GARMENT_WORDS = [
  'overcoat', 'ulster', 'coat', 'cloak', 'cape', 'tweed', 'suit', 'waistcoat', 'jacket',
  'gown', 'dressing gown', 'dress', 'robe', 'uniform', 'armor', 'armour', 'boots', 'hat',
  'cap', 'deerstalker', 'spectacles', 'glasses', 'scarf', 'gloves', 'shirt', 'trousers',
  'collar', 'ribbon', 'apron', 'tunic', 'shawl', 'bonnet', 'silk', 'velvet', 'wool', 'leather',
];

const PLACE_SUFFIXES = [
  'street', 'road', 'alley', 'hall', 'manor', 'house', 'moor', 'moorland', 'mire', 'bog',
  'station', 'bridge', 'square', 'lane', 'court', 'castle', 'tower', 'towers', 'abbey',
  'inn', 'tavern', 'harbor', 'harbour', 'port', 'valley', 'forest', 'wood', 'island',
  'shire', 'devon', 'devonshire', 'london', 'dartmoor', 'room', 'parlor', 'library',
];

function resolveRelativePath(baseDir: string, relative: string): string {
  const stack = baseDir ? baseDir.split('/').filter(Boolean) : [];
  for (const part of relative.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') stack.pop();
    else stack.push(part);
  }
  return stack.join('/');
}

/**
 * Extract ordered plain-text chapter slices from an EPUB or PDF blob so the
 * Story Bible indexer can process the book progressively without spoilers.
 */
export async function extractBookChapters(blob: Blob, format: 'epub' | 'pdf'): Promise<ChapterTextSlice[]> {
  if (format === 'epub') {
    const { default: JSZip } = await import('jszip');
    const zip = await JSZip.loadAsync(blob);
    const containerXml = await zip.file('META-INF/container.xml')?.async('string');
    if (!containerXml) return [];

    const parser = new DOMParser();
    const containerDoc = parser.parseFromString(containerXml, 'application/xml');
    const opfPath = containerDoc.querySelector('rootfile')?.getAttribute('full-path');
    if (!opfPath) return [];

    const opfXml = await zip.file(opfPath)?.async('string');
    if (!opfXml) return [];

    const opfDoc = parser.parseFromString(opfXml, 'application/xml');
    const manifestMap = new Map<string, string>();
    for (const item of Array.from(opfDoc.querySelectorAll('manifest > item'))) {
      const id = item.getAttribute('id');
      const href = item.getAttribute('href');
      if (id && href) manifestMap.set(id, href);
    }

    const baseDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/')) : '';
    const spineRefs = Array.from(opfDoc.querySelectorAll('spine > itemref'));
    const slices: ChapterTextSlice[] = [];

    for (let i = 0; i < spineRefs.length; i++) {
      const idref = spineRefs[i].getAttribute('idref');
      const href = idref ? manifestMap.get(idref) : undefined;
      if (!href) continue;

      const resolved = resolveRelativePath(baseDir, decodeURIComponent(href));
      const html = await zip.file(resolved)?.async('string');
      if (!html) continue;

      const htmlDoc = parser.parseFromString(html, 'text/html');
      const heading = htmlDoc.querySelector('h1, h2, title')?.textContent?.trim() || `Chapter ${i + 1}`;
      const text = (htmlDoc.body?.textContent || '').replace(/\s+/g, ' ').trim();
      if (text.length > 40) {
        slices.push({ index: i, title: heading, text });
      }
    }
    return slices;
  }

  // PDF: chunk every 5 pages into a progressive chapter slice
  const [pdfjsLib, workerMod] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjsLib.GlobalWorkerOptions.workerSrc = workerMod.default;
  const buffer = await blob.arrayBuffer();
  const doc = await pdfjsLib.getDocument({ data: new Uint8Array(buffer) }).promise;
  const slices: ChapterTextSlice[] = [];
  const chunkSize = 5;

  try {
    const totalChunks = Math.ceil(doc.numPages / chunkSize);
    for (let c = 0; c < totalChunks; c++) {
      const startPage = c * chunkSize + 1;
      const endPage = Math.min(doc.numPages, startPage + chunkSize - 1);
      const parts: string[] = [];
      for (let p = startPage; p <= endPage; p++) {
        const page = await doc.getPage(p);
        const content = await page.getTextContent();
        parts.push(content.items.map((item) => ('str' in item ? item.str : '')).join(' '));
      }
      const text = parts.join(' ').replace(/\s+/g, ' ').trim();
      if (text.length > 40) {
        slices.push({
          index: c,
          title: startPage === endPage ? `Page ${startPage}` : `Pages ${startPage}-${endPage}`,
          text,
        });
      }
    }
  } finally {
    await doc.destroy().catch(() => {});
  }

  return slices;
}

const CHAPTER_CACHE = new Map<string, ChapterTextSlice[]>();

export async function getCachedBookChapters(
  bookId: string,
  blob: Blob,
  format: 'epub' | 'pdf',
): Promise<ChapterTextSlice[]> {
  const cached = CHAPTER_CACHE.get(bookId);
  if (cached && cached.length > 0) return cached;
  const extracted = await extractBookChapters(blob, format);
  if (extracted.length > 0) {
    CHAPTER_CACHE.set(bookId, extracted);
  }
  return extracted;
}

export interface BookTermEvidence {
  term: string;
  totalMentions: number;
  properNounMentions: number;
  isLikelyBookEntity: boolean;
  excerpts: Array<{ chapter: number; text: string; score: number }>;
}

const APPEARANCE_REGEX =
  /\b(eyes?|hair|face|tall|short|thin|lean|broad|wiry|young|old|beard|moustache|mustache|scar|freckle|hand|arm|skin|pale|dark|red|blonde|grey|gray|voice|smile|brow|shoulders?|height|age|boy|girl|man|woman|wearing|wore|dressed|coat|shirt|overalls|boots|hat|dress|cloak|jacket|suit|spectacles|glasses|ulster|gown|uniform)\b/i;

/**
 * Scan all chapters `0..maxChapterIndex` locally in milliseconds to:
 * 1) Decide whether a tapped word (even a normal word like "Freckles") is a Character/Place in this book
 * 2) Gather the richest descriptive passages across all chapters read so far (zero spoilers)
 */
export function collectBookEvidenceForTerm(
  chapters: ChapterTextSlice[],
  rawTerm: string,
  maxChapterIndex: number,
): BookTermEvidence {
  const clean = rawTerm
    .trim()
    .replace(/^[^a-zA-Z0-9'-]+|[^a-zA-Z0-9'-]+$/g, '')
    .replace(/'s$/i, '');

  if (clean.length < 2) {
    return { term: clean, totalMentions: 0, properNounMentions: 0, isLikelyBookEntity: false, excerpts: [] };
  }

  const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const anyCaseRegex = new RegExp(`\\b${escaped}\\b`, 'gi');
  const capitalizedTerm = clean.charAt(0).toUpperCase() + clean.slice(1).toLowerCase();
  const escapedCap = capitalizedTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Mid-sentence capitalized mention (preceded by a space/comma/quote, not sentence-ending punctuation)
  const midSentenceProperRegex = new RegExp(`(?<![.!?\\n]\\s)(?<!^)\\b${escapedCap}\\b`, 'g');
  const dialogueActionRegex = new RegExp(
    `\\b${escapedCap}\\s+(?:said|asked|replied|cried|whispered|laughed|smiled|looked|walked|ran|stood|sat|turned|held|wore|was|had|could|would|did|felt|knew|thought)\\b|\\b(?:said|asked|told|called|named|to|for|with|from|saw|met|found)\\s+${escapedCap}\\b`,
    'g',
  );

  let totalMentions = 0;
  let properNounMentions = 0;
  let dialogueHits = 0;
  const candidates: Array<{ chapter: number; text: string; score: number }> = [];

  const upperBound = Math.max(0, Math.min(chapters.length - 1, maxChapterIndex));
  for (let i = 0; i <= upperBound; i++) {
    const ch = chapters[i];
    if (!ch) continue;
    const sentences = ch.text.split(/(?<=[.!?])\s+/);

    for (let sIdx = 0; sIdx < sentences.length; sIdx++) {
      const sentence = sentences[sIdx];
      anyCaseRegex.lastIndex = 0;
      const matches = sentence.match(anyCaseRegex);
      if (!matches) continue;

      totalMentions += matches.length;
      midSentenceProperRegex.lastIndex = 0;
      const properMatches = sentence.match(midSentenceProperRegex);
      if (properMatches) properNounMentions += properMatches.length;

      dialogueActionRegex.lastIndex = 0;
      const dlgMatches = sentence.match(dialogueActionRegex);
      if (dlgMatches) dialogueHits += dlgMatches.length;

      // Capture 1 sentence of surrounding context for richer grounding
      const windowText = [
        sentences[sIdx - 1] ?? '',
        sentence,
        sentences[sIdx + 1] ?? '',
      ]
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 360);

      let score = 1;
      if (properMatches) score += 2;
      if (dlgMatches) score += 2;
      if (APPEARANCE_REGEX.test(windowText)) score += 4;
      if (GARMENT_WORDS.some((g) => new RegExp(`\\b${g}\\b`, 'i').test(windowText))) score += 4;
      // Slightly prefer newer chapters for current clothes while still keeping early intros
      score += (i / Math.max(1, upperBound + 1)) * 1.2;

      candidates.push({ chapter: ch.index, text: windowText, score });
    }
  }

  // Pick up to 10 high-value non-overlapping excerpts spread across chapters
  const sorted = candidates.sort((a, b) => b.score - a.score);
  const picked: Array<{ chapter: number; text: string; score: number }> = [];
  for (const cand of sorted) {
    if (picked.some((p) => p.chapter === cand.chapter && p.text.slice(0, 60) === cand.text.slice(0, 60))) {
      continue;
    }
    picked.push(cand);
    if (picked.length >= 10) break;
  }
  picked.sort((a, b) => a.chapter - b.chapter);

  const isLikelyBookEntity =
    properNounMentions >= 2 ||
    dialogueHits >= 1 ||
    (properNounMentions >= 1 && totalMentions >= 2);

  return {
    term: capitalizedTerm,
    totalMentions,
    properNounMentions,
    isLikelyBookEntity,
    excerpts: picked,
  };
}

const DEEP_ENTITY_SYSTEM_PROMPT = `You are a careful literary analyst and costume designer.
You will be given REAL EXCERPTS from Chapters 1 through N of a book that mention a specific name or term.
Rules:
1. Base EVERY fact strictly on the provided excerpts. NEVER invent a profession, title, or trait not supported by the excerpts (for example, never guess "pastor" or "detective" unless the excerpts say so).
2. If the excerpts do NOT mention physical appearance or clothes, state "Not yet described in detail in these chapters" or infer only era-accurate clothing from the World Bible.
3. Combine ALL physical and clothing details found across ALL provided chapters (early and recent).
4. Return STRICT JSON ONLY:
{
  "isEntity": true,
  "type": "character" | "location",
  "canonicalName": "Best full name from the excerpts",
  "aliases": ["short forms seen in excerpts"],
  "role": "concise grounded role strictly from the excerpts",
  "bio": "2-3 clear sentences explaining who/what they are based ONLY on these excerpts",
  "physicalTraits": "all physical/appearance details mentioned across the excerpts",
  "outfit": "clothes/attire described in the most recent excerpts (or era-accurate attire if unspecified)",
  "accessories": "notable carried items mentioned in excerpts, or empty string",
  "architecture": "for locations only: buildings/terrain mentioned",
  "atmosphere": "for locations only: lighting/weather/mood mentioned",
  "relationships": [{"name": "Other person/place in excerpts", "relation": "grounded connection"}]
}`;

interface DeepEntityJson {
  isEntity?: boolean;
  type?: StoryEntityType;
  canonicalName?: string;
  aliases?: string[];
  role?: string;
  bio?: string;
  physicalTraits?: string;
  outfit?: string;
  accessories?: string;
  architecture?: string;
  atmosphere?: string;
  relationships?: Array<{ name: string; relation: string }>;
}

/**
 * Evidence-grounded Deep X-Ray across ALL chapters `0..currentChapter`.
 * Fixes Chapter-1 blind spots and prevents hallucinated roles like "pastor of Freckles".
 */
export async function deepAnalyzeEntityFromBook(options: {
  book: BookRecord;
  term: string;
  currentChapter: number;
  world: BookWorldBible | null;
  existingEntity?: StoryEntityRecord | null;
  promptProvider: PromptProvider;
  promptApiKey: string;
}): Promise<{ entity: StoryEntityRecord | null; evidenceCount: number }> {
  const blob = await getBookBlob(options.book.id);
  if (!blob) return { entity: options.existingEntity ?? null, evidenceCount: 0 };

  const chapters = await getCachedBookChapters(options.book.id, blob, options.book.format);
  const scanUpTo = Math.max(options.currentChapter, Math.min(chapters.length - 1, 2));
  const evidence = collectBookEvidenceForTerm(chapters, options.term, scanUpTo);

  if (evidence.excerpts.length === 0) {
    return { entity: options.existingEntity ?? null, evidenceCount: 0 };
  }

  const world: BookWorldBible = options.world ?? {
    genre: 'Literary Fiction',
    eraAndTimeline:
      inferBookWorldCue(options.book.title, options.book.author, evidence.excerpts.map((e) => e.text).join(' ')) ||
      'Period matching the book',
    regions: [],
    toneAndLighting: 'Natural atmospheric lighting matching the scenes',
    wardrobeRules: 'Period-accurate clothing faithful to the text',
    architectureRules: 'Authentic setting architecture from the text',
    artDirectionLock: '35mm cinematic editorial film still, rich texture, cohesive palette',
  };

  const excerptsBlock = evidence.excerpts
    .map((e) => `[Chapter ${e.chapter + 1}] ${e.text}`)
    .join('\n');

  const userPrompt = [
    `Book: "${options.book.title}" by ${options.book.author}`,
    `World / Era: ${world.eraAndTimeline} (${world.genre})`,
    `Target name/term to analyze: "${options.term}"`,
    `Excerpts from Chapters 1 through ${scanUpTo + 1}:\n${excerptsBlock}`,
  ].join('\n\n');

  let parsed: DeepEntityJson | null = null;
  const key = options.promptApiKey.trim();

  if (navigator.onLine && key && options.promptProvider === 'gemini') {
    for (const model of ['gemini-2.5-flash', 'gemini-2.0-flash']) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: DEEP_ENTITY_SYSTEM_PROMPT }] },
              contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
              generationConfig: {
                temperature: 0.15,
                responseMimeType: 'application/json',
                maxOutputTokens: 900,
              },
            }),
          },
        );
        if (res.ok) {
          const data = (await res.json()) as {
            candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          };
          parsed = parseJsonLoose(data.candidates?.[0]?.content?.parts?.[0]?.text || '') as DeepEntityJson | null;
          if (parsed) break;
        }
      } catch {
        // Try next model
      }
    }
  } else if (navigator.onLine && key && options.promptProvider === 'groq') {
    try {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${key}`,
        },
        body: JSON.stringify({
          model: 'llama-3.1-8b-instant',
          temperature: 0.15,
          max_tokens: 900,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: DEEP_ENTITY_SYSTEM_PROMPT },
            { role: 'user', content: userPrompt },
          ],
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
        parsed = parseJsonLoose(data.choices?.[0]?.message?.content || '') as DeepEntityJson | null;
      }
    } catch {
      // Fall through cleanly
    }
  } else if (navigator.onLine) {
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 10000);
      try {
        const res = await fetch('https://text.pollinations.ai/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: 'openai',
            jsonMode: true,
            messages: [
              { role: 'system', content: DEEP_ENTITY_SYSTEM_PROMPT },
              { role: 'user', content: userPrompt },
            ],
          }),
          signal: controller.signal,
        });
        if (res.ok) {
          parsed = parseJsonLoose(await res.text()) as DeepEntityJson | null;
        }
      } finally {
        window.clearTimeout(timer);
      }
    } catch {
      // Fall back to grounded local synthesis
    }
  }

  if (parsed && parsed.isEntity === false && !options.existingEntity) {
    return { entity: null, evidenceCount: evidence.totalMentions };
  }

  // Grounded offline fallback (strictly uses real excerpts, never invents fake titles)
  const type: StoryEntityType =
    parsed?.type === 'location' || options.existingEntity?.type === 'location' ? 'location' : 'character';
  const canonicalName = parsed?.canonicalName?.trim() || options.existingEntity?.canonicalName || evidence.term;
  const id = options.existingEntity?.id || slugifyEntityId(options.book.id, type, canonicalName);

  const garmentMatches = GARMENT_WORDS.filter((g) =>
    new RegExp(`\\b${g}\\b`, 'i').test(excerptsBlock),
  );
  const firstExcerpt = evidence.excerpts[0]?.text || '';
  const latestExcerpt = evidence.excerpts[evidence.excerpts.length - 1]?.text || firstExcerpt;

  const mergedAliases = Array.from(
    new Set(
      [...(options.existingEntity?.aliases ?? []), ...(parsed?.aliases ?? []), options.term.trim()]
        .filter((a) => a.length >= 2 && a.toLowerCase() !== canonicalName.toLowerCase()),
    ),
  );

  const summary =
    parsed?.bio?.trim() ||
    `Mentioned ${evidence.totalMentions} times across Chapters 1-${scanUpTo + 1}. ${firstExcerpt}`;

  const physicalTraits =
    parsed?.physicalTraits?.trim() ||
    options.existingEntity?.physicalTraits ||
    (type === 'character' ? `Grounded in book excerpts: ${latestExcerpt.slice(0, 140)}` : '');

  const outfit =
    parsed?.outfit?.trim() ||
    (garmentMatches.length > 0
      ? `${garmentMatches.slice(0, 4).join(', ')} (${world.eraAndTimeline})`
      : options.existingEntity?.wardrobeTimeline.slice(-1)[0]?.outfit || world.wardrobeRules);

  const entity: StoryEntityRecord = {
    id,
    bookId: options.book.id,
    type,
    canonicalName,
    aliases: mergedAliases,
    role: parsed?.role?.trim() || options.existingEntity?.role || (type === 'character' ? 'Character in book' : 'Location in book'),
    firstSeenChapter: Math.min(
      options.existingEntity?.firstSeenChapter ?? evidence.excerpts[0]?.chapter ?? 0,
      evidence.excerpts[0]?.chapter ?? 0,
    ),
    biosByChapter: [
      { chapter: options.currentChapter, summary },
    ],
    physicalTraits,
    wardrobeTimeline:
      type === 'character'
        ? [
            ...(options.existingEntity?.wardrobeTimeline.filter((w) => w.chapter !== options.currentChapter) ?? []),
            {
              chapter: options.currentChapter,
              outfit,
              accessories: parsed?.accessories?.trim() || undefined,
            },
          ]
        : [],
    architecture: parsed?.architecture?.trim() || options.existingEntity?.architecture,
    atmosphere: parsed?.atmosphere?.trim() || options.existingEntity?.atmosphere,
    relationships:
      parsed?.relationships && parsed.relationships.length > 0
        ? parsed.relationships
            .filter((r) => r.name && r.relation)
            .map((r) => ({ name: r.name.trim(), relation: r.relation.trim(), chapter: options.currentChapter }))
        : (options.existingEntity?.relationships ?? []),
    visualPrompt: '',
    imageBlob: options.existingEntity?.imageBlob ?? null,
    imageStatus: options.existingEntity?.imageBlob ? 'ready' : 'idle',
    imageSource: options.existingEntity?.imageSource,
    imageAttribution: options.existingEntity?.imageAttribution,
    updatedAt: Date.now(),
  };

  entity.visualPrompt = buildEntityVisualPrompt(entity, world, scanUpTo);
  await saveStoryEntity(entity);

  return { entity, evidenceCount: evidence.totalMentions };
}

function normalizeNameKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/^(mr\.?|mrs\.?|ms\.?|dr\.?|sir|lady|lord|captain|inspector|professor)\s+/i, '')
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function slugifyEntityId(bookId: string, type: StoryEntityType, canonicalName: string): string {
  const slug = normalizeNameKey(canonicalName).replace(/\s+/g, '-') || 'entity';
  return `${bookId}::${type}::${slug}`;
}

/**
 * Find a Story Bible entity matching a tapped word or selected name/alias.
 */
export function findStoryEntityByText(
  entities: StoryEntityRecord[],
  rawText: string,
): StoryEntityRecord | null {
  const clean = rawText
    .trim()
    .replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, '')
    .replace(/'s$/i, '');
  if (clean.length < 3) return null;
  const target = clean.toLowerCase();
  const normalizedTarget = normalizeNameKey(clean);

  // Exact canonical or alias match first
  for (const entity of entities) {
    if (entity.canonicalName.toLowerCase() === target) return entity;
    if (normalizeNameKey(entity.canonicalName) === normalizedTarget) return entity;
    for (const alias of entity.aliases) {
      if (alias.toLowerCase() === target || normalizeNameKey(alias) === normalizedTarget) {
        return entity;
      }
    }
  }

  // Last-name or multi-word token match (e.g., tapping "Holmes" matches "Sherlock Holmes")
  for (const entity of entities) {
    const parts = entity.canonicalName.toLowerCase().split(/\s+/);
    if (parts.some((p) => p.length >= 4 && p === target)) return entity;
  }

  return null;
}

/**
 * Produce a spoiler-safe view of an entity restricted to `chapter <= currentChapter`.
 */
export function getSpoilerSafeEntityView(
  entity: StoryEntityRecord,
  currentChapter: number,
): SpoilerSafeEntityView {
  const eligibleBios = entity.biosByChapter.filter((b) => b.chapter <= currentChapter);
  const activeBios = eligibleBios.length > 0 ? eligibleBios : entity.biosByChapter.slice(0, 1);
  const summary = activeBios.map((b) => b.summary).join(' ');

  const eligibleWardrobe = entity.wardrobeTimeline
    .filter((w) => w.chapter <= currentChapter)
    .sort((a, b) => a.chapter - b.chapter);
  const latestWardrobe =
    eligibleWardrobe[eligibleWardrobe.length - 1] ?? entity.wardrobeTimeline[0] ?? null;

  const relationships = entity.relationships.filter((r) => r.chapter <= currentChapter);

  return {
    entity,
    summary: summary || entity.role,
    currentOutfit: latestWardrobe?.outfit ?? null,
    currentAccessories: latestWardrobe?.accessories ?? null,
    wardrobeHistory: eligibleWardrobe,
    relationships,
    asOfChapter: Math.max(currentChapter, entity.firstSeenChapter),
  };
}

/**
 * Build a period-accurate visual prompt that fuses the locked World Bible,
 * the character's locked physical traits, and their chapter-specific clothes.
 */
export function buildEntityVisualPrompt(
  entity: StoryEntityRecord,
  world: BookWorldBible,
  currentChapter: number,
): string {
  const safe = getSpoilerSafeEntityView(entity, currentChapter);

  if (entity.type === 'character') {
    const outfitClause = safe.currentOutfit
      ? `wearing ${safe.currentOutfit}${safe.currentAccessories ? ` with ${safe.currentAccessories}` : ''}`
      : world.wardrobeRules;
    return [
      `Editorial character portrait of ${entity.canonicalName}`,
      entity.physicalTraits,
      outfitClause,
      `setting era: ${world.eraAndTimeline}`,
      world.toneAndLighting,
      world.artDirectionLock,
      'waist-up cinematic portrait, expressive eyes, period-accurate fabric textures, no text, no watermark',
    ]
      .filter(Boolean)
      .join(', ');
  }

  return [
    `Atmospheric establishing view of ${entity.canonicalName}`,
    entity.architecture || world.architectureRules,
    entity.atmosphere || world.toneAndLighting,
    `setting era: ${world.eraAndTimeline}`,
    world.artDirectionLock,
    'wide cinematic environmental concept art, rich architectural detail, no text, no watermark',
  ]
    .filter(Boolean)
    .join(', ');
}

interface RawExtractedCharacter {
  canonicalName: string;
  aliases?: string[];
  role?: string;
  bio?: string;
  physicalTraits?: string;
  outfit?: string;
  accessories?: string;
  relationships?: Array<{ name: string; relation: string }>;
}

interface RawExtractedLocation {
  canonicalName: string;
  aliases?: string[];
  role?: string;
  description?: string;
  architecture?: string;
  atmosphere?: string;
}

interface RawExtractionPayload {
  world?: Partial<BookWorldBible>;
  characters?: RawExtractedCharacter[];
  locations?: RawExtractedLocation[];
}

const STORY_BIBLE_SYSTEM_PROMPT = `You are a literary continuity supervisor and costume/production designer.
Analyze the provided book chapter and return STRICT JSON ONLY (no markdown fences, no commentary).
Extract ONLY facts explicitly supported by this chapter (zero spoilers from later knowledge of famous books).
JSON schema:
{
  "world": {
    "genre": "string",
    "eraAndTimeline": "specific period/year and place, e.g. Late Victorian England, c. 1889",
    "regions": ["string"],
    "toneAndLighting": "visual lighting and mood cues",
    "wardrobeRules": "era-accurate clothing and textile rules",
    "architectureRules": "era-accurate interiors and exteriors",
    "artDirectionLock": "cohesive editorial cinematic photography style"
  },
  "characters": [
    {
      "canonicalName": "Full Name",
      "aliases": ["Short name", "Title + Last name"],
      "role": "short role in story",
      "bio": "1-2 sentences describing who they are in this chapter only",
      "physicalTraits": "age, build, face, eyes, hair, posture",
      "outfit": "period-accurate clothes worn in this chapter",
      "accessories": "glasses, cane, pipe, weapon, bag, etc.",
      "relationships": [{"name": "Other Character", "relation": "companion/client/etc"}]
    }
  ],
  "locations": [
    {
      "canonicalName": "Place Name",
      "aliases": ["Short form"],
      "role": "significance in chapter",
      "description": "1-2 sentences describing this place in this chapter",
      "architecture": "buildings, furniture, stone, streets",
      "atmosphere": "fog, firelight, rain, moon, colors"
    }
  ]
}`;

function parseJsonLoose(raw: string): RawExtractionPayload | null {
  try {
    const trimmed = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start === -1 || end === -1 || end <= start) return null;
    return JSON.parse(trimmed.slice(start, end + 1)) as RawExtractionPayload;
  } catch {
    return null;
  }
}

async function extractChapterViaLlm(options: {
  book: BookRecord;
  chapter: ChapterTextSlice;
  existingWorld: BookWorldBible | null;
  existingNames: string[];
  promptProvider: PromptProvider;
  promptApiKey: string;
}): Promise<RawExtractionPayload | null> {
  if (!navigator.onLine) return null;

  // Gemini handles long chapters comfortably (up to ~5,000 words); keep Groq/keyless compact
  const charLimit = options.promptApiKey.trim() && options.promptProvider === 'gemini' ? 28000 : 8500;
  const snippet = options.chapter.text.slice(0, charLimit);
  const userPrompt = [
    `Book Title: ${options.book.title}`,
    `Author: ${options.book.author}`,
    `Chapter ${options.chapter.index + 1}: ${options.chapter.title}`,
    options.existingWorld
      ? `Existing World Bible (keep consistent): ${JSON.stringify(options.existingWorld)}`
      : 'Include the "world" object based on this opening chapter.',
    options.existingNames.length > 0
      ? `Existing canonical names (reuse exact spelling if same entity): ${options.existingNames.join(', ')}`
      : '',
    `Chapter text:\n${snippet}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const key = options.promptApiKey.trim();

  if (key && options.promptProvider === 'gemini') {
    for (const model of ['gemini-2.5-flash', 'gemini-2.0-flash']) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: STORY_BIBLE_SYSTEM_PROMPT }] },
              contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
              generationConfig: {
                temperature: 0.25,
                responseMimeType: 'application/json',
                maxOutputTokens: 2048,
              },
            }),
          },
        );
        if (res.ok) {
          const data = (await res.json()) as {
            candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          };
          const parsed = parseJsonLoose(data.candidates?.[0]?.content?.parts?.[0]?.text || '');
          if (parsed) return parsed;
        }
      } catch {
        // Try next Gemini model or fallback
      }
    }
  } else if (key && options.promptProvider === 'groq') {
    try {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${key}`,
        },
        body: JSON.stringify({
          model: 'llama-3.1-8b-instant',
          temperature: 0.25,
          max_tokens: 1500,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: STORY_BIBLE_SYSTEM_PROMPT },
            { role: 'user', content: userPrompt },
          ],
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
        const parsed = parseJsonLoose(data.choices?.[0]?.message?.content || '');
        if (parsed) return parsed;
      }
    } catch {
      // Fall through cleanly
    }
  }

  // Keyless online fallback: Pollinations text endpoint
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 14000);
    try {
      const res = await fetch('https://text.pollinations.ai/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'openai',
          jsonMode: true,
          messages: [
            { role: 'system', content: STORY_BIBLE_SYSTEM_PROMPT },
            { role: 'user', content: userPrompt },
          ],
        }),
        signal: controller.signal,
      });
      if (res.ok) {
        const parsed = parseJsonLoose(await res.text());
        if (parsed) return parsed;
      }
    } finally {
      window.clearTimeout(timer);
    }
  } catch {
    // Fall back to offline extractor
  }

  return null;
}

/**
 * Rich, spoiler-safe chapter-by-chapter baseline for the pre-loaded starter classic
 * so tapping characters and places works immediately offline on first launch.
 */
function getStarterChapterExtraction(chapterIndex: number): RawExtractionPayload {
  const world: BookWorldBible = {
    genre: 'Victorian Gothic Detective Mystery',
    eraAndTimeline: 'Late Victorian England, c. 1889 (London & Devonshire)',
    regions: ['221B Baker Street, London', 'Dartmoor, Devonshire'],
    toneAndLighting: 'Tawny gaslight fog, amber hearth firelight, pale autumn moonlight over dark moorland',
    wardrobeRules: 'Tailored 1889 British wool tweed, heavy ulster overcoats, starched collars, waistcoats, wire-rimmed spectacles',
    architectureRules: 'Victorian brick bow windows, mahogany-paneled parlors, weathered granite tors and gothic halls',
    artDirectionLock: '35mm cinematic film still, chiaroscuro lighting, rich film grain, authentic 1889 period production design',
  };

  if (chapterIndex === 0) {
    return {
      world,
      characters: [
        {
          canonicalName: 'Sherlock Holmes',
          aliases: ['Mr. Sherlock Holmes', 'Holmes'],
          role: 'Consulting Detective',
          bio: 'Sharp-eyed London consulting detective analyzing a visitor’s walking-stick over breakfast on Baker Street.',
          physicalTraits: 'Lean, angular face, sharp grey eyes, slender fingers, calm analytical gaze, late 30s',
          outfit: 'Dark charcoal Victorian house jacket over a crisp high-collared white shirt and muted waistcoat',
          accessories: 'Magnifying lens, silver coffee-pot nearby, briar pipe smoke',
          relationships: [{ name: 'Dr. John Watson', relation: 'Trusted companion & chronicler' }],
        },
        {
          canonicalName: 'Dr. John Watson',
          aliases: ['Watson'],
          role: 'Physician & Narrator',
          bio: 'Holmes’s loyal companion who examines the Penang lawyer walking-stick on the hearth-rug and attempts to deduce its owner.',
          physicalTraits: 'Sturdy build, trimmed Victorian moustache, earnest observant expression, mid-30s',
          outfit: 'Warm brown wool tweed lounge suit with waistcoat and dark silk tie',
          accessories: 'Penang lawyer walking-stick with silver band',
          relationships: [{ name: 'Sherlock Holmes', relation: 'Partner & friend' }],
        },
        {
          canonicalName: 'Dr. James Mortimer',
          aliases: ['Dr. Mortimer', 'Mortimer'],
          role: 'Country Medical Man & Client',
          bio: 'A country doctor from Devonshire who accidentally left his walking-stick the previous night and returns urgently carrying an old manuscript.',
          physicalTraits: 'Tall, thin frame, scholarly brow, anxious expression, late 30s',
          outfit: 'Damp dark Victorian wool overcoat and rumpled tweed suit',
          accessories: 'Rain-misted wire spectacles, yellowed parchment manuscript tied with faded crimson ribbon',
          relationships: [{ name: 'Sherlock Holmes', relation: 'Seeks urgent investigative counsel' }],
        },
      ],
      locations: [
        {
          canonicalName: 'Baker Street',
          aliases: ['221B Baker Street'],
          role: 'Holmes & Watson’s London sitting-room',
          description: 'A warm Victorian parlor with a tall bow window overlooking tawny London fog and clattering hansom cabs.',
          architecture: 'Tall bow window, hearth-rug, mahogany desk, bookshelves, brass calipers and porcelain tobacco jar',
          atmosphere: 'Amber firelight flickering inside against swirling yellow-brown London fog outside',
        },
      ],
    };
  }

  if (chapterIndex === 1) {
    return {
      characters: [
        {
          canonicalName: 'Hugo Baskerville',
          aliases: ['Hugo'],
          role: '18th-Century Ancestor',
          bio: 'A wild, profane ancestor whose reckless midnight ride across the Devonshire moor birthed the legend of the spectral hound.',
          physicalTraits: 'Gaunt, fierce aristocrat with wild dark hair and feverish eyes',
          outfit: '18th-century dark velvet riding coat, high leather riding boots, billowing linen cravat',
          accessories: 'Riding crop, hunting hounds at his heels',
          relationships: [{ name: 'Sir Charles Baskerville', relation: 'Distant descendant' }],
        },
        {
          canonicalName: 'Sir Charles Baskerville',
          aliases: ['Sir Charles'],
          role: 'Late Baronet of Baskerville Hall',
          bio: 'Died three weeks ago in the Yew Alley outside Baskerville Hall with a look of terror and gigantic hound footprints twenty yards away.',
          physicalTraits: 'Elderly distinguished gentleman with silver hair and pale haunted features',
          outfit: 'Formal black Victorian evening overcoat and silk scarf',
          accessories: 'Cigar ash dropped beside the moor gate',
          relationships: [{ name: 'Dr. James Mortimer', relation: 'Personal physician & friend' }],
        },
        {
          canonicalName: 'Dr. James Mortimer',
          aliases: ['Dr. Mortimer', 'Mortimer'],
          role: 'Country Medical Man',
          bio: 'Reads the eighteenth-century family curse aloud and reveals the recent newspaper cutting about Sir Charles’s mysterious death.',
          outfit: 'Dark Victorian overcoat with folded Devon County Chronicle cutting in the pocket',
          accessories: 'Eighteenth-century parchment manuscript and newsprint clipping',
        },
      ],
      locations: [
        {
          canonicalName: 'Baskerville Hall',
          aliases: ['Yew Alley'],
          role: 'Ancestral Devonshire Estate',
          description: 'An isolated gothic estate bordered by the dark Yew Alley and damp gravel paths where Sir Charles died.',
          architecture: 'Weathered granite estate walls, ruined stone archway, overhanging black yew trees, damp gravel alley',
          atmosphere: 'Chilling autumn mist beneath a pale moon, oppressive silence',
        },
        {
          canonicalName: 'Devonshire Moor',
          aliases: ['moor', 'moorland'],
          role: 'Wasteland Surrounding the Estate',
          description: 'A broad, sombre moorland cut by dark peat bogs and jagged granite monoliths.',
          architecture: 'Jagged granite tors, ancient stone monoliths, rolling dark heather',
          atmosphere: 'Drifting white ground mist, midnight moonlight, distant baying',
        },
      ],
    };
  }

  return {
    characters: [
      {
        canonicalName: 'Sir Henry Baskerville',
        aliases: ['Sir Henry'],
        role: 'Heir to Baskerville Hall',
        bio: 'The new heir arriving at Waterloo Station tomorrow morning to claim his Devonshire inheritance.',
        physicalTraits: 'Alert, square-jawed young gentleman in his early 30s with steady eyes',
        outfit: 'Crisp late-Victorian travel tweed overcoat and bowler hat',
        accessories: 'Leather Gladstone travel valise',
        relationships: [{ name: 'Sir Charles Baskerville', relation: 'Nephew & heir' }],
      },
      {
        canonicalName: 'Sherlock Holmes',
        aliases: ['Holmes'],
        role: 'Consulting Detective',
        bio: 'Studies ordnance survey maps of Dartmoor and suspects a flesh-and-blood adversary behind the superstition.',
        outfit: 'Dark Victorian evening waistcoat and rolled shirtsleeves beside the gas-lamp',
        accessories: 'Charcoal pencil, pinned ordnance survey map of Dartmoor, brass reading lamp',
      },
      {
        canonicalName: 'Dr. John Watson',
        aliases: ['Watson'],
        role: 'Physician & Investigator',
        bio: 'Prepares his revolver and warm ulster coat for the journey into the Devonshire fog.',
        outfit: 'Heavy warm wool ulster overcoat packed for Dartmoor rain',
        accessories: 'Leather notebook, oiled service revolver',
      },
    ],
    locations: [
      {
        canonicalName: 'Grimpen Mire',
        aliases: ['Dartmoor'],
        role: 'Treacherous Dartmoor Bog',
        description: 'Fourteen miles of rolling brown heather, ancient stone huts, and treacherous green bog capable of swallowing a pony whole.',
        architecture: 'Prehistoric granite huts, twin granite towers of Baskerville Hall framed by twisted black yews in the distance',
        atmosphere: 'Lashing rain, low storm clouds, sombre brown heather and bright deceptive bog moss',
      },
      {
        canonicalName: 'Marylebone Road',
        aliases: ['Waterloo Station'],
        role: 'Rain-swept London Thoroughfare',
        description: 'Wet London cobblestones where late carriages rattle past with twin brass lanterns flaring gold through the drizzle.',
        architecture: 'Wet granite cobblestones, iron streetlamps, dark Victorian facades',
        atmosphere: 'Night rain drizzle, golden carriage lamp reflections on wet stone',
      },
    ],
  };
}

/**
 * Offline fallback extractor using `compromise` NER + garment/setting lexicons
 * so any imported book still yields entities even with zero internet connection.
 */
function extractChapterOfflineNlp(
  book: BookRecord,
  chapter: ChapterTextSlice,
  existingWorld: BookWorldBible | null,
): RawExtractionPayload {
  if (book.id === STARTER_BOOK_ID) {
    return getStarterChapterExtraction(chapter.index);
  }

  const doc = nlp(chapter.text.slice(0, 14000));
  const sentences = chapter.text.split(/(?<=[.!?])\s+/);

  const worldCue = inferBookWorldCue(book.title, book.author, chapter.text.slice(0, 2000));
  const world: BookWorldBible = existingWorld ?? {
    genre: 'Literary Fiction',
    eraAndTimeline: worldCue || 'Grounded period atmosphere matching the text',
    regions: (doc.places().out('array') as string[]).slice(0, 3),
    toneAndLighting: 'Natural editorial lighting matching scene descriptions',
    wardrobeRules: worldCue
      ? `Period-accurate clothing matching ${worldCue}`
      : 'Clothing strictly faithful to details mentioned in the book',
    architectureRules: 'Architecture faithful to locations described in the chapter',
    artDirectionLock: '35mm cinematic editorial film still, natural texture, cohesive palette',
  };

  const countMap = new Map<string, { label: string; count: number; type: StoryEntityType }>();
  const addCandidate = (raw: string, type: StoryEntityType) => {
    const clean = raw.replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, '').replace(/\s+/g, ' ').trim();
    if (clean.length < 3 || clean.split(' ').length > 4) return;
    const key = normalizeNameKey(clean);
    if (!key || key.length < 3) return;
    const existing = countMap.get(key);
    if (existing) {
      existing.count += 1;
      if (clean.length > existing.label.length) existing.label = clean;
    } else {
      countMap.set(key, { label: clean, count: 1, type });
    }
  };

  for (const person of doc.people().out('array') as string[]) {
    addCandidate(person, 'character');
  }
  for (const place of doc.places().out('array') as string[]) {
    addCandidate(place, 'location');
  }

  // Detect capitalized multi-word place names ending in common location words
  const placeRegex = new RegExp(
    `\\b([A-Z][a-z]+(?:\\s+[A-Z][a-z]+){0,2}\\s+(?:${PLACE_SUFFIXES.join('|')}))\\b`,
    'gi',
  );
  let m: RegExpExecArray | null;
  while ((m = placeRegex.exec(chapter.text)) !== null) {
    if (m[1]) addCandidate(m[1], 'location');
  }

  const sorted = Array.from(countMap.values()).sort((a, b) => b.count - a.count);
  const characters: RawExtractedCharacter[] = [];
  const locations: RawExtractedLocation[] = [];

  for (const item of sorted) {
    const lower = item.label.toLowerCase();
    const mentions = sentences.filter((s) => s.toLowerCase().includes(lower)).slice(0, 3);
    const contextText = mentions.join(' ');

    if (item.type === 'character' && characters.length < 6) {
      const garmentsFound = GARMENT_WORDS.filter((g) => new RegExp(`\\b${g}\\b`, 'i').test(contextText));
      const tokens = item.label.split(/\s+/);
      const aliases = tokens.length > 1 ? [tokens[tokens.length - 1]] : [];
      characters.push({
        canonicalName: item.label,
        aliases,
        role: 'Character',
        bio: mentions[0]?.slice(0, 180) || `Appears in ${chapter.title}.`,
        physicalTraits: 'Authentic literary appearance matching chapter description',
        outfit:
          garmentsFound.length > 0
            ? `${garmentsFound.slice(0, 3).join(', ')} (${world.eraAndTimeline})`
            : world.wardrobeRules,
      });
    } else if (item.type === 'location' && locations.length < 5) {
      locations.push({
        canonicalName: item.label,
        aliases: [],
        role: 'Location',
        description: mentions[0]?.slice(0, 180) || `Featured setting in ${chapter.title}.`,
        architecture: world.architectureRules,
        atmosphere: world.toneAndLighting,
      });
    }
  }

  return { world, characters, locations };
}

function mergeExtraction(
  bookId: string,
  chapterIndex: number,
  world: BookWorldBible,
  existing: StoryEntityRecord[],
  extracted: RawExtractionPayload,
): StoryEntityRecord[] {
  const map = new Map<string, StoryEntityRecord>();
  for (const e of existing) {
    map.set(e.id, {
      ...e,
      aliases: [...e.aliases],
      biosByChapter: [...e.biosByChapter],
      wardrobeTimeline: [...e.wardrobeTimeline],
      relationships: [...e.relationships],
    });
  }

  const findExistingMatch = (type: StoryEntityType, name: string, aliases: string[]): StoryEntityRecord | null => {
    const keys = new Set([normalizeNameKey(name), ...aliases.map(normalizeNameKey)].filter(Boolean));
    for (const ent of map.values()) {
      if (ent.type !== type) continue;
      if (keys.has(normalizeNameKey(ent.canonicalName))) return ent;
      if (ent.aliases.some((a) => keys.has(normalizeNameKey(a)))) return ent;
    }
    return null;
  };

  const dedupeStrings = (arr: string[]): string[] => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const s of arr) {
      const clean = s.trim();
      if (!clean) continue;
      const k = clean.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(clean);
    }
    return out;
  };

  for (const ch of extracted.characters ?? []) {
    if (!ch.canonicalName?.trim()) continue;
    const aliases = dedupeStrings([...(ch.aliases ?? []), ch.canonicalName]);
    const match = findExistingMatch('character', ch.canonicalName, aliases);

    if (match) {
      match.aliases = dedupeStrings([...match.aliases, ...aliases]).filter(
        (a) => a.toLowerCase() !== match.canonicalName.toLowerCase(),
      );
      if (ch.bio && !match.biosByChapter.some((b) => b.chapter === chapterIndex)) {
        match.biosByChapter.push({ chapter: chapterIndex, summary: ch.bio.trim() });
      }
      if (ch.physicalTraits) {
        const nextTrait = ch.physicalTraits.trim();
        if (
          !match.physicalTraits ||
          match.physicalTraits.startsWith('Authentic literary') ||
          match.physicalTraits.startsWith('Not yet described')
        ) {
          match.physicalTraits = nextTrait;
        } else if (!match.physicalTraits.toLowerCase().includes(nextTrait.toLowerCase().slice(0, 24))) {
          match.physicalTraits = `${match.physicalTraits}; ${nextTrait}`.slice(0, 320);
        }
      }
      if (ch.outfit && !match.wardrobeTimeline.some((w) => w.chapter === chapterIndex)) {
        match.wardrobeTimeline.push({
          chapter: chapterIndex,
          outfit: ch.outfit.trim(),
          accessories: ch.accessories?.trim(),
        });
      }
      for (const rel of ch.relationships ?? []) {
        if (!rel.name || !rel.relation) continue;
        if (!match.relationships.some((r) => r.name.toLowerCase() === rel.name.toLowerCase())) {
          match.relationships.push({ name: rel.name.trim(), relation: rel.relation.trim(), chapter: chapterIndex });
        }
      }
      match.visualPrompt = buildEntityVisualPrompt(match, world, chapterIndex);
      match.updatedAt = Date.now();
    } else {
      const id = slugifyEntityId(bookId, 'character', ch.canonicalName);
      const record: StoryEntityRecord = {
        id,
        bookId,
        type: 'character',
        canonicalName: ch.canonicalName.trim(),
        aliases: aliases.filter((a) => a.toLowerCase() !== ch.canonicalName.trim().toLowerCase()),
        role: ch.role?.trim() || 'Character',
        firstSeenChapter: chapterIndex,
        biosByChapter: ch.bio ? [{ chapter: chapterIndex, summary: ch.bio.trim() }] : [],
        physicalTraits: ch.physicalTraits?.trim() || 'Authentic literary appearance matching book era',
        wardrobeTimeline: ch.outfit
          ? [{ chapter: chapterIndex, outfit: ch.outfit.trim(), accessories: ch.accessories?.trim() }]
          : [],
        relationships: (ch.relationships ?? [])
          .filter((r) => r.name && r.relation)
          .map((r) => ({ name: r.name.trim(), relation: r.relation.trim(), chapter: chapterIndex })),
        visualPrompt: '',
        imageBlob: null,
        imageStatus: 'idle',
        updatedAt: Date.now(),
      };
      record.visualPrompt = buildEntityVisualPrompt(record, world, chapterIndex);
      map.set(id, record);
    }
  }

  for (const loc of extracted.locations ?? []) {
    if (!loc.canonicalName?.trim()) continue;
    const aliases = dedupeStrings([...(loc.aliases ?? []), loc.canonicalName]);
    const match = findExistingMatch('location', loc.canonicalName, aliases);

    if (match) {
      match.aliases = dedupeStrings([...match.aliases, ...aliases]).filter(
        (a) => a.toLowerCase() !== match.canonicalName.toLowerCase(),
      );
      if (loc.description && !match.biosByChapter.some((b) => b.chapter === chapterIndex)) {
        match.biosByChapter.push({ chapter: chapterIndex, summary: loc.description.trim() });
      }
      if (loc.architecture && !match.architecture) match.architecture = loc.architecture.trim();
      if (loc.atmosphere && !match.atmosphere) match.atmosphere = loc.atmosphere.trim();
      match.visualPrompt = buildEntityVisualPrompt(match, world, chapterIndex);
      match.updatedAt = Date.now();
    } else {
      const id = slugifyEntityId(bookId, 'location', loc.canonicalName);
      const record: StoryEntityRecord = {
        id,
        bookId,
        type: 'location',
        canonicalName: loc.canonicalName.trim(),
        aliases: aliases.filter((a) => a.toLowerCase() !== loc.canonicalName.trim().toLowerCase()),
        role: loc.role?.trim() || 'Location',
        firstSeenChapter: chapterIndex,
        biosByChapter: loc.description ? [{ chapter: chapterIndex, summary: loc.description.trim() }] : [],
        physicalTraits: '',
        wardrobeTimeline: [],
        architecture: loc.architecture?.trim() || world.architectureRules,
        atmosphere: loc.atmosphere?.trim() || world.toneAndLighting,
        relationships: [],
        visualPrompt: '',
        imageBlob: null,
        imageStatus: 'idle',
        updatedAt: Date.now(),
      };
      record.visualPrompt = buildEntityVisualPrompt(record, world, chapterIndex);
      map.set(id, record);
    }
  }

  return Array.from(map.values());
}

/**
 * Progressively index unindexed chapters up to `targetChapterIndex` (plus optional lookahead)
 * and persist the locked World Bible + merged Character/Location entities in IndexedDB.
 */
export async function indexBookStoryBibleUpTo(options: {
  book: BookRecord;
  targetChapterIndex: number;
  promptProvider: PromptProvider;
  promptApiKey: string;
  forceAllLoaded?: boolean;
}): Promise<{ bible: BookStoryBibleRecord; entities: StoryEntityRecord[] } | null> {
  const blob = await getBookBlob(options.book.id);
  if (!blob) return null;

  const chapters = await extractBookChapters(blob, options.book.format);
  if (chapters.length === 0) return null;

  let bible = await getStoryBible(options.book.id);
  let entities = await listStoryEntities(options.book.id);

  const maxIndex = options.forceAllLoaded
    ? Math.min(chapters.length - 1, Math.max(options.targetChapterIndex + 2, 2))
    : Math.min(chapters.length - 1, options.targetChapterIndex);

  const alreadyIndexed = new Set(bible?.indexedChapters ?? []);
  const chaptersToProcess = chapters.filter((c) => c.index <= maxIndex && !alreadyIndexed.has(c.index));

  if (chaptersToProcess.length === 0 && bible) {
    return { bible, entities };
  }

  for (const chapter of chaptersToProcess) {
    // Use LLM extraction when user has configured Gemini/Groq (or for non-starter books online);
    // for starter classic offline/no-key, use curated spoiler-safe chapter extraction immediately.
    let extracted: RawExtractionPayload | null = null;
    if (options.promptApiKey.trim() || options.book.id !== STARTER_BOOK_ID) {
      extracted = await extractChapterViaLlm({
        book: options.book,
        chapter,
        existingWorld: bible?.world ?? null,
        existingNames: entities.map((e) => e.canonicalName),
        promptProvider: options.promptProvider,
        promptApiKey: options.promptApiKey,
      });
    }

    if (!extracted || ((extracted.characters?.length ?? 0) === 0 && (extracted.locations?.length ?? 0) === 0)) {
      extracted = extractChapterOfflineNlp(options.book, chapter, bible?.world ?? null);
    }

    const fallbackWorld: BookWorldBible = {
      genre: 'Literary Fiction',
      eraAndTimeline: inferBookWorldCue(options.book.title, options.book.author, chapter.text.slice(0, 1500)) || 'Period-accurate literary world',
      regions: [],
      toneAndLighting: 'Atmospheric cinematic natural lighting',
      wardrobeRules: 'Period-accurate garments matching the book timeline',
      architectureRules: 'Authentic architecture faithful to the story setting',
      artDirectionLock: '35mm editorial film still, rich tonal contrast, cohesive color palette',
    };

    const resolvedWorld: BookWorldBible = bible?.world ?? {
      ...fallbackWorld,
      ...(extracted.world ?? {}),
      regions: extracted.world?.regions?.length ? extracted.world.regions : fallbackWorld.regions,
    };

    entities = mergeExtraction(options.book.id, chapter.index, resolvedWorld, entities, extracted);
    alreadyIndexed.add(chapter.index);

    bible = {
      bookId: options.book.id,
      world: resolvedWorld,
      indexedChapters: Array.from(alreadyIndexed).sort((a, b) => a - b),
      totalChapters: chapters.length,
      updatedAt: Date.now(),
    };

    await saveStoryBible(bible);
    await saveStoryEntitiesBulk(entities);
  }

  return bible ? { bible, entities } : null;
}

/**
 * Generate (or regenerate) a single entity's visual portrait/location card,
 * compress it to offline WebP, and persist it into IndexedDB.
 */
export async function renderStoryEntityVisual(options: {
  entity: StoryEntityRecord;
  world: BookWorldBible;
  currentChapter: number;
  pollinationsApiKey: string;
  customNote?: string;
  onStatusChange?: (updated: StoryEntityRecord) => void;
  signal?: AbortSignal;
}): Promise<StoryEntityRecord> {
  const basePrompt = buildEntityVisualPrompt(options.entity, options.world, options.currentChapter);
  const finalPrompt = options.customNote?.trim()
    ? `${basePrompt}, ${options.customNote.trim()}`
    : basePrompt;

  const generatingRecord: StoryEntityRecord = {
    ...options.entity,
    visualPrompt: finalPrompt,
    imageStatus: 'generating',
    updatedAt: Date.now(),
  };
  await saveStoryEntity(generatingRecord);
  options.onStatusChange?.(generatingRecord);

  try {
    const rendered = await generateSceneVisual({
      prompt: finalPrompt,
      style: 'cinematic',
      framing: options.entity.type === 'character' ? 'portrait' : 'wide',
      pollinationsApiKey: options.pollinationsApiKey,
      onProgress: () => {},
      signal: options.signal,
    });
    URL.revokeObjectURL(rendered.objectUrl);

    const compressed = await compressImageForOfflinePin(rendered.blob, 640, 0.8);
    const doneRecord: StoryEntityRecord = {
      ...generatingRecord,
      imageBlob: compressed ?? rendered.blob,
      imageStatus: 'ready',
      imageSource: rendered.source,
      imageAttribution: rendered.attribution,
      updatedAt: Date.now(),
    };
    await saveStoryEntity(doneRecord);
    options.onStatusChange?.(doneRecord);
    return doneRecord;
  } catch (err) {
    if ((err as DOMException)?.name === 'AbortError') {
      const idleRecord: StoryEntityRecord = { ...generatingRecord, imageStatus: 'idle' };
      await saveStoryEntity(idleRecord);
      return idleRecord;
    }
    const errRecord: StoryEntityRecord = {
      ...generatingRecord,
      imageStatus: 'error',
      updatedAt: Date.now(),
    };
    await saveStoryEntity(errRecord);
    options.onStatusChange?.(errRecord);
    return errRecord;
  }
}
