import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { spookyCdnDev } from '@spookydecs/ui/vite-cdn-dev';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

// The login page is public and pre-identity — no auto-auth plugin and no /devapi
// proxy (unlike gallery): it must never gate on or fake an identity.
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

export default defineConfig({
  plugins: [react(), spookyCdnDev()],
  resolve: {
    alias: {
      '@spookydecs/ui': resolve(repoRoot, 'packages/ui/src'),
    },
  },
  server: {
    port: 3000,
    open: true,
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
