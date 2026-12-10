import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// @types/node isn't a dependency here; declare just enough for vite.config.
declare const process: { env: Record<string, string | undefined> } | undefined;

// Backend port for the dev proxy: DECKFORGE_PORT wins, else 8765 (the
// backend itself falls back to 8766 when 8765 is held by an existing
// DeckForge Input Studio instance — point vite at that port via the env
// var when running the fallback).
const backendPort = (typeof process !== 'undefined' && process?.env?.DECKFORGE_PORT) || '8765';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/api': { target: `http://127.0.0.1:${backendPort}`, changeOrigin: true },
      '/ws': { target: `ws://127.0.0.1:${backendPort}`, ws: true },
    },
  },
  build: { outDir: 'dist', sourcemap: false },
});