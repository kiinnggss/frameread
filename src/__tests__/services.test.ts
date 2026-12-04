import { describe, expect, it } from 'vitest';
import { inferContextualPos } from '../services/dictionaryService';
import { buildFileSignature, detectBookFormat } from '../services/filePipeline';
import {
  analyzeSceneExcerpt,
  getBookVisualMemory,
  inferBookWorldCue,
} from '../services/visualizerService';
import {
  buildEntityVisualPrompt,
  collectBookEvidenceForTerm,
  findStoryEntityByText,
  getSpoilerSafeEntityView,
} from '../services/storyBibleService';
import {
  findNarrationPositionForText,
  formatVoiceDisplayName,
  inferVoiceGender,
  isRoboticOrNoveltyVoice,
  pickNarratorVoiceByGender,
  splitChapterIntoNarratableBlocks,
} from '../services/audiobookService';
import { detectSceneMood, inferBookBaselineMood } from '../services/moodMusicService';
import {
  defaultCloudVoice,
  hashAudioCacheKey,
  listAvailableCloudProviders,
  listCloudVoices,
  pcm16ToWavBlob,
  resolveCloudProvider,
} from '../services/cloudNarratorService';
import type { BookWorldBible, PinnedSceneRecord, StoryEntityRecord } from '../types';

describe('dictionaryService.inferContextualPos', () => {
  it('identifies adjective context accurately', () => {
    const res = inferContextualPos('luminous', 'He spoke with a luminous smile.');
    expect(res.pos).toBe('adjective');
  });

  it('distinguishes verb vs noun usage in context', () => {
    const asVerb = inferContextualPos('run', 'They run across the wet moorland at midnight.');
    const asNoun = inferContextualPos('hound', 'A gigantic hound stood beside the archway.');
    expect(asVerb.pos).toBe('verb');
    expect(asNoun.pos).toBe('noun');
  });
});

describe('visualizerService', () => {
  it('strips dialogue attribution and extracts subjects, cues, and palette', () => {
    const analysis = analyzeSceneExcerpt(
      '"Observe the fog," Holmes said quietly. Outside the tall bow window of Baker Street, a tawny London fog coiled around the iron streetlamps while amber firelight flickered across the mahogany desk.',
    );
    expect(analysis.palette).toHaveLength(5);
    expect(analysis.basePrompt.toLowerCase()).not.toContain('holmes said');
    expect(analysis.settingsAndLighting.some((c) => /fog|amber|firelight|window/i.test(c))).toBe(true);
  });

  it('matches pinned characters and locations in book visual memory', () => {
    const pinned: PinnedSceneRecord[] = [
      {
        id: 'p1',
        bookId: 'b1',
        label: 'Sherlock Holmes',
        visualSummary: 'Lean detective in Victorian wool coat with sharp grey eyes',
        quote: 'Holmes leaned forward.',
        prompt: 'Lean detective in Victorian coat',
        category: 'Character',
        style: 'cinematic',
        source: 'pollinations',
        imageBlob: null,
        palette: ['#181B22'],
        createdAt: 1,
      },
      {
        id: 'p2',
        bookId: 'b1',
        label: 'Baskerville Hall',
        visualSummary: 'Twin granite towers framed by twisted black yews',
        quote: 'Baskerville Hall stood on the moor.',
        prompt: 'Twin granite towers',
        category: 'Location',
        style: 'cinematic',
        source: 'pollinations',
        imageBlob: null,
        palette: ['#181B22'],
        createdAt: 2,
      },
    ];

    const matches = getBookVisualMemory('Holmes examined the map in Baker Street.', pinned);
    expect(matches[0].label).toBe('Sherlock Holmes');
    expect(matches[0].matchedInExcerpt).toBe(true);
    expect(matches[1].matchedInExcerpt).toBe(false);
  });

  it('infers Victorian period cues from Baskervilles metadata', () => {
    const cue = inferBookWorldCue('The Hound of the Baskervilles', 'Arthur Conan Doyle', 'Baker Street fog');
    expect(cue.toLowerCase()).toContain('victorian');
  });
});

describe('filePipeline helpers', () => {
  it('generates deterministic lowercase file signatures', () => {
    const a = buildFileSignature({ name: 'Book.EPUB', size: 4096, lastModified: 1700000000000 });
    const b = buildFileSignature({ name: 'book.epub', size: 4096, lastModified: 1700000000000 });
    expect(a).toBe(b);
  });

  it('detects EPUB and PDF formats by extension or MIME type', () => {
    expect(detectBookFormat('novel.epub')).toBe('epub');
    expect(detectBookFormat('paper.PDF')).toBe('pdf');
    expect(detectBookFormat('download', 'application/epub+zip')).toBe('epub');
    expect(detectBookFormat('notes.txt', 'text/plain')).toBeNull();
  });
});

describe('storyBibleService', () => {
  const world: BookWorldBible = {
    genre: 'Victorian Mystery',
    eraAndTimeline: 'Late Victorian England, c. 1889',
    regions: ['Baker Street'],
    toneAndLighting: 'Gaslight fog',
    wardrobeRules: '1889 British wool tweed and ulsters',
    architectureRules: 'Victorian brick bow windows',
    artDirectionLock: '35mm cinematic film still',
  };

  const holmes: StoryEntityRecord = {
    id: 'b1::character::sherlock-holmes',
    bookId: 'b1',
    type: 'character',
    canonicalName: 'Sherlock Holmes',
    aliases: ['Mr. Sherlock Holmes', 'Holmes'],
    role: 'Consulting Detective',
    firstSeenChapter: 0,
    biosByChapter: [
      { chapter: 0, summary: 'Examines a walking-stick on Baker Street.' },
      { chapter: 2, summary: 'Discovers the moorland conspiracy.' },
    ],
    physicalTraits: 'Lean face, sharp grey eyes',
    wardrobeTimeline: [
      { chapter: 0, outfit: 'Dark charcoal Victorian house jacket' },
      { chapter: 2, outfit: 'Heavy wool ulster overcoat', accessories: 'Deerstalker cap' },
    ],
    relationships: [
      { name: 'Watson', relation: 'Partner', chapter: 0 },
      { name: 'Stapleton', relation: 'Adversary', chapter: 2 },
    ],
    visualPrompt: '',
    imageBlob: null,
    imageStatus: 'idle',
    updatedAt: 1,
  };

  it('resolves aliases and last names via findStoryEntityByText', () => {
    expect(findStoryEntityByText([holmes], 'Holmes')?.id).toBe(holmes.id);
    expect(findStoryEntityByText([holmes], "Mr. Sherlock Holmes's")?.id).toBe(holmes.id);
    expect(findStoryEntityByText([holmes], 'unknown')).toBeNull();
  });

  it('enforces spoiler-safe bios, wardrobe, and relationships by chapter', () => {
    const ch1 = getSpoilerSafeEntityView(holmes, 0);
    expect(ch1.summary).toContain('walking-stick');
    expect(ch1.summary).not.toContain('conspiracy');
    expect(ch1.currentOutfit).toContain('house jacket');
    expect(ch1.relationships).toHaveLength(1);

    const ch3 = getSpoilerSafeEntityView(holmes, 2);
    expect(ch3.summary).toContain('conspiracy');
    expect(ch3.currentOutfit).toContain('ulster overcoat');
    expect(ch3.relationships).toHaveLength(2);
  });

  it('fuses World Bible era and chapter-specific clothes into visual prompts', () => {
    const prompt = buildEntityVisualPrompt(holmes, world, 2);
    expect(prompt).toContain('Heavy wool ulster overcoat');
    expect(prompt).toContain('Late Victorian England, c. 1889');
    expect(prompt).toContain('Lean face, sharp grey eyes');
  });

  it('recognizes word-like character names across chapters and respects spoiler bounds', () => {
    const chapters = [
      {
        index: 0,
        title: 'Chapter 1',
        text: 'At dawn the timber boss spoke to Freckles beside the Limberlost trail. Freckles stood quietly near the camp.',
      },
      {
        index: 1,
        title: 'Chapter 2',
        text: 'The morning fog cleared over the swamp and the birds sang in the tall oaks.',
      },
      {
        index: 2,
        title: 'Chapter 3',
        text: 'McLean noticed that Freckles wore a faded blue shirt and heavy leather boots, with bright red hair and a lean face.',
      },
    ];

    const ch3Evidence = collectBookEvidenceForTerm(chapters, 'Freckles', 2);
    expect(ch3Evidence.isLikelyBookEntity).toBe(true);
    expect(ch3Evidence.properNounMentions).toBeGreaterThanOrEqual(2);
    expect(ch3Evidence.excerpts.some((e) => e.chapter === 0)).toBe(true);
    expect(ch3Evidence.excerpts.some((e) => e.chapter === 2 && e.text.includes('faded blue shirt'))).toBe(true);

    // Spoiler boundary: when reading Chapter 1 (index 0), Chapter 3 passages must not leak
    const ch1Evidence = collectBookEvidenceForTerm(chapters, 'Freckles', 0);
    expect(ch1Evidence.excerpts.every((e) => e.chapter === 0)).toBe(true);

    // Ordinary lowercase word should not be misclassified as a book entity
    const ordinaryWord = collectBookEvidenceForTerm(
      [{ index: 0, title: 'Ch 1', text: 'The boy had faint freckles across his nose from the summer sun.' }],
      'freckles',
      0,
    );
    expect(ordinaryWord.isLikelyBookEntity).toBe(false);
  });
});

describe('audiobook & moodMusicService', () => {
  it('infers book baseline mood from World Bible and title cues', () => {
    expect(
      inferBookBaselineMood(
        {
          genre: 'Victorian Mystery',
          eraAndTimeline: '1889',
          regions: ['London'],
          toneAndLighting: 'Foggy gaslight',
          wardrobeRules: '',
          architectureRules: '',
          artDirectionLock: '',
        },
        'The Hound of the Baskervilles',
      ),
    ).toBe('mystery');

    expect(inferBookBaselineMood(null, 'The Enchanted Forest of Wonder', 'magic stars')).toBe('wonder');
    expect(inferBookBaselineMood(null, 'A Quiet Kitchen Afternoon')).toBe('warm');
  });

  it('detects dramatic scene mood shifts and holds baseline on neutral lines', () => {
    const chase = detectSceneMood(
      'He drew his sword and sprinted down the alley in a desperate fight to escape the ambush.',
      'warm',
    );
    expect(chase.mood).toBe('action');

    const grief = detectSceneMood(
      'Tears fell as she stood beside the grave, overwhelmed by grief and sorrow at the farewell.',
      'mystery',
    );
    expect(grief.mood).toBe('melancholy');

    const neutral = detectSceneMood('He placed the teacup on the wooden table and opened the letter.', 'mystery');
    expect(neutral.mood).toBe('mystery');
  });

  it('splits chapters into mobile-safe narration chunks without losing text', () => {
    const text =
      'First sentence is crisp. Second sentence keeps the pacing steady. ' +
      'Third sentence describes a long, winding corridor lined with old portraits, velvet drapes, flickering candles, heavy oak doors, and dusty bookshelves stretching into the gloom of the manor house at midnight.';
    const blocks = splitChapterIntoNarratableBlocks(text, 120);
    expect(blocks.length).toBeGreaterThanOrEqual(3);
    expect(blocks.every((b) => b.length <= 120)).toBe(true);
    expect(blocks.join(' ')).toContain('First sentence is crisp.');
    expect(blocks.join(' ')).toContain('manor house at midnight.');
  });

  it('classifies Male/Female voices across Android and desktop names and filters novelty voices', () => {
    const mkVoice = (name: string, lang = 'en-US', localService = false): SpeechSynthesisVoice =>
      ({
        name,
        lang,
        voiceURI: name,
        localService,
        default: false,
      }) as SpeechSynthesisVoice;

    expect(inferVoiceGender(mkVoice('en-us-x-iom-local'))).toBe('male');
    expect(inferVoiceGender(mkVoice('en-us-x-tpf-network'))).toBe('female');
    expect(inferVoiceGender(mkVoice('Google UK English Male', 'en-GB'))).toBe('male');
    expect(inferVoiceGender(mkVoice('Samantha'))).toBe('female');
    expect(isRoboticOrNoveltyVoice(mkVoice('Zarvox'))).toBe(true);
    expect(formatVoiceDisplayName(mkVoice('en-us-x-iom-local'))).toContain('Male');

    const pool = [
      mkVoice('Zarvox', 'en-US', true),
      mkVoice('en-us-x-tpf-network', 'en-US', false),
      mkVoice('en-us-x-iom-network', 'en-US', false),
    ];

    const malePick = pickNarratorVoiceByGender(pool, 'male');
    expect(malePick.matchedGender).toBe(true);
    expect(malePick.voice?.name).toBe('en-us-x-iom-network');

    const femalePick = pickNarratorVoiceByGender(pool, 'female');
    expect(femalePick.matchedGender).toBe(true);
    expect(femalePick.voice?.name).toBe('en-us-x-tpf-network');
  });
});

describe('cloudNarratorService', () => {
  it('picks a Studio voice provider from saved keys', () => {
    expect(resolveCloudProvider({ pollinationsApiKey: 'pk_abc', promptProvider: 'groq', promptApiKey: '' })).toBe(
      'pollinations',
    );
    expect(resolveCloudProvider({ pollinationsApiKey: '', promptProvider: 'gemini', promptApiKey: 'AIzaX' })).toBe(
      'gemini',
    );
    expect(resolveCloudProvider({ pollinationsApiKey: ' ', promptProvider: 'groq', promptApiKey: 'gsk_x' })).toBeNull();
  });

  it('offers both female and male Studio voices for every provider', () => {
    for (const provider of ['pollinations', 'gemini'] as const) {
      expect(listCloudVoices(provider, 'female').length).toBeGreaterThan(0);
      expect(listCloudVoices(provider, 'male').length).toBeGreaterThan(0);
      expect(defaultCloudVoice(provider, 'male').gender).toBe('male');
    }
  });

  it('wraps Gemini PCM audio in a valid WAV header', async () => {
    const pcm = new Uint8Array(480);
    const blob = pcm16ToWavBlob(pcm, 24000, 1);
    expect(blob.type).toBe('audio/wav');
    expect(blob.size).toBe(44 + 480);
    const header = new DataView(await blob.slice(0, 44).arrayBuffer());
    const tag = String.fromCharCode(header.getUint8(0), header.getUint8(1), header.getUint8(2), header.getUint8(3));
    expect(tag).toBe('RIFF');
    expect(header.getUint32(24, true)).toBe(24000);
    expect(header.getUint32(40, true)).toBe(480);
  });

  it('lists all configured Studio providers for failover and locates tapped passages accurately', () => {
    expect(
      listAvailableCloudProviders({
        pollinationsApiKey: 'pk_123',
        promptProvider: 'gemini',
        promptApiKey: 'AIza_abc',
      }),
    ).toEqual(['pollinations', 'gemini']);

    const chapters = [
      { index: 1, text: 'Chapter One opens on Baker Street. Holmes inspected the old walking stick carefully.' },
      {
        index: 2,
        text: 'Chapter Two begins with a letter. Dr. Mortimer read the manuscript aloud by the firelight. A spectral hound haunted the moor.',
      },
    ];
    const loc = findNarrationPositionForText(chapters, 'spectral hound haunted the moor', 2, 70);
    expect(loc.chapterArrayIdx).toBe(1);
    expect(loc.blockIdx).toBeGreaterThanOrEqual(1);

    const k1 = hashAudioCacheKey('gemini', 'Kore', 'The fog rolled across the moor.');
    const k2 = hashAudioCacheKey('gemini', 'Kore', 'The fog rolled across the moor.');
    const k3 = hashAudioCacheKey('gemini', 'Charon', 'The fog rolled across the moor.');
    expect(k1).toBe(k2);
    expect(k1).not.toBe(k3);
  });
});
