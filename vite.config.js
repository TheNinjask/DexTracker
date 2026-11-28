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
        globIgnores: [
          // Belt and braces with forbidSavefileInPublic(): never precache a savefile.
          '**/savefile*.json',
          // Tool / challenge picker art is ~20 MB of full-size images shown at <=96px.
          // Precaching it made the first visit download all of it before the app was
          // "installed"; instead it is cached on first view (runtime rule below).
          'tools/**/*.{png,jpg}',
          'challenges/**/*.{png,jpg}',
        ],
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
            // The other known sprite hosts — no CORS, so responses are opaque (status
            // 0) and a 404 looks identical to a good image. These hosts don't 403 on
            // bursts, so caching opaque responses is acceptable, but only for these
            // hosts: a blanket "any cross-origin URL" rule also cached PeerJS
            // signaling and would cache any future third-party fetch. The lifetime is
            // short (14 days) so a sprite that did not exist yet, and was cached as a
            // 404, is retried soon after upstream adds it. (The host list is inline
            // because workbox serialises this function into sw.js — it cannot see
            // variables from this file.) Cache name bumped to drop entries cached
            // under the old catch-all rule, including stuck 404s.
            urlPattern: ({ url }) => ['serebii.net', 'www.serebii.net', 'cdn2.steamgriddb.com'].includes(url.hostname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'sprite-images-v3',
              expiration: { maxEntries: 6000, maxAgeSeconds: 60 * 60 * 24 * 14 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // Our own tool / challenge images (see globIgnores). Same-origin, so
            // responses are real and only 200s are kept. Stale-while-revalidate: the
            // files are not content-hashed, so a replaced image shows up on the next
            // view after a deploy. Offline, only images seen at least once are there.
            urlPattern: ({ url }) => url.origin === self.location.origin && /\/(tools|challenges)\/.+\.(png|jpe?g)$/i.test(url.pathname),
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'app-images-v1',
              expiration: { maxEntries: 120 },
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
      },
    }),
  ],
});
