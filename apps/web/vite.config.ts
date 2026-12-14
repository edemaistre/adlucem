import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { offlinePlugin } from './vite.offline-plugin.ts';

export default defineConfig({
  // Sub-folder hosting (GitHub Pages) sets ADLUCEM_BASE=/adlucem/; the default keeps the root-relative build used by the desktop apps.
  base: process.env.ADLUCEM_BASE ?? '/',
  // Build stamp shown in About: the same value in the web build and the desktop apps of one release proves they come from the same source.
  define: { __ADLUCEM_BUILD__: JSON.stringify(process.env.ADLUCEM_BUILD ?? 'dev') },
  plugins: [react(), offlinePlugin()],
  build: { target: 'es2022', sourcemap: false },
});
