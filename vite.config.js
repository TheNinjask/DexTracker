import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// GitHub Pages project site is served from /<repo>/. Override with BASE_PATH in CI
// (the deploy workflow derives it from the repo name) or for a custom domain set '/'.
const base = process.env.BASE_PATH || '/DexTracker/';

// Single source of truth for the app version: package.json. Injected as a global
// constant so the About tab badge stays in sync with one bump.
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8'));

// Vite copies public/ into dist/ verbatim and the service worker precaches it, so a
// personal savefile (it holds Switch profile passwords) left under public/ would be
// published and cached on every device. Fail the build instead of shipping it.
function forbidSavefileInPublic() {
  return {
    name: 'forbid-savefile-in-public',
    buildStart() {
      const stack = [fileURLToPath(new URL('./public', import.meta.url))];
      while (stack.length) {
        const dir = stack.pop();
        for (const e of readdirSync(dir, { withFileTypes: true })) {
          const p = join(dir, e.name);
          if (e.isDirectory()) stack.push(p);
          else if (/^savefile.*\.json$/i.test(e.name)) {
            throw new Error(`${p} would be published with the app. Move it out of public/ (e.g. local/savefile.json, which is git-ignored).`);
          }
        }
      }
    },
  };
}

export default defineConfig({
  base,
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  build: {
    outDir: 'dist',
    target: 'es2020',
  },
  plugins: [
    forbidSavefileInPublic(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: ['icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png'],
      manifest: {
        name: 'DexTracker',
        short_name: 'DexTracker',
        description: 'Personal Pokémon living-dex collection tracker.',
        theme_color: '#1aa6a0',
        background_color: '#dcefa0',
        display: 'standalone',
        icons: [
          { src: 'icons/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any maskable' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
      },
      workbox: {
        // Precache the app shell + bundled assets + seed data for offline use.
        globPatterns: ['**/*.{js,css,html,svg,png,jpg,json}'],
        // Belt and braces with forbidSavefileInPublic(): never precache a savefile.
        globIgnores: ['**/savefile*.json'],
        // reference_data.json is ~0.5 MB; allow it past the default 2 MB cap anyway.
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        navigateFallback: `${base}index.html`,
        runtimeCaching: [
          {
            // Bulbagarden (behind Cloudflare) 403s on bursts. Loaded in CORS mode
            // by icon(), so responses carry a real status — cache ONLY 200 so a
            // 403 is never stored and replayed. (Caching status 0 here is what
            // poisoned the old cache: an opaque 403 was indistinguishable from a
            // good image.) Cache name bumped to abandon any poisoned entries.
            urlPattern: ({ url }) => url.hostname === 'archives.bulbagarden.net',
            handler: 'CacheFirst',
            options: {
              cacheName: 'sprite-images-bulba-v2',
              expiration: { maxEntries: 6000, maxAgeSeconds: 60 * 60 * 24 * 60 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            // Other external sprite hosts (serebii, etc.) — no CORS, so responses
            // are opaque (status 0). These hosts don't 403 on bursts, so opaque
            // caching is safe here.
            urlPattern: ({ url }) => url.origin !== self.location.origin,
            handler: 'CacheFirst',
            options: {
              cacheName: 'sprite-images-v2',
              expiration: { maxEntries: 6000, maxAgeSeconds: 60 * 60 * 24 * 60 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
});
