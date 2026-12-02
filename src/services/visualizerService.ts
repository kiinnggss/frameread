import nlp from 'compromise';
import type {
  PinnedSceneRecord,
  PromptProvider,
  SceneAnalysis,
  VisualFraming,
  VisualSource,
  VisualStyle,
  WikimediaReference,
} from '../types';

export interface VisualStyleOption {
  id: VisualStyle;
  label: string;
  shortLabel: string;
  promptSuffix: string;
}

export interface VisualFramingOption {
  id: VisualFraming;
  label: string;
  promptCue: string;
}

export const VISUAL_STYLES: VisualStyleOption[] = [
  {
    id: 'cinematic',
    label: 'Cinematic Film Still',
    shortLabel: 'Film Still',
    promptSuffix:
      'cinematic 35mm film still, anamorphic lens, atmospheric chiaroscuro lighting, subtle Kodak film grain, rich shadow detail, Roger Deakins cinematography',
  },
  {
    id: 'bookplate',
    label: 'Folio Bookplate',
    shortLabel: 'Bookplate',
    promptSuffix:
      'fine-press literary bookplate illustration, oil wash and fine engraving ink, painterly textures, museum print lighting, Folio Society editorial art',
  },
  {
    id: 'graphic-novel',
    label: 'Graphic Novel',
    shortLabel: 'Graphic Novel',
    promptSuffix:
      'editorial graphic novel illustration, expressive ink linework, rich gouache washes, dramatic shadows, European bande dessinee print texture',
  },
  {
    id: 'architectural',
    label: 'Concept Sketch',
    shortLabel: 'Sketch',
    promptSuffix:
      'architectural concept sketch, fine graphite and sepia ink wash on warm textured cotton paper, crisp perspective lines, tonal light study',
  },
];

export const VISUAL_FRAMINGS: VisualFramingOption[] = [
  {
    id: 'wide',
    label: 'Wide Shot',
    promptCue: 'wide establishing shot, atmospheric depth, environmental storytelling',
  },
  {
    id: 'portrait',
    label: 'Character',
    promptCue: 'medium close-up character study, expressive face, shallow depth of field',
  },
  {
    id: 'detail',
    label: 'Mood Detail',
    promptCue: 'intimate still-life close-up, tactile textures, dramatic side lighting',
  },
];

const NEGATIVE_PROMPT =
  'text, letters, typography, speech bubble, comic panel border, watermark, signature, logo, blurry, lowres, deformed hands, extra limbs, modern smartphone, plastic CGI';

interface MoodPreset {
  keywords: string[];
  label: string;
  lightingCue: string;
  palette: string[];
}

const MOOD_PRESETS: MoodPreset[] = [
  {
    keywords: ['fog', 'mist', 'rain', 'drizzle', 'wet', 'storm', 'grey', 'gray', 'shadow', 'london', 'moor', 'bog', 'night', 'midnight', 'dark', 'black'],
    label: 'Nocturnal Mist & Gaslight',
    lightingCue: 'diffused fog, wet reflections, moody cool-to-warm contrast',
    palette: ['#181B22', '#2E3540', '#5E6873', '#B89B6A', '#E4DEC9'],
  },
  {
    keywords: ['fire', 'amber', 'flame', 'hearth', 'candle', 'lamp', 'lantern', 'gold', 'glow', 'warm', 'mahogany', 'brass', 'coals', 'crimson'],
    label: 'Amber Hearth & Brass',
    lightingCue: 'warm tungsten firelight, deep walnut shadows, golden highlights',
    palette: ['#241712', '#522E1E', '#9C5C2E', '#D89B54', '#F3E5C8'],
  },
  {
    keywords: ['sea', 'ocean', 'water', 'river', 'shore', 'wave', 'harbor', 'harbour', 'ship', 'blue', 'ice', 'snow', 'winter', 'frost'],
    label: 'Maritime Slate & Foam',
    lightingCue: 'overcast maritime daylight, crisp silver mist, slate blues',
    palette: ['#13202A', '#264152', '#4E7284', '#9BB3BE', '#E7EEF0'],
  },
  {
    keywords: ['forest', 'heather', 'yew', 'garden', 'green', 'tree', 'trees', 'leaf', 'leaves', 'hill', 'meadow', 'valley', 'stone', 'granite'],
    label: 'Botanical Moss & Stone',
    lightingCue: 'dappled overcast light, weathered stone textures, muted moss greens',
    palette: ['#1A241D', '#324537', '#5C705D', '#A7A690', '#EAE6D7'],
  },
  {
    keywords: ['sun', 'morning', 'dawn', 'noon', 'golden', 'desert', 'sand', 'dust', 'parchment', 'paper', 'marble', 'library'],
    label: 'Sunlit Parchment & Ochre',
    lightingCue: 'soft morning window light, warm dust motes, ochre and parchment tones',
    palette: ['#3A2D21', '#7A5E42', '#B79367', '#DEC8A4', '#F7F1E3'],
  },
];

const SETTING_CUES = [
  'fog', 'mist', 'rain', 'drizzle', 'storm', 'snow', 'wind', 'moon', 'moonlight', 'sunlight',
  'firelight', 'gas-lamp', 'gaslight', 'lantern', 'lamp', 'candle', 'shadow', 'shadows', 'glow',
  'amber', 'crimson', 'tawny', 'sombre', 'dark', 'midnight', 'morning', 'evening', 'twilight',
  'dawn', 'dusk', 'window', 'hearth', 'street', 'alley', 'moor', 'moorland', 'hall', 'tower',
  'towers', 'granite', 'cobblestones', 'parchment', 'desk', 'armchair', 'library', 'forest',
  'harbor', 'room', 'stair', 'archway', 'gravel', 'bog', 'heather', 'smoke', 'mahogany',
  'brass', 'silver', 'glass', 'iron', 'marble', 'courtyard', 'train', 'station', 'carriage', 'cab',
  'streetlamps', 'spectacles', 'cloak', 'overcoat', 'hound', 'horses',
];

function uniqueClean(items: string[], max = 6): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const clean = raw
      .replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!clean || clean.length < 2) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= max) break;
  }
  return out;
}

/**
 * Strip dialogue attribution and non-visual prose filler so image generators
 * receive concrete visual subjects, scenery, and lighting instead of text to render.
 */
function distillVisualDescription(excerpt: string): string {
  return excerpt
    .replace(/[""“”]/g, '')
    .replace(/\b(he|she|they|i)\s+(said|asked|replied|whispered|murmured|observed|wrote|thought|confessed|added)\b[^.,;!?]*/gi, '')
    .replace(/\b(said|asked|replied)\s+[A-Z][a-z]+\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Tier 1: Instant & 100% offline local scene parser.
 */
export function analyzeSceneExcerpt(excerpt: string): SceneAnalysis {
  const cleanExcerpt = excerpt.replace(/\s+/g, ' ').trim();
  const visualProse = distillVisualDescription(cleanExcerpt) || cleanExcerpt;
  const lower = cleanExcerpt.toLowerCase();
  const doc = nlp(visualProse);

  const people = doc.people().out('array') as string[];
  const places = doc.places().out('array') as string[];

  // Capture rich adjective+noun visual phrases (e.g., "tawny London fog", "mahogany desk", "blazing eyes")
  const visualPhrases = (doc.match('#Adjective+ #Noun+').out('array') as string[])
    .map((p) => p.replace(/^(a|an|the|his|her|their|my|our|this|that)\s+/i, '').trim())
    .filter((p) => p.length >= 5 && p.split(' ').length <= 4);

  const nouns = (doc.nouns().out('array') as string[])
    .map((n) => n.replace(/^(a|an|the|his|her|their|my|our|this|that|some)\s+/i, '').trim())
    .filter((n) => n.length >= 3 && n.split(' ').length <= 3);

  const subjects = uniqueClean([...people, ...visualPhrases, ...nouns], 5);

  const weakVerbs = new Set([
    'is', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did',
    'said', 'asked', 'told', 'whispered', 'murmured', 'observed', 'wrote', 'may', 'might', 'must',
    'shall', 'should', 'would', 'could', 'will', 'think', 'know',
  ]);
  const rawVerbs = (doc.verbs().out('array') as string[])
    .map((v) => v.trim())
    .filter((v) => {
      const first = v.toLowerCase().split(/\s+/)[0] ?? '';
      return v.length >= 3 && !weakVerbs.has(v.toLowerCase()) && !weakVerbs.has(first);
    });
  const actions = uniqueClean(rawVerbs, 5);

  const matchedCues: string[] = [...places];
  for (const cue of SETTING_CUES) {
    const regex = new RegExp(`\\b${cue.replace('-', '[-\\s]?')}\\b`, 'i');
    if (regex.test(cleanExcerpt)) {
      matchedCues.push(cue);
    }
  }
  const adjectives = (doc.adjectives().out('array') as string[]).filter((a) => a.length >= 4);
  const settingsAndLighting = uniqueClean([...matchedCues, ...adjectives], 6);

  let bestPreset = MOOD_PRESETS[0];
  let bestScore = -1;
  for (const preset of MOOD_PRESETS) {
    let score = 0;
    for (const kw of preset.keywords) {
      if (lower.includes(kw)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestPreset = preset;
    }
  }

  // Construct a crisp, visual-only prompt (no quoted dialogue or abstract narration)
  const leadVisuals = uniqueClean([...visualPhrases, ...people, ...nouns], 5).join(', ');
  const actionVisuals = actions.slice(0, 2).join(', ');
  const envVisuals = uniqueClean([...places, ...matchedCues], 5).join(', ');

  const basePrompt = [
    leadVisuals || visualProse.slice(0, 120),
    actionVisuals ? `action: ${actionVisuals}` : '',
    envVisuals ? `setting: ${envVisuals}` : '',
    bestPreset.lightingCue,
  ]
    .filter(Boolean)
    .join(', ');

  const referenceTerms = uniqueClean([...places, ...matchedCues, ...nouns], 4);
  const referenceQuery =
    referenceTerms.length > 0 ? referenceTerms.slice(0, 3).join(' ') : cleanExcerpt.split(/\s+/).slice(0, 4).join(' ');

  return {
    excerpt: cleanExcerpt,
    subjects: subjects.length > 0 ? subjects : ['Scene Subject'],
    actions: actions.length > 0 ? actions : ['Still moment'],
    settingsAndLighting: settingsAndLighting.length > 0 ? settingsAndLighting : ['Ambient light'],
    moodLabel: bestPreset.label,
    palette: bestPreset.palette,
    basePrompt,
    referenceQuery,
  };
}

export function buildStyledPrompt(
  basePrompt: string,
  style: VisualStyle,
  framing: VisualFraming = 'wide',
  memoryNotes: string[] = [],
  worldCue = '',
): string {
  const styleObj = VISUAL_STYLES.find((s) => s.id === style) ?? VISUAL_STYLES[0];
  const framingObj = VISUAL_FRAMINGS.find((f) => f.id === framing) ?? VISUAL_FRAMINGS[0];
  const continuityClause =
    memoryNotes.length > 0 ? `visual continuity: ${memoryNotes.join('; ')}` : '';
  return [
    framingObj.promptCue,
    basePrompt.trim(),
    continuityClause,
    worldCue,
    styleObj.promptSuffix,
    'highly detailed, cohesive composition, no text, no watermark',
  ]
    .filter(Boolean)
    .join(', ');
}

export interface VisualMemoryItem {
  id: string;
  label: string;
  category: PinnedSceneRecord['category'];
  summary: string;
  matchedInExcerpt: boolean;
}

/**
 * Infer period / world visual anchor from book metadata and excerpt so the
 * image model keeps costumes, architecture, and props period-accurate.
 */
export function inferBookWorldCue(bookTitle: string, bookAuthor: string, excerpt: string): string {
  const combined = `${bookTitle} ${bookAuthor} ${excerpt}`.toLowerCase();
  if (
    /(sherlock|baskerville|conan doyle|baker street|hansom|gas-lamp|gaslight|victorian|dickens|dartmoor|ulster|telegraph|overcoat)/.test(
      combined,
    )
  ) {
    return 'late 19th-century Victorian era aesthetic, period-accurate clothing and architecture';
  }
  if (/(starship|spaceship|orbit|android|cyber|neon|hologram|laser|station)/.test(combined)) {
    return 'grounded atmospheric sci-fi production design';
  }
  if (/(castle|sword|knight|kingdom|tavern|cloak|dragon|citadel|parchment)/.test(combined)) {
    return 'grounded historical fantasy atmosphere, weathered natural materials';
  }
  if (/(ship|frigate|schooner|harbor|harbour|whaler|mast|sail)/.test(combined)) {
    return 'classic maritime period atmosphere, weathered timber and salt mist';
  }
  return '';
}

/**
 * Extract reusable visual continuity items from previously pinned Cast & Scenes
 * records in the same book, flagging any whose names appear in the new excerpt.
 */
export function getBookVisualMemory(excerpt: string, pinnedScenes: PinnedSceneRecord[]): VisualMemoryItem[] {
  const lowerExcerpt = excerpt.toLowerCase();
  const items: VisualMemoryItem[] = [];

  for (const scene of pinnedScenes) {
    if (scene.category !== 'Character' && scene.category !== 'Location') continue;
    const label = (scene.label || scene.prompt.split(',')[0] || scene.category).trim().slice(0, 42);
    const summary = (scene.visualSummary || scene.prompt).trim().slice(0, 140);
    if (!label || !summary) continue;

    const tokens = label
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length >= 3);
    const matchedInExcerpt = tokens.some((t) => lowerExcerpt.includes(t));

    items.push({
      id: scene.id,
      label,
      category: scene.category,
      summary,
      matchedInExcerpt,
    });
  }

  return items.sort((a, b) => Number(b.matchedInExcerpt) - Number(a.matchedInExcerpt));
}

export interface DirectorEnhanceResult {
  prompt: string;
  providerLabel: string;
}

const DIRECTOR_SYSTEM_PROMPT =
  'You are a film director and concept artist. Rewrite the provided book passage into one concise, vivid visual image-generation prompt (35 to 55 words). Describe ONLY visible subjects, physical details, clothing/era, environment, lighting, atmosphere, and composition. Never include dialogue, quotes, character thoughts, or instructions to render text. Output ONLY the prompt sentence, nothing else.';

function cleanDirectorOutput(raw: string): string {
  return raw
    .replace(/^["'`\s]+|["'`\s]+$/g, '')
    .replace(/^(prompt|visual prompt|scene)\s*:\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * 1-Click Director Prompt Enhancer:
 * 1. Optional BYOK Gemini (free tier) or Groq (free tier) when configured in Settings
 * 2. Keyless Pollinations Text endpoint fallback
 * 3. Offline local visual synthesizer fallback
 */
export async function enhanceScenePromptWithDirector(options: {
  excerpt: string;
  bookTitle: string;
  bookAuthor: string;
  style: VisualStyle;
  framing: VisualFraming;
  memoryNotes: string[];
  promptProvider: PromptProvider;
  promptApiKey: string;
  signal?: AbortSignal;
}): Promise<DirectorEnhanceResult> {
  const worldCue = inferBookWorldCue(options.bookTitle, options.bookAuthor, options.excerpt);
  const styleObj = VISUAL_STYLES.find((s) => s.id === options.style) ?? VISUAL_STYLES[0];
  const framingObj = VISUAL_FRAMINGS.find((f) => f.id === options.framing) ?? VISUAL_FRAMINGS[0];

  const userMessage = [
    `Book: "${options.bookTitle}" by ${options.bookAuthor}`,
    worldCue ? `World/Era: ${worldCue}` : '',
    `Style: ${styleObj.label}, Framing: ${framingObj.label}`,
    options.memoryNotes.length > 0 ? `Established visual continuity: ${options.memoryNotes.join(' | ')}` : '',
    `Passage: ${options.excerpt}`,
  ]
    .filter(Boolean)
    .join('\n');

  const key = options.promptApiKey.trim();

  if (navigator.onLine && key) {
    if (options.promptProvider === 'gemini') {
      for (const model of ['gemini-2.5-flash', 'gemini-2.0-flash']) {
        try {
          const res = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                systemInstruction: { parts: [{ text: DIRECTOR_SYSTEM_PROMPT }] },
                contents: [{ role: 'user', parts: [{ text: userMessage }] }],
                generationConfig: { temperature: 0.65, maxOutputTokens: 160 },
              }),
              signal: options.signal,
            },
          );
          if (res.ok) {
            const data = (await res.json()) as {
              candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
            };
            const text = cleanDirectorOutput(data.candidates?.[0]?.content?.parts?.[0]?.text || '');
            if (text.length > 20) {
              return { prompt: text, providerLabel: `Gemini (${model.replace('gemini-', '')})` };
            }
          }
        } catch {
          if (options.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
        }
      }
    } else if (options.promptProvider === 'groq') {
      try {
        const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${key}`,
          },
          body: JSON.stringify({
            model: 'llama-3.1-8b-instant',
            temperature: 0.65,
            max_tokens: 140,
            messages: [
              { role: 'system', content: DIRECTOR_SYSTEM_PROMPT },
              { role: 'user', content: userMessage },
            ],
          }),
          signal: options.signal,
        });
        if (res.ok) {
          const data = (await res.json()) as {
            choices?: Array<{ message?: { content?: string } }>;
          };
          const text = cleanDirectorOutput(data.choices?.[0]?.message?.content || '');
          if (text.length > 20) {
            return { prompt: text, providerLabel: 'Groq Director' };
          }
        }
      } catch {
        if (options.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      }
    }
  }

  // Keyless fallback: Pollinations Text API
  if (navigator.onLine) {
    try {
      const controller = new AbortController();
      const onAbort = () => controller.abort();
      options.signal?.addEventListener('abort', onAbort, { once: true });
      const timer = window.setTimeout(() => controller.abort(), 14000);
      try {
        const res = await fetch('https://text.pollinations.ai/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messages: [
              { role: 'system', content: DIRECTOR_SYSTEM_PROMPT },
              { role: 'user', content: userMessage },
            ],
            model: 'openai',
          }),
          signal: controller.signal,
        });
        if (res.ok) {
          const text = cleanDirectorOutput(await res.text());
          if (text.length > 20 && text.length < 700 && !text.startsWith('<')) {
            return { prompt: text, providerLabel: 'Pollinations Director (Keyless)' };
          }
        }
      } finally {
        window.clearTimeout(timer);
        options.signal?.removeEventListener('abort', onAbort);
      }
    } catch {
      if (options.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    }
  }

  // Offline / rate-limit fallback: enriched local scene synthesis
  const local = analyzeSceneExcerpt(options.excerpt);
  const enriched = [
    framingObj.promptCue,
    local.basePrompt,
    options.memoryNotes.length > 0 ? options.memoryNotes.join(', ') : '',
    worldCue,
  ]
    .filter(Boolean)
    .join(', ');

  return { prompt: enriched, providerLabel: 'Local Director (Offline)' };
}

export interface GenerationProgress {
  phase: 'pollinations' | 'aihorde-submit' | 'aihorde-queue' | 'downloading' | 'done';
  message: string;
  queuePosition?: number;
  waitTimeSec?: number;
  progressPct?: number;
}

export interface GeneratedVisualResult {
  blob: Blob;
  objectUrl: string;
  source: VisualSource;
  seed: number;
  usedFallback: boolean;
  attribution: string;
}

async function tryPollinations(
  fullPrompt: string,
  seed: number,
  apiKey: string,
  signal?: AbortSignal,
): Promise<{ blob: Blob; source: VisualSource } | null> {
  const encoded = encodeURIComponent(fullPrompt);
  const trimmedKey = apiKey.trim();

  // Tier 3 (Optional BYOK): gen.pollinations.ai via ?key= query param (avoids CORS preflight)
  if (trimmedKey) {
    for (const modelParam of ['&model=flux', '']) {
      const byokUrl = `https://gen.pollinations.ai/image/${encoded}?width=768&height=512&seed=${seed}${modelParam}&nologo=true&key=${encodeURIComponent(trimmedKey)}`;
      const controller = new AbortController();
      const onAbort = () => controller.abort();
      signal?.addEventListener('abort', onAbort, { once: true });
      const timeout = window.setTimeout(() => controller.abort(), 16000);
      try {
        const res = await fetch(byokUrl, { signal: controller.signal });
        if (res.ok && (res.headers.get('content-type') || '').startsWith('image/')) {
          const blob = await res.blob();
          if (blob.size > 1024) {
            return { blob, source: 'pollinations-byok' };
          }
        }
      } catch {
        if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      } finally {
        window.clearTimeout(timeout);
        signal?.removeEventListener('abort', onAbort);
      }
    }
  }

  // Tier 2 Primary: keyless image.pollinations.ai (snappy 512x512, 9s fast-fail to AI Horde)
  const url = `https://image.pollinations.ai/prompt/${encoded}?width=512&height=512&seed=${seed}&model=flux&nologo=true`;
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  const timeout = window.setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (res.status === 402 || res.status === 429 || !res.ok) {
      return null;
    }
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.startsWith('image/')) {
      return null;
    }
    const blob = await res.blob();
    if (blob.size < 1024) return null;
    return { blob, source: 'pollinations' };
  } catch {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    return null;
  } finally {
    window.clearTimeout(timeout);
    signal?.removeEventListener('abort', onAbort);
  }
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

interface AiHordeAsyncResponse {
  id?: string;
  message?: string;
}

interface AiHordeCheckResponse {
  done?: boolean;
  faulted?: boolean;
  is_possible?: boolean;
  queue_position?: number;
  wait_time?: number;
  processing?: number;
}

interface AiHordeStatusResponse {
  done?: boolean;
  generations?: Array<{
    img?: string;
    model?: string;
  }>;
}

async function generateViaAiHorde(
  fullPrompt: string,
  seed: number,
  onProgress: (progress: GenerationProgress) => void,
  signal?: AbortSignal,
): Promise<Blob> {
  onProgress({
    phase: 'aihorde-submit',
    message: 'Pollinations busy, switching to free AI Horde cluster...',
    progressPct: 12,
  });

  const submitRes = await fetch('https://aihorde.net/api/v2/generate/async', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: '0000000000',
      'Client-Agent': 'FrameRead:1.1:pwa',
    },
    body: JSON.stringify({
      prompt: `${fullPrompt} ### ${NEGATIVE_PROMPT}`,
      nsfw: false,
      censor_nsfw: true,
      r2: true,
      params: {
        width: 512,
        height: 512,
        steps: 10,
        cfg_scale: 7,
        sampler_name: 'k_euler_a',
        karras: true,
        n: 1,
        seed: String(seed),
      },
    }),
    signal,
  });

  if (!submitRes.ok) {
    throw new Error(`AI Horde unavailable (HTTP ${submitRes.status}).`);
  }

  const submitted = (await submitRes.json()) as AiHordeAsyncResponse;
  if (!submitted.id) {
    throw new Error(submitted.message || 'AI Horde did not return a job ID.');
  }

  const jobId = submitted.id;
  const maxPolls = 45;

  for (let attempt = 0; attempt < maxPolls; attempt++) {
    await sleep(attempt === 0 ? 1000 : 1600, signal);

    const checkRes = await fetch(`https://aihorde.net/api/v2/generate/check/${encodeURIComponent(jobId)}`, {
      headers: { 'Client-Agent': 'FrameRead:1.1:pwa' },
      signal,
    });
    if (!checkRes.ok) continue;

    const check = (await checkRes.json()) as AiHordeCheckResponse;
    if (check.faulted || check.is_possible === false) {
      throw new Error('AI Horde could not fulfill this render right now.');
    }

    if (check.done) {
      break;
    }

    const waitSec = check.wait_time ?? 0;
    const queuePos = check.queue_position ?? 0;
    const pct = check.processing
      ? Math.min(88, 55 + attempt * 3)
      : Math.min(54, 18 + Math.round((attempt / maxPolls) * 35));

    onProgress({
      phase: 'aihorde-queue',
      queuePosition: queuePos,
      waitTimeSec: waitSec,
      progressPct: pct,
      message: check.processing
        ? 'AI Horde worker is painting your scene...'
        : `AI Horde queue #${queuePos}${waitSec > 0 ? ` · ~${waitSec}s` : ''}`,
    });
  }

  onProgress({
    phase: 'downloading',
    message: 'Fetching finished frame...',
    progressPct: 92,
  });

  const statusRes = await fetch(`https://aihorde.net/api/v2/generate/status/${encodeURIComponent(jobId)}`, {
    headers: { 'Client-Agent': 'FrameRead:1.1:pwa' },
    signal,
  });

  if (!statusRes.ok) {
    throw new Error('Could not retrieve completed image from AI Horde.');
  }

  const status = (await statusRes.json()) as AiHordeStatusResponse;
  const imgData = status.generations?.[0]?.img;
  if (!imgData) {
    throw new Error('AI Horde timed out before returning an image.');
  }

  if (imgData.startsWith('http://') || imgData.startsWith('https://')) {
    const imgRes = await fetch(imgData, { signal });
    if (!imgRes.ok) throw new Error('Failed to download AI Horde image.');
    return await imgRes.blob();
  }

  const binary = atob(imgData);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: 'image/webp' });
}

export async function generateSceneVisual(options: {
  prompt: string;
  style: VisualStyle;
  framing?: VisualFraming;
  memoryNotes?: string[];
  worldCue?: string;
  seed?: number;
  pollinationsApiKey?: string;
  onProgress: (progress: GenerationProgress) => void;
  signal?: AbortSignal;
}): Promise<GeneratedVisualResult> {
  if (!navigator.onLine) {
    throw new Error('You are currently offline. Your Tier 1 Scene Breakdown card is still ready to pin.');
  }

  const seed = options.seed ?? Math.floor(Math.random() * 999999);
  const fullPrompt = buildStyledPrompt(
    options.prompt,
    options.style,
    options.framing ?? 'wide',
    options.memoryNotes ?? [],
    options.worldCue ?? '',
  );
  const apiKey = options.pollinationsApiKey ?? '';

  options.onProgress({
    phase: 'pollinations',
    message: apiKey ? 'Rendering Flux frame via your key...' : 'Rendering Flux frame via Pollinations...',
    progressPct: 24,
  });

  const primary = await tryPollinations(fullPrompt, seed, apiKey, options.signal);
  if (primary) {
    options.onProgress({ phase: 'done', message: 'Ready', progressPct: 100 });
    return {
      blob: primary.blob,
      objectUrl: URL.createObjectURL(primary.blob),
      source: primary.source,
      seed,
      usedFallback: false,
      attribution: primary.source === 'pollinations-byok' ? 'Pollinations Flux (BYOK)' : 'Pollinations Flux (Keyless)',
    };
  }

  const hordeBlob = await generateViaAiHorde(fullPrompt, seed, options.onProgress, options.signal);
  options.onProgress({ phase: 'done', message: 'Ready', progressPct: 100 });
  return {
    blob: hordeBlob,
    objectUrl: URL.createObjectURL(hordeBlob),
    source: 'aihorde',
    seed,
    usedFallback: true,
    attribution: 'AI Horde (Free Volunteer Cluster)',
  };
}

interface WikimediaApiResponse {
  query?: {
    pages?: Record<
      string,
      {
        pageid: number;
        title: string;
        imageinfo?: Array<{
          url?: string;
          thumburl?: string;
          mime?: string;
          extmetadata?: {
            ImageDescription?: { value?: string };
            Artist?: { value?: string };
            LicenseShortName?: { value?: string };
          };
        }>;
      }
    >;
  };
}

function stripHtml(html: string | undefined): string {
  if (!html) return '';
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

export async function searchWikimediaReferences(query: string, signal?: AbortSignal): Promise<WikimediaReference[]> {
  if (!navigator.onLine) {
    throw new Error('Wikimedia Commons search requires an internet connection.');
  }

  const trimmed = query.trim();
  if (!trimmed) return [];

  const params = new URLSearchParams({
    action: 'query',
    generator: 'search',
    gsrnamespace: '6',
    gsrsearch: `${trimmed} filetype:bitmap`,
    gsrlimit: '8',
    prop: 'imageinfo',
    iiprop: 'url|extmetadata|mime',
    iiurlwidth: '720',
    format: 'json',
    origin: '*',
  });

  const res = await fetch(`https://commons.wikimedia.org/w/api.php?${params.toString()}`, { signal });
  if (!res.ok) {
    throw new Error(`Wikimedia Commons returned HTTP ${res.status}.`);
  }

  const data = (await res.json()) as WikimediaApiResponse;
  const pages = data.query?.pages ? Object.values(data.query.pages) : [];

  const results: WikimediaReference[] = [];
  for (const page of pages) {
    const info = page.imageinfo?.[0];
    if (!info || !info.thumburl) continue;
    if (info.mime && !info.mime.startsWith('image/')) continue;

    const cleanTitle = page.title.replace(/^File:/i, '').replace(/\.[^.]+$/, '').replace(/_/g, ' ');
    results.push({
      id: String(page.pageid),
      title: cleanTitle,
      thumbUrl: info.thumburl,
      fullUrl: info.url || info.thumburl,
      description: stripHtml(info.extmetadata?.ImageDescription?.value).slice(0, 140),
      attribution: stripHtml(info.extmetadata?.Artist?.value).slice(0, 80) || 'Wikimedia Commons contributor',
      license: stripHtml(info.extmetadata?.LicenseShortName?.value) || 'Wikimedia Commons',
    });
  }

  return results.slice(0, 6);
}

export async function compressImageForOfflinePin(input: Blob | string, maxWidth = 800, quality = 0.82): Promise<Blob | null> {
  try {
    let sourceBlob: Blob;
    if (typeof input === 'string') {
      const res = await fetch(input);
      if (!res.ok) return null;
      sourceBlob = await res.blob();
    } else {
      sourceBlob = input;
    }

    const bitmap = await createImageBitmap(sourceBlob);
    const scale = bitmap.width > maxWidth ? maxWidth / bitmap.width : 1;
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close();
      return sourceBlob;
    }
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    const compressed = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((blob) => resolve(blob), 'image/webp', quality);
    });
    if (compressed && compressed.size > 0) return compressed;

    const jpegFallback = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((blob) => resolve(blob), 'image/jpeg', quality);
    });
    return jpegFallback ?? sourceBlob;
  } catch {
    return typeof input === 'string' ? null : input;
  }
}
