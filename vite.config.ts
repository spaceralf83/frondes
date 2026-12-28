import { copyFileSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

function includeRootLicense(): Plugin {
  const rootLicensePath = resolve(import.meta.dirname, 'LICENSE');

  return {
    name: 'include-root-license',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url === '/LICENSE') {
          res.setHeader('Content-Type', 'text/plain; charset=utf-8');
          res.end(readFileSync(rootLicensePath, 'utf8'));
          return;
        }
        next();
      });
    },
    writeBundle(options) {
      const outDir = options.dir ? resolve(options.dir) : resolve(import.meta.dirname, 'dist');
      copyFileSync(rootLicensePath, resolve(outDir, 'LICENSE'));
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    includeRootLicense(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: [
        'favicon.svg',
        'apple-touch-icon.png',
        'pwa-192x192.png',
        'pwa-512x512.png',
        'pwa-maskable-512x512.png',
      ],
      manifest: {
        name: 'nit-x — Fediverse Client',
        short_name: 'nit-x',
        description:
          'Schnelles, chronologisches Frontend für Mastodon und GoToSocial.',
        lang: 'de',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait-primary',
        background_color: '#000000',
        theme_color: '#000000',
        categories: ['social', 'communication'],
        icons: [
          {
            src: '/pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/pwa-maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        importScripts: ['/push-sw.js'],
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        globIgnores: ['bergamot/**'],
        runtimeCaching: [
          {
            urlPattern: /\/bergamot\//,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'nit-x-bergamot-engine-v1',
            },
          },
        ],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [
          /^\/LICENSE$/,
          /^\/THIRD_PARTY_NOTICES\.(?:md|html)$/,
          /^\/licenses\//,
          /^\/bergamot\//,
        ],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
      },
      devOptions: {
        enabled: true,
      },
    }),
  ],
});
