import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

const isCapacitorBuild = process.env.VITE_APP_TARGET === 'capacitor';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      disable: isCapacitorBuild,
      registerType: 'autoUpdate',
        includeAssets: ['icon.svg', 'icon-maskable.svg', 'icon-192.png', 'icon-512.png'],
        manifest: {
          name: 'Cadence — Tactile Habit Momentum',
          short_name: 'Cadence',
          description:
            'Calm, editorial-minimalist habit tracker built around elastic Momentum Dynamics.',
          theme_color: '#F7F6F2',
          background_color: '#F7F6F2',
          display: 'standalone',
          orientation: 'portrait',
          start_url: '/',
          icons: [
            {
              src: 'icon-192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'icon-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'icon.svg',
              sizes: 'any',
              type: 'image/svg+xml',
              purpose: 'any',
            },
            {
              src: 'icon-maskable.svg',
              sizes: 'any',
              type: 'image/svg+xml',
              purpose: 'maskable',
            },
          ],
        },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        navigateFallbackDenylist: [/^\/\.well-known\//],
      },
    }),
  ],
});
