import { useCallback, useEffect, useRef, useState } from 'react';
import { getCachedBookChapters, type ChapterTextSlice } from '../services/storyBibleService';
import {
  deleteHighlight,
  deletePinnedScene,
  deleteSavedWord,
  getBookBlob,
  getStoryBible,
  listHighlights,
  listPinnedScenes,
  listSavedWords,
  listStoryEntities,
  saveHighlight,
  savePinnedScene,
  saveWord,
  updateHighlightNote,
} from '../storage/bookStore';
import type {
  BookRecord,
  BookStoryBibleRecord,
  DictionaryEntry,
  HighlightRecord,
  PinnedSceneRecord,
  SavedWordRecord,
  StoryEntityRecord,
} from '../types';

export function useBookCompanionData(book: BookRecord) {
  const [blob, setBlob] = useState<Blob | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [bookChapters, setBookChapters] = useState<ChapterTextSlice[]>([]);
  const [savedWords, setSavedWords] = useState<SavedWordRecord[]>([]);
  const [pinnedScenes, setPinnedScenes] = useState<PinnedSceneRecord[]>([]);
  const [highlights, setHighlights] = useState<HighlightRecord[]>([]);
  const [storyBible, setStoryBible] = useState<BookStoryBibleRecord | null>(null);
  const [storyEntities, setStoryEntities] = useState<StoryEntityRecord[]>([]);

  const chaptersRef = useRef<ChapterTextSlice[]>([]);

  useEffect(() => {
    let active = true;
    setBlob(null);
    setLoadError(null);

    Promise.all([
      getBookBlob(book.id),
      listSavedWords(book.id),
      listPinnedScenes(book.id),
      listHighlights(book.id),
      getStoryBible(book.id),
      listStoryEntities(book.id),
    ])
      .then(([fileBlob, words, scenes, hls, existingBible, existingEntities]) => {
        if (!active) return;
        if (!fileBlob) {
          setLoadError('Book binary could not be found in offline storage.');
          return;
        }
        setBlob(fileBlob);
        setSavedWords(words);
        setPinnedScenes(scenes);
        setHighlights(hls);
        setStoryBible(existingBible ?? null);
        setStoryEntities(existingEntities);
        chaptersRef.current = [];
        setBookChapters([]);
        void getCachedBookChapters(book.id, fileBlob, book.format)
          .then((slices) => {
            if (active) {
              chaptersRef.current = slices;
              setBookChapters(slices);
            }
          })
          .catch(() => {});
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'Failed to open book.');
      });

    return () => {
      active = false;
    };
  }, [book.id, book.format]);

  const isWordSaved = useCallback(
    (word: string) => savedWords.some((w) => w.word.toLowerCase() === word.toLowerCase()),
    [savedWords],
  );

  const handleSaveWord = useCallback(
    async (entry: DictionaryEntry, sentence: string) => {
      const topSense = entry.senses[0];
      if (!topSense) return;
      const record: SavedWordRecord = {
        id: `word-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        bookId: book.id,
        bookTitle: book.title,
        word: entry.word,
        phonetic: entry.phonetic,
        partOfSpeech: topSense.partOfSpeech,
        definition: topSense.definition,
        example: topSense.example ?? null,
        sentence,
        savedAt: Date.now(),
      };
      await saveWord(record);
      setSavedWords((prev) => [record, ...prev]);
    },
    [book.id, book.title],
  );

  const handleDeleteWord = useCallback(async (id: string) => {
    await deleteSavedWord(id);
    setSavedWords((prev) => prev.filter((w) => w.id !== id));
  }, []);

  const handlePinScene = useCallback(async (scene: PinnedSceneRecord) => {
    await savePinnedScene(scene);
    setPinnedScenes((prev) => [scene, ...prev]);
  }, []);

  const handleDeleteScene = useCallback(async (id: string) => {
    await deletePinnedScene(id);
    setPinnedScenes((prev) => prev.filter((s) => s.id !== id));
  }, []);

  const handleAddHighlightRecord = useCallback(async (record: HighlightRecord) => {
    await saveHighlight(record);
    setHighlights((prev) => [record, ...prev]);
  }, []);

  const handleDeleteHighlight = useCallback(async (id: string) => {
    await deleteHighlight(id);
    setHighlights((prev) => prev.filter((h) => h.id !== id));
  }, []);

  const handleUpdateHighlightNote = useCallback(async (id: string, note: string | undefined) => {
    const updated = await updateHighlightNote(id, note);
    if (updated) {
      setHighlights((prev) => prev.map((h) => (h.id === id ? updated : h)));
    }
  }, []);

  return {
    blob,
    loadError,
    bookChapters,
    chaptersRef,
    savedWords,
    pinnedScenes,
    highlights,
    storyBible,
    setStoryBible,
    storyEntities,
    setStoryEntities,
    isWordSaved,
    handleSaveWord,
    handleDeleteWord,
    handlePinScene,
    handleDeleteScene,
    handleAddHighlightRecord,
    handleDeleteHighlight,
    handleUpdateHighlightNote,
  };
}
