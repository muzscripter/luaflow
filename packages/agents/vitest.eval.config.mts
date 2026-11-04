import { defineConfig } from 'vitest/config';

/** The live AI-quality eval (src/evals/live.eval.ts). Needs ANTHROPIC_API_KEY; never in CI. */
export default defineConfig({
  test: {
    include: ['src/**/*.eval.ts'],
    fileParallelism: false,
  },
});
