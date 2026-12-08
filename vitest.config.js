import { defineConfig } from 'vitest/config';

export default defineConfig({
  // src/views/about.js reads this build-time constant at module load.
  define: { __APP_VERSION__: JSON.stringify('0.0.0-test') },
  test: {
    include: ['tests/**/*.test.js'],
    setupFiles: ['tests/setup.js'],
  },
});
