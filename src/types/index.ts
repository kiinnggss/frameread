export type BookFormat = 'epub' | 'pdf';

export type ReaderTheme = 'paper' | 'obsidian' | 'sepia';

export type FontFamilyChoice = 'serif' | 'sans';

export type ReadingFlow = 'paginated' | 'scrolled';

export interface TypographySettings {
  fontFamily: FontFamilyChoice;
  fontSize: number; // 16 - 24 px
  lineHeight: number; // 1.5 - 2.0
  columnWidth: number; // 62 - 75 ch
  readingFlow: ReadingFlow;
  bionicReading?: boolean;
  paragraphSpotlight?: boolean;
  beatMode?: boolean;
}

export interface ReadingStreakState {
  currentStreak: number;
  longestStreak: number;
  lastReadDate: string | null; // YYYY-MM-DD local date
  todayMinutes: number;
  dailyGoalMinutes: number;
  totalSprintsCompleted: number;
}

export interface RecapResult {
  bookId: string;
  upToChapter: number;
  bullets: string[];
  lastSceneLine: string;
  source: 'ai' | 'offline';
  createdAt: number;
}

export interface SimplifyResult {
  plainEnglish: string;
  subtext: string;
  source: 'ai' | 'offline';
}

export type PromptProvider = 'gemini' | 'groq';

export type StoryMood = 'warm' | 'mystery' | 'dread' | 'action' | 'melancholy' | 'wonder';

export interface AudiobookPreferences {
  gender: 'female' | 'male';
  rate: number;
  musicVolume: number;
  musicMode: 'auto' | 'off' | StoryMood;
  preferredEngine: 'cloud' | 'device';
  cloudVoiceId: string;
  deviceVoiceUri: string;
}

export interface AppSettings {
  theme: ReaderTheme;
  typography: TypographySettings;
  pdfDarkInvert: boolean;
  xrayEnabled: boolean;
  pollinationsApiKey: string;
  promptProvider: PromptProvider;
  promptApiKey: string;
  starterSeeded: boolean;
  audiobook?: AudiobookPreferences;
}

export type StoryEntityType = 'character' | 'location';

export interface BookWorldBible {
  genre: string;
  eraAndTimeline: string;
  regions: string[];
  toneAndLighting: string;
  wardrobeRules: string;
  architectureRules: string;
  artDirectionLock: string;
}

export interface BookStoryBibleRecord {
  bookId: string;
  world: BookWorldBible;
  indexedChapters: number[];
  totalChapters: number;
  updatedAt: number;
}

export interface ChapterBioEntry {
  chapter: number;
  summary: string;
}

export interface WardrobeTimelineEntry {
  chapter: number;
  outfit: string;
  accessories?: string;
}

export interface EntityRelationship {
  name: string;
  relation: string;
  chapter: number;
}

export interface StoryEntityRecord {
  id: string;
  bookId: string;
  type: StoryEntityType;
  canonicalName: string;
  aliases: string[];
  role: string;
  firstSeenChapter: number;
  biosByChapter: ChapterBioEntry[];
  physicalTraits: string;
  wardrobeTimeline: WardrobeTimelineEntry[];
  architecture?: string;
  atmosphere?: string;
  relationships: EntityRelationship[];
  visualPrompt: string;
  imageBlob: Blob | null;
  imageStatus: 'idle' | 'queued' | 'generating' | 'ready' | 'error';
  imageSource?: VisualSource;
  imageAttribution?: string;
  updatedAt: number;
}

export interface SearchMatch {
  id: string;
  excerpt: string;
  cfi?: string;
  pageNumber?: number;
  label: string;
}

export interface BookRecord {
  id: string;
  signature: string;
  title: string;
  author: string;
  format: BookFormat;
  fileName: string;
  fileSize: number;
  lastModified: number;
  coverDataUrl: string | null;
  addedAt: number;
  lastOpenedAt: number | null;
  cfi: string | null;
  pageNumber: number;
  totalPages: number | null;
  percentage: number;
  isStarter?: boolean;
  sourcePath?: string;
}

export interface BookFileRecord {
  bookId: string;
  blob: Blob;
}

export interface PdfHighlightRect {
  x: number; // fraction 0..1 of page width
  y: number; // fraction 0..1 of page height
  width: number; // fraction 0..1 of page width
  height: number; // fraction 0..1 of page height
}

export interface HighlightRecord {
  id: string;
  bookId: string;
  quote: string;
  format: BookFormat;
  cfiRange?: string;
  pageNumber?: number;
  rects?: PdfHighlightRect[];
  color: 'violet' | 'amber' | 'sage';
  note?: string;
  isBookmark?: boolean;
  createdAt: number;
}

export interface SavedWordRecord {
  id: string;
  bookId: string;
  bookTitle: string;
  word: string;
  phonetic: string | null;
  partOfSpeech: string;
  definition: string;
  example: string | null;
  sentence: string;
  savedAt: number;
}

export type SceneCategory = 'Character' | 'Location' | 'Scene';

export type VisualStyle = 'cinematic' | 'bookplate' | 'graphic-novel' | 'architectural';

export type VisualFraming = 'wide' | 'portrait' | 'detail';

export type VisualSource = 'pollinations' | 'pollinations-byok' | 'aihorde' | 'wikimedia' | 'card';

export interface PinnedSceneRecord {
  id: string;
  bookId: string;
  label?: string;
  visualSummary?: string;
  quote: string;
  prompt: string;
  category: SceneCategory;
  style: VisualStyle | 'reference';
  source: VisualSource;
  imageBlob: Blob | null;
  attribution?: string;
  palette: string[];
  createdAt: number;
}

export interface DictionarySense {
  partOfSpeech: string;
  definition: string;
  example?: string;
  synonyms?: string[];
  inContextMatch: boolean;
}

export interface DictionaryEntry {
  word: string;
  lookupWord: string;
  phonetic: string | null;
  audioUrl: string | null;
  inferredPos: string | null;
  senses: DictionarySense[];
  source: 'freedictionaryapi' | 'dictionaryapi' | 'offline-starter';
  attribution: string;
  cachedAt: number;
}

export interface SelectionRect {
  top: number;
  left: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface SelectionContext {
  text: string;
  wordCount: number;
  isSingleWord: boolean;
  sentence: string;
  rect: SelectionRect;
  cfiRange?: string;
  pageNumber?: number;
  pdfRects?: PdfHighlightRect[];
}

export interface SceneAnalysis {
  excerpt: string;
  subjects: string[];
  actions: string[];
  settingsAndLighting: string[];
  moodLabel: string;
  palette: string[];
  basePrompt: string;
  referenceQuery: string;
}

export interface WikimediaReference {
  id: string;
  title: string;
  thumbUrl: string;
  fullUrl: string;
  description: string;
  attribution: string;
  license: string;
}

export interface SharedFileInboxItem {
  id: string;
  fileName: string;
  mimeType: string;
  size: number;
  lastModified: number;
  blob: Blob;
  receivedAt: number;
}

export interface LinkedFolderRecord {
  id: 'linked-books-folder';
  name: string;
  handle: FileSystemDirectoryHandle;
  linkedAt: number;
  lastSyncedAt: number | null;
}

export type FolderPermissionState = 'unsupported' | 'unlinked' | 'granted' | 'prompt' | 'denied';

export interface TocItem {
  id: string;
  href: string;
  label: string;
  subitems?: TocItem[];
}

export interface SyncResult {
  addedBooks: BookRecord[];
  scannedFiles: number;
  skippedDuplicates: number;
}

// Browser File System Access & Launch Queue API augmentations
export interface FileSystemPermissionDescriptor {
  mode?: 'read' | 'readwrite';
}

export interface ExtendedDirectoryHandle extends FileSystemDirectoryHandle {
  queryPermission?: (descriptor?: FileSystemPermissionDescriptor) => Promise<PermissionState>;
  requestPermission?: (descriptor?: FileSystemPermissionDescriptor) => Promise<PermissionState>;
  values: () => AsyncIterableIterator<FileSystemHandle>;
}

export interface LaunchParams {
  files: ReadonlyArray<FileSystemFileHandle>;
  targetURL?: string;
}

export interface LaunchQueue {
  setConsumer: (consumer: (launchParams: LaunchParams) => void | Promise<void>) => void;
}

declare global {
  interface Window {
    showDirectoryPicker?: (options?: {
      id?: string;
      mode?: 'read' | 'readwrite';
      startIn?: 'desktop' | 'documents' | 'downloads' | 'music' | 'pictures' | 'videos';
    }) => Promise<ExtendedDirectoryHandle>;
    launchQueue?: LaunchQueue;
  }
}
