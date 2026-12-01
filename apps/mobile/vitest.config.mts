import { defineConfig } from 'vitest/config';

// Node tests for the app's pure TypeScript (SQLite store via node:sqlite). UI is validated on
// the iPhone (quickstart.md).
export default defineConfig({
  test: { include: ['tests/**/*.test.ts'] },
});
