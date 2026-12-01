import { describe, expect, it } from 'vitest';
import { inferContextualPos } from '../services/dictionaryService';
import { buildFileSignature, detectBookFormat } from '../services/filePipeline';
import {
  analyzeSceneExcerpt,
  getBookVisualMemory,
  inferBookWorldCue,
} from '../services/visualizerService';
import type { PinnedSceneRecord } from '../types';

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
