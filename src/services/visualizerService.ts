import nlp from 'compromise';
import type { SceneAnalysis, VisualSource, VisualStyle, WikimediaReference } from '../types';

export interface VisualStyleOption {
  id: VisualStyle;
  label: string;
  shortLabel: string;
  promptSuffix: string;
}

export const VISUAL_STYLES: VisualStyleOption[] = [
  {
    id: 'cinematic',
    label: 'Cinematic Film Still',
    shortLabel: 'Film Still',
    promptSuffix:
      'cinematic 35mm film still, anamorphic lens, atmospheric chiaroscuro lighting, subtle film grain, moody depth of field, Roger Deakins cinematography',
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
    label: 'Architectural Concept Sketch',
    shortLabel: 'Concept Sketch',
    promptSuffix:
      'architectural concept sketch, fine graphite and sepia ink wash on warm textured cotton paper, crisp perspective lines, tonal light study',
  },
];

interface MoodPreset {
  keywords: string[];
  label: string;
  palette: string[];
}

const MOOD_PRESETS: MoodPreset[] = [
  {
    keywords: ['fog', 'mist', 'rain', 'drizzle', 'wet', 'storm', 'grey', 'gray', 'shadow', 'london', 'moor', 'bog', 'night', 'midnight', 'dark', 'black'],
    label: 'Nocturnal Mist & Gaslight',
    palette: ['#181B22', '#2E3540', '#5E6873', '#B89B6A', '#E4DEC9'],
  },
  {
    keywords: ['fire', 'amber', 'flame', 'hearth', 'candle', 'lamp', 'lantern', 'gold', 'glow', 'warm', 'mahogany', 'brass', 'coals', 'crimson'],
    label: 'Amber Hearth & Brass',
    palette: ['#241712', '#522E1E', '#9C5C2E', '#D89B54', '#F3E5C8'],
  },
  {
    keywords: ['sea', 'ocean', 'water', 'river', 'shore', 'wave', 'harbor', 'harbour', 'ship', 'blue', 'ice', 'snow', 'winter', 'frost'],
    label: 'Maritime Slate & Foam',
    palette: ['#13202A', '#264152', '#4E7284', '#9BB3BE', '#E7EEF0'],
  },
  {
    keywords: ['forest', 'heather', 'yew', 'garden', 'green', 'tree', 'trees', 'leaf', 'leaves', 'hill', 'meadow', 'valley', 'stone', 'granite'],
    label: 'Botanical Moss & Stone',
    palette: ['#1A241D', '#324537', '#5C705D', '#A7A690', '#EAE6D7'],
  },
  {
    keywords: ['sun', 'morning', 'dawn', 'noon', 'golden', 'desert', 'sand', 'dust', 'parchment', 'paper', 'marble', 'library'],
    label: 'Sunlit Parchment & Ochre',
    palette: ['#3A2D21', '#7A5E42', '#B79367', '#DEC8A4', '#F7F1E3'],
  },
];

const SETTING_CUES = [
  'fog', 'mist', 'rain', 'drizzle', 'storm', 'snow', 'wind', 'moon', 'moonlight', 'sunlight',
  'firelight', 'gas-lamp', 'gaslight', 'lantern', 'lamp', 'candle', 'shadow', 'shadows', 'glow',
  'amber', 'crimson', 'tawny', 'sombre', 'dark', 'midnight', 'morning', 'evening', 'twilight',
  'dawn', 'dusk', 'window', 'hearth', 'street', 'alley', 'moor', 'moorland', 'hall', 'tower',
  'towers', 'granite', 'cobblestones', 'parchment', 'desk', 'armchair', 'library', 'forest',
  'harbor', 'room', 'stair', 'archway', 'gravel', 'bog', 'heather', 'smoke', 'smoke', 'mahogany',
  'brass', 'silver', 'glass', 'iron', 'marble', 'courtyard', 'train', 'station', 'carriage', 'cab',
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
 * Tier 1: Instant & 100% offline local scene parser.
 * Extracts subjects/characters, action verbs, setting/lighting cues,
 * an atmospheric mood palette, and a ready-to-render prompt.
 */
export function analyzeSceneExcerpt(excerpt: string): SceneAnalysis {
  const cleanExcerpt = excerpt.replace(/\s+/g, ' ').trim();
  const lower = cleanExcerpt.toLowerCase();
  const doc = nlp(cleanExcerpt);

  // Subjects & characters
  const people = doc.people().out('array') as string[];
  const places = doc.places().out('array') as string[];
  const nouns = (doc.nouns().out('array') as string[])
    .map((n) => n.replace(/^(a|an|the|his|her|their|my|our|this|that|some)\s+/i, '').trim())
    .filter((n) => n.length >= 3 && n.split(' ').length <= 3);

  const subjects = uniqueClean([...people, ...nouns], 5);

  // Action verbs (filter out dull auxiliaries)
  const weakVerbs = new Set([
    'is', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did',
    'said', 'asked', 'told', 'may', 'might', 'must', 'shall', 'should', 'would', 'could', 'will',
  ]);
  const rawVerbs = (doc.verbs().out('array') as string[])
    .map((v) => v.trim())
    .filter((v) => {
      const first = v.toLowerCase().split(/\s+/)[0] ?? '';
      return v.length >= 3 && !weakVerbs.has(v.toLowerCase()) && !weakVerbs.has(first);
    });
  const actions = uniqueClean(rawVerbs, 5);

  // Setting & lighting cues
  const matchedCues: string[] = [...places];
  for (const cue of SETTING_CUES) {
    const regex = new RegExp(`\\b${cue.replace('-', '[-\\s]?')}\\b`, 'i');
    if (regex.test(cleanExcerpt)) {
      matchedCues.push(cue);
    }
  }
  const adjectives = (doc.adjectives().out('array') as string[]).filter((a) => a.length >= 4);
  const settingsAndLighting = uniqueClean([...matchedCues, ...adjectives], 6);

  // Pick atmospheric color palette based on keyword overlap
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

  // Build concise, vivid editorial visual prompt
  const subjectClause = subjects.length > 0 ? subjects.slice(0, 3).join(', ') : 'atmospheric literary scene';
  const actionClause = actions.length > 0 ? actions.slice(0, 2).join(', ') : '';
  const settingClause = settingsAndLighting.length > 0 ? settingsAndLighting.slice(0, 4).join(', ') : 'dramatic natural lighting';
  const excerptSnippet = cleanExcerpt.length > 180 ? `${cleanExcerpt.slice(0, 177)}...` : cleanExcerpt;

  const basePrompt = [
    `Literary scene depicting ${subjectClause}`,
    actionClause ? `in motion (${actionClause})` : '',
    `atmosphere of ${settingClause}`,
    `inspired by: "${excerptSnippet}"`,
  ]
    .filter(Boolean)
    .join(', ');

  // Build focused Wikimedia Commons query for Real Reference toggle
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

export function buildStyledPrompt(basePrompt: string, style: VisualStyle): string {
  const styleObj = VISUAL_STYLES.find((s) => s.id === style) ?? VISUAL_STYLES[0];
  return `${basePrompt.trim()}, ${styleObj.promptSuffix}, no text, no watermark`;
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

  // Tier 3 (Optional BYOK): gen.pollinations.ai when user supplied a personal key
  if (trimmedKey) {
    const byokUrl = `https://gen.pollinations.ai/image/${encoded}?width=768&height=512&seed=${seed}&nologo=true`;
    const controller = new AbortController();
    const onAbort = () => controller.abort();
    signal?.addEventListener('abort', onAbort, { once: true });
    const timeout = window.setTimeout(() => controller.abort(), 28000);
    try {
      const res = await fetch(byokUrl, {
        headers: { Authorization: `Bearer ${trimmedKey}` },
        signal: controller.signal,
      });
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

  // Tier 2 Primary: keyless image.pollinations.ai
  const url = `https://image.pollinations.ai/prompt/${encoded}?width=768&height=512&seed=${seed}&nologo=true`;
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  const timeout = window.setTimeout(() => controller.abort(), 25000);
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
    message: 'Pollinations busy — switching to free AI Horde crowd cluster...',
    progressPct: 12,
  });

  const submitRes = await fetch('https://aihorde.net/api/v2/generate/async', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: '0000000000',
      'Client-Agent': 'FrameRead:1.0:pwa',
    },
    body: JSON.stringify({
      prompt: fullPrompt,
      nsfw: false,
      censor_nsfw: true,
      r2: true,
      params: {
        width: 512,
        height: 512,
        steps: 20,
        cfg_scale: 7,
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
    await sleep(attempt === 0 ? 1800 : 3000, signal);

    const checkRes = await fetch(`https://aihorde.net/api/v2/generate/check/${encodeURIComponent(jobId)}`, {
      headers: { 'Client-Agent': 'FrameRead:1.0:pwa' },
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
    headers: { 'Client-Agent': 'FrameRead:1.0:pwa' },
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

  // Fallback for base64 WebP payload when r2 is disabled
  const binary = atob(imgData);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: 'image/webp' });
}

/**
 * Tier 2 + Tier 3 resilient visual generator:
 * Pollinations (optional BYOK or keyless) -> automatic AI Horde fallback.
 */
export async function generateSceneVisual(options: {
  prompt: string;
  style: VisualStyle;
  seed?: number;
  pollinationsApiKey?: string;
  onProgress: (progress: GenerationProgress) => void;
  signal?: AbortSignal;
}): Promise<GeneratedVisualResult> {
  if (!navigator.onLine) {
    throw new Error('You are currently offline. Your Tier 1 Scene Breakdown card is still ready to pin.');
  }

  const seed = options.seed ?? Math.floor(Math.random() * 999999);
  const fullPrompt = buildStyledPrompt(options.prompt, options.style);
  const apiKey = options.pollinationsApiKey ?? '';

  options.onProgress({
    phase: 'pollinations',
    message: apiKey ? 'Rendering via your Pollinations key...' : 'Rendering via keyless Pollinations...',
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
      attribution: primary.source === 'pollinations-byok' ? 'Pollinations (BYOK)' : 'Pollinations (Keyless)',
    };
  }

  // Automatic fallback to AI Horde (zero paywall)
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

/**
 * Keyless Wikimedia Commons "Real Reference" photo search.
 */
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

/**
 * Compress an image Blob or remote URL into a compact offline WebP/JPEG Blob
 * before persisting in IndexedDB Story Board.
 */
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
