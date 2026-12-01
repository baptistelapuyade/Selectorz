import { defineConfig, mergeConfig } from 'vite';
import base from './vite.config';

// Engine als fertiges ES-Modul für die Web-App (wird nach web/public/engine kopiert).
// Kein Bibliotheksmodus: der würde WASM und Worker als Base64 einbetten. Hier bleiben sie eigene Dateien,
// geladen relativ zum Modul (base './').
export default mergeConfig(base, defineConfig({
  base: './',
  publicDir: false,
  build: {
    outDir: 'dist-lib',
    emptyOutDir: true,
    target: 'es2022',
    assetsInlineLimit: 0,
    modulePreload: false,
    rollupOptions: {
      input: { engine: 'src/engine/index.ts' },
      preserveEntrySignatures: 'strict',
      output: { entryFileNames: '[name].js', chunkFileNames: 'assets/[name]-[hash].js', assetFileNames: 'assets/[name]-[hash][extname]' },
    },
  },
  worker: { format: 'es', rollupOptions: { output: { entryFileNames: 'assets/[name]-[hash].js', assetFileNames: 'assets/[name]-[hash][extname]' } } },
}));
