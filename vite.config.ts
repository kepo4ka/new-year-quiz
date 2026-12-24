import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: '/new-year-quiz/',
  build: {
    target: 'es2022',
    assetsInlineLimit: 4096,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});

