# FrameRead

FrameRead is an offline-first Progressive Web App e-reader for `.epub` and `.pdf` files, built with React, TypeScript, Vite, Tailwind CSS, `framer-motion`, `idb`, and `vite-plugin-pwa`.

## Architecture

- `src/engines/epubEngine.ts`: Direct `epubjs` controller with paginated swipe and tap navigation, iframe CSS injection for themes and typography, CFI persistence, TOC extraction, highlight rendering, and iframe-to-viewport coordinate translation.
- `src/engines/pdfEngine.ts`: Direct `pdfjs-dist` controller with high-DPI canvas rendering, `--scale-factor` aligned HTML `TextLayer`, zoom/resize handling, normalized highlight overlays, and page-number persistence.
- `src/services/filePipeline.ts`: Recursive local folder scanning via `window.showDirectoryPicker`, signature-based deduplication (`name + size + lastModified`), EPUB/PDF metadata and cover extraction, Web Share Target inbox ingestion, and `window.launchQueue` handling.
- `src/services/dictionaryService.ts`: Client-side POS tagging via `compromise`, IndexedDB word caching, `freedictionaryapi.com` v1 primary lookups with Wiktionary attribution, automatic `dictionaryapi.dev` v2 fallback, and an offline glossary for the starter book.
- `src/services/visualizerService.ts`: 3-tier scene companion with instant offline NLP scene breakdown (Tier 1), keyless Pollinations image rendering with automatic AI Horde queue fallback and Wikimedia Commons reference search (Tier 2), and optional BYOK Pollinations key support in Settings (Tier 3).
- `src/storage/bookStore.ts`: IndexedDB persistence (`frameread-db`) for books, binary blobs, highlights, saved words, compressed pinned scenes, dictionary cache, linked folder handles, shared files, and preferences.
- `src/sw.ts`: Custom `injectManifest` Service Worker handling Workbox precaching and offline `POST /share-target` file ingestion into IndexedDB.

## First-run experience

On initial launch with an empty library, `src/data/starterBook.ts` builds a valid multi-chapter `.epub` excerpt of Arthur Conan Doyle's *The Hound of the Baskervilles* (public domain) with cover art and stores it in IndexedDB so reading, word lookup, and scene visualization work immediately.

## Development

```bash
npm install
npm run dev
```

Verify builds and PWA outputs with:

```bash
npm run typecheck
npm run build
```
