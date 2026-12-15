import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig({
  plugins: [react(), viteSingleFile()],
  base: './',
  // dev: the game on :5173 talks to the API server on :4000 through this proxy (same-origin cookies)
  server: { proxy: { '/api': 'http://localhost:4000' } },
  build: { chunkSizeWarningLimit: 2000 },
});
