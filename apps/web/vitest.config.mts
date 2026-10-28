import { defineConfig } from 'vitest/config';

// Playwright specs live under e2e/ and must not be collected by vitest
// (`*.spec.ts` matches vitest's default include).
export default defineConfig({
  test: {
    exclude: ['**/node_modules/**', '**/e2e/**', '**/.{git,cache,output,temp}/**'],
  },
});
