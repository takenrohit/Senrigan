/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Amplify sets these two while it builds; they're public by design. Other AMPLIFY_* values stay out.
  envPrefix: ['VITE_', 'AMPLIFY_BACKEND_URL', 'AMPLIFY_BACKEND_PUBLISHABLE_KEY'],
  test: {
    projects: [
      {
        extends: true,
        test: { name: 'logic', include: ['src/**/*.test.ts'], environment: 'node' },
      },
      {
        extends: true,
        test: { name: 'functions', include: ['functions/**/*.test.ts'], environment: 'node' },
      },
      {
        // Needs a running backend: `aws amplifygen3 local run`, then `npm run test:db`.
        extends: true,
        test: {
          name: 'db',
          include: ['db/**/*.test.ts'],
          environment: 'node',
          testTimeout: 20_000,
          // The files share one database, and the sync test claims every user's handles.
          fileParallelism: false,
        },
      },
      {
        extends: true,
        test: {
          name: 'components',
          include: ['src/**/*.test.tsx'],
          environment: 'jsdom',
          setupFiles: ['./src/test/setup.ts'],
        },
      },
    ],
  },
})
