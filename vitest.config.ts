import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: [
      'modules/**/__tests__/**/*.test.ts',
      'packages/**/__tests__/**/*.test.ts',
    ],
    environment: 'node',
  },
});
