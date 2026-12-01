// From vitest/config (not vite) so the `test` section below is type-checked too.
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import pkg from './package.json' with { type: 'json' };

// Build details shown on the page, so anyone can tell which deploy they're looking at.
// GITHUB_SHA is set by GitHub Actions; local builds show "local".
const buildInfo = {
  version: pkg.version,
  date: new Date().toISOString(),
  commit: process.env.GITHUB_SHA?.slice(0, 7) ?? 'local',
};

export default defineConfig({
  plugins: [react()],
  // GitHub Pages serves the site at https://chrishudson918.github.io/GPSdance/,
  // so every path needs that folder. Used for dev and preview too, so local
  // addresses match the live one (http://localhost:5173/GPSdance/).
  // Change this when hosting moves (e.g. to Firebase Hosting at the root: '/').
  base: '/GPSdance/',
  build: {
    rollupOptions: {
      // The app itself (the Editor) at the main address, plus the device check (/device-check/)
      // and the test pages: proof-of-concept tests 1-4 (/poc/), test 5, Drive sharing
      // (/drive-test/), and the long-show memory test (/long-show/).
      input: {
        main: 'index.html',
        deviceCheck: 'device-check/index.html',
        poc: 'poc/index.html',
        driveTest: 'drive-test/index.html',
        longShow: 'long-show/index.html',
      },
    },
  },
  worker: {
    // The MP3 worker uses imports, so it's built as a module.
    format: 'es',
  },
  define: {
    __BUILD_INFO__: JSON.stringify(buildInfo),
  },
  test: {
    include: ['src/**/*.test.ts'],
  },
});
