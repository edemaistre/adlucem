import js from '@eslint/js';
import tseslint from 'typescript-eslint';

const kernel = ['packages/astro/src/**', 'packages/gnomonics/src/**', 'packages/document/src/**', 'packages/drawing/src/**'];

export default tseslint.config(
  { ignores: ['**/dist/**', '**/node_modules/**', '**/coverage/**', 'docs/**', 'apps/web/dist-offline-e2e/**', '.cache/**', 'apps/web/public/sw.js', 'apps/web/playwright-report/**', 'apps/web/test-results/**', 'apps/desktop/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
  {
    // Kernel purity: no clock, no randomness, no host APIs, no imports from higher layers.
    files: kernel,
    ignores: ['**/*.test.ts'],
    rules: {
      'no-restricted-globals': ['error', 'window', 'document', 'process', 'navigator', 'localStorage', 'fetch', 'self'],
      'no-restricted-properties': [
        'error',
        { object: 'Date', property: 'now', message: 'Kernel never reads the clock: time is an argument.' },
        { object: 'Math', property: 'random', message: 'Kernel is deterministic: no Math.random.' },
      ],
      'no-restricted-imports': ['error', { patterns: ['node:*', '@adlucem/exporters', '@adlucem/ui', '@adlucem/web', '@adlucem/cli'] }],
    },
  },
);
