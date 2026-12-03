import type { NarratorGender } from './audiobookService';

/**
 * Cloud "Studio" narrator. Streams the same natural voices to every phone,
 * so narration quality no longer depends on which TTS voices the device has.
 *
 * - Pollinations (`gen.pollinations.ai/audio`): OpenAI voices, needs a Pollinations key (pk_/sk_).
 * - Gemini TTS (`gemini-2.5-flash-preview-tts`): Google voices, needs a Gemini key (AIza...).
 */

export type CloudVoiceProvider = 'pollinations' | 'gemini';

export interface CloudVoice {
  id: string;
  label: string;
  gender: NarratorGender;
  provider: CloudVoiceProvider;
}

export const CLOUD_VOICES: CloudVoice[] = [
  { id: 'nova', label: 'Nova · warm female', gender: 'female', provider: 'pollinations' },
  { id: 'shimmer', label: 'Shimmer · soft female', gender: 'female', provider: 'pollinations' },
  { id: 'coral', label: 'Coral · bright female', gender: 'female', provider: 'pollinations' },
  { id: 'onyx', label: 'Onyx · deep male', gender: 'male', provider: 'pollinations' },
  { id: 'fable', label: 'Fable · British male storyteller', gender: 'male', provider: 'pollinations' },
  { id: 'echo', label: 'Echo · calm male', gender: 'male', provider: 'pollinations' },
  { id: 'Kore', label: 'Kore · clear female', gender: 'female', provider: 'gemini' },
  { id: 'Aoede', label: 'Aoede · breezy female', gender: 'female', provider: 'gemini' },
  { id: 'Sulafat', label: 'Sulafat · warm female', gender: 'female', provider: 'gemini' },
  { id: 'Charon', label: 'Charon · informative male', gender: 'male', provider: 'gemini' },
  { id: 'Orus', label: 'Orus · firm male', gender: 'male', provider: 'gemini' },
  { id: 'Algieba', label: 'Algieba · smooth male', gender: 'male', provider: 'gemini' },
];

export interface CloudNarratorKeys {
  pollinationsApiKey: string;
  promptProvider: 'gemini' | 'groq';
  promptApiKey: string;
}

/** Pick which cloud provider can be used with the keys the user saved in Settings. */
export function resolveCloudProvider(keys: CloudNarratorKeys): CloudVoiceProvider | null {
  if (keys.pollinationsApiKey.trim()) return 'pollinations';
  if (keys.promptProvider === 'gemini' && keys.promptApiKey.trim()) return 'gemini';
  return null;
}

/** Return all configured Studio providers in priority order so one can fail over to the other. */
export function listAvailableCloudProviders(keys: CloudNarratorKeys): CloudVoiceProvider[] {
  const list: CloudVoiceProvider[] = [];
  if (keys.pollinationsApiKey.trim()) list.push('pollinations');
  if (keys.promptProvider === 'gemini' && keys.promptApiKey.trim()) list.push('gemini');
  return list;
}

export function listCloudVoices(provider: CloudVoiceProvider, gender?: NarratorGender): CloudVoice[] {
  return CLOUD_VOICES.filter((v) => v.provider === provider && (!gender || v.gender === gender));
}

export function defaultCloudVoice(provider: CloudVoiceProvider, gender: NarratorGender): CloudVoice {
  return listCloudVoices(provider, gender)[0] ?? listCloudVoices(provider)[0];
}

/** Wrap raw little-endian 16-bit mono PCM in a WAV container so <audio> can play it. */
export function pcm16ToWavBlob(pcm: Uint8Array, sampleRate = 24000, channels = 1): Blob {
  const header = new ArrayBuffer(44);
  const view = new DataView(header);
  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };
  const byteRate = sampleRate * channels * 2;
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + pcm.byteLength, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, pcm.byteLength, true);
  const pcmCopy = new Uint8Array(pcm.byteLength);
  pcmCopy.set(pcm);
  return new Blob([header, pcmCopy], { type: 'audio/wav' });
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** 0.1s of silence, used to unlock the narrator <audio> element inside the Play tap on iOS. */
export function createSilentWavUrl(): string {
  return URL.createObjectURL(pcm16ToWavBlob(new Uint8Array(4800), 24000, 1));
}

export class CloudNarrationError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
  ) {
    super(message);
    this.name = 'CloudNarrationError';
  }
}

async function synthesizePollinations(text: string, voice: string, key: string, signal?: AbortSignal): Promise<Blob> {
  // Replace slashes/newlines so URL path segments never trigger 400/404 on edge proxies
  const safePathText = text.replace(/[/\\]+/g, ' ').replace(/\s+/g, ' ').trim();
  const url =
    `https://gen.pollinations.ai/audio/${encodeURIComponent(safePathText)}` +
    `?voice=${encodeURIComponent(voice)}&key=${encodeURIComponent(key)}`;
  const res = await fetch(url, { signal });
  const type = res.headers.get('content-type') || '';
  if (res.ok && type.startsWith('audio/')) {
    const blob = await res.blob();
    if (blob.size > 256) return blob;
  }

  // Fallback to Pollinations OpenAI-compatible POST endpoint if GET path failed
  try {
    const postRes = await fetch(
      `https://gen.pollinations.ai/v1/audio/speech?key=${encodeURIComponent(key)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal,
        body: JSON.stringify({
          model: 'openai-audio',
          input: safePathText,
          voice,
        }),
      },
    );
    const postType = postRes.headers.get('content-type') || '';
    if (postRes.ok && postType.startsWith('audio/')) {
      const postBlob = await postRes.blob();
      if (postBlob.size > 256) return postBlob;
    }
  } catch {
    // Fall through to original error reporting
  }

  let detail = '';
  try {
    const body = (await res.json()) as { error?: { message?: string } };
    detail = body.error?.message ?? '';
  } catch {
    // Non-JSON error body
  }
  throw new CloudNarrationError(detail || `Pollinations voice returned HTTP ${res.status}`, res.status);
}

async function synthesizeGemini(text: string, voice: string, key: string, signal?: AbortSignal): Promise<Blob> {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent?key=${encodeURIComponent(key)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({
        contents: [
          {
            parts: [{ text: `Read this aloud as a calm, expressive audiobook narrator:\n\n${text}` }],
          },
        ],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
        },
      }),
    },
  );
  if (!res.ok) {
    let detail = '';
    try {
      const body = (await res.json()) as { error?: { message?: string } };
      detail = body.error?.message ?? '';
    } catch {
      // Non-JSON error body
    }
    throw new CloudNarrationError(detail || `Gemini voice returned HTTP ${res.status}`, res.status);
  }
  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ inlineData?: { data?: string; mimeType?: string } }> } }>;
  };
  const inline = data.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
  if (!inline?.data) throw new CloudNarrationError('Gemini returned no audio', res.status);
  const rateMatch = inline.mimeType?.match(/rate=(\d+)/);
  return pcm16ToWavBlob(base64ToBytes(inline.data), rateMatch ? Number(rateMatch[1]) : 24000, 1);
}

/**
 * Small in-memory cache so the player can prefetch the next sentences while the
 * current one plays. Keeps the last 16 clips (a few MB at most).
 */
export class CloudNarrationCache {
  private readonly entries = new Map<string, Promise<Blob>>();

  constructor(private readonly maxEntries = 16) {}

  get(
    provider: CloudVoiceProvider,
    voice: string,
    text: string,
    keys: CloudNarratorKeys,
  ): Promise<Blob> {
    const cacheKey = `${provider}|${voice}|${text}`;
    const existing = this.entries.get(cacheKey);
    if (existing) {
      // Refresh LRU order
      this.entries.delete(cacheKey);
      this.entries.set(cacheKey, existing);
      return existing;
    }

    const request =
      provider === 'pollinations'
        ? synthesizePollinations(text, voice, keys.pollinationsApiKey.trim())
        : synthesizeGemini(text, voice, keys.promptApiKey.trim());

    // Drop failed requests so a retry can try again
    request.catch(() => this.entries.delete(cacheKey));

    this.entries.set(cacheKey, request);
    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
    return request;
  }

  clear(): void {
    this.entries.clear();
  }
}
