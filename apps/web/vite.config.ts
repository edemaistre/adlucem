import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { offlinePlugin } from './vite.offline-plugin.ts';

export default defineConfig({
  plugins: [react(), offlinePlugin()],
  build: { target: 'es2022', sourcemap: false },
});
