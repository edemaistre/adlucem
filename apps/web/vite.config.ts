import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { offlinePlugin } from './vite.offline-plugin.ts';

export default defineConfig({
  // Sub-folder hosting (GitHub Pages) sets ADLUCEM_BASE=/adlucem/; the default keeps the root-relative build used by the desktop apps.
  base: process.env.ADLUCEM_BASE ?? '/',
  plugins: [react(), offlinePlugin()],
  build: { target: 'es2022', sourcemap: false },
});
