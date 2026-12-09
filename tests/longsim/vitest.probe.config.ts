import { defineConfig } from 'vitest/config';

/** `npm run probe:events`: the #133 accept-or-decline probe, which `sim:long` and `check` leave out. */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/longsim/**/*.probe.ts'],
  },
});
