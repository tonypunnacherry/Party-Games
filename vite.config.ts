import { defineConfig } from 'vitest/config';
import preact from '@preact/preset-vite';
import { nodePolyfills } from 'vite-plugin-node-polyfills';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: './',
  plugins: [
    preact(),
    nodePolyfills({
      include: ['buffer', 'events', 'process', 'stream', 'util'],
      globals: { Buffer: true, global: true, process: true },
    }),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['party.svg'],
      manifest: {
        name: 'Hotspot Party Games',
        short_name: 'Party Games',
        description: 'Offline-first party games for friends nearby.',
        theme_color: '#fff7e8',
        background_color: '#fff7e8',
        display: 'standalone',
        start_url: './',
        scope: './',
        launch_handler: { client_mode: ['focus-existing', 'auto'] },
        icons: [{ src: './party.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,woff2,png,webmanifest}'],
        navigateFallback: 'index.html',
        navigateFallbackAllowlist: [/./],
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/testSetup.ts'],
    clearMocks: true,
  },
});
