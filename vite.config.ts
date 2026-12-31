import { execSync } from 'node:child_process';
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

function resolveBuildId(command: 'build' | 'serve'): string {
  if (command === 'serve') return 'dev';
  const explicit = process.env.VITE_APP_BUILD_ID?.trim();
  if (explicit) return explicit;

  let shortSha = process.env.GITHUB_SHA?.trim().slice(0, 12) || '';
  if (!shortSha) {
    try {
      shortSha = execSync('git rev-parse --short=12 HEAD', {
        cwd: import.meta.dirname,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
    } catch {
      shortSha = 'build';
    }
  }

  const suffix = process.env.GITHUB_RUN_ID?.trim() || Date.now().toString(36);
  return `${shortSha}-${suffix}`;
}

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

function appVersionManifest(buildId: string): Plugin {
  const payload = `${JSON.stringify({ buildId })}\n`;

  return {
    name: 'app-version-manifest',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const pathname = req.url?.split('?')[0];
        if (pathname === '/version.json') {
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          res.end(payload);
          return;
        }
        next();
      });
    },
    writeBundle(options) {
      const outDir = options.dir ? resolve(options.dir) : resolve(import.meta.dirname, 'dist');
      writeFileSync(resolve(outDir, 'version.json'), payload, 'utf8');
    },
  };
}

// https://vite.dev/config/
export default defineConfig(({ command }) => {
  const buildId = resolveBuildId(command);

  return {
    define: {
      __APP_BUILD_ID__: JSON.stringify(buildId),
    },
    plugins: [
      react(),
      includeRootLicense(),
      appVersionManifest(buildId),
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: false,
        includeAssets: [
          'favicon.svg',
          'favicon-16x16.png',
          'favicon-32x32.png',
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
          background_color: '#f3f0e6',
          theme_color: '#f3f0e6',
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
          globIgnores: ['bergamot/**', 'version.json'],
          runtimeCaching: [
            {
              urlPattern: /\/version\.json(?:\?.*)?$/,
              handler: 'NetworkOnly',
            },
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
            /^\/version\.json$/,
            /[?&]_v=/,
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
  };
});
