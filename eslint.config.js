import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['dist/**', 'dev-dist/**', 'node_modules/**', 'public/**', 'local/**'] },
  js.configs.recommended,
  {
    // App code runs in the browser; Vite injects __APP_VERSION__ at build time.
    files: ['src/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: { ...globals.browser, __APP_VERSION__: 'readonly' },
    },
  },
  {
    // Tooling: Vite config, scrapers, validator, hooks, tests.
    files: ['vite.config.js', 'vitest.config.js', 'eslint.config.js', 'tests/**/*.js', 'scripts/**/*.mjs', '.claude/**/*.mjs'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      // `self` appears in vite.config.js inside workbox runtimeCaching
      // matchers, which execute in the service worker, not in Node.
      globals: { ...globals.node, self: 'readonly' },
    },
  },
  {
    rules: {
      // The codebase's own conventions.
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrors: 'none' }],
      'no-empty': ['error', { allowEmptyCatch: true }],   // `try { … } catch {}` is used as "best effort"
      eqeqeq: ['error', 'always', { null: 'ignore' }],   // `== null` is used deliberately for null/undefined
      'no-var': 'error',
      'prefer-const': 'error',
      'no-console': 'off',                                // console.warn is the app's error channel
    },
  },
];
