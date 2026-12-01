import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

const base = process.env.GITHUB_PAGES === 'true' ? '/frameread/' : '/';

export default defineConfig({
  base,
  plugins: [
    react(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      manifestFilename: 'manifest.webmanifest',
      includeAssets: ['favicon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png'],
      manifest: {
        name: 'FrameRead — Editorial Offline E-Reader',
        short_name: 'FrameRead',
        description:
          'Offline-first PWA e-reader for EPUB and PDF with local folder sync, context-ranked dictionary, and resilient scene visualization.',
        start_url: base,
        scope: base,
        display: 'standalone',
        orientation: 'any',
        background_color: '#F8F5EE',
        theme_color: '#F8F5EE',
        categories: ['books', 'education', 'utilities'],
        icons: [
          {
            src: `${base}icons/icon-192.png`,
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: `${base}icons/icon-512.png`,
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: `${base}icons/icon-maskable-512.png`,
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
        share_target: {
          action: `${base}share-target`,
          method: 'POST',
          enctype: 'multipart/form-data',
          params: {
            title: 'title',
            text: 'text',
            url: 'url',
            files: [
              {
                name: 'book',
                accept: ['application/epub+zip', 'application/pdf', '.epub', '.pdf'],
              },
            ],
          },
        },
        file_handlers: [
          {
            action: `${base}?launch=file`,
            accept: {
              'application/epub+zip': ['.epub'],
              'application/pdf': ['.pdf'],
            },
          },
        ],
      } as Record<string, unknown>,
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2,mjs}'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
      },
      devOptions: {
        enabled: true,
        type: 'module',
      },
    }),
  ],
  optimizeDeps: {
    include: ['epubjs', 'jszip', 'compromise', 'idb'],
  },
  build: {
    target: 'es2022',
    rollupOptions: {
      output: {
        manualChunks: {
          'pdf-vendor': ['pdfjs-dist'],
          'epub-vendor': ['epubjs', 'jszip'],
          'nlp-vendor': ['compromise'],
          'motion-vendor': ['framer-motion'],
        },
      },
    },
  },
});
