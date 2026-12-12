import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { offlinePlugin } from '../../../vite.offline-plugin.ts';

/** Production build of the app with the offline plugin wired, into dist-offline-e2e (own folder, leaves dist alone). */
export default defineConfig({
  root: fileURLToPath(new URL('../../..', import.meta.url)),
  plugins: [react(), offlinePlugin()],
  build: { target: 'es2022', sourcemap: false, outDir: 'dist-offline-e2e', emptyOutDir: true },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true },
});
