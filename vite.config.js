import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['apple-touch-icon.png'],
      manifest: {
        name: 'Rehoja — Editor PDF local',
        short_name: 'Rehoja',
        description:
          'Editor de PDF 100 % local en el navegador: páginas, texto, imágenes, formularios, marca de agua y numeración. Tus archivos nunca salen del equipo.',
        lang: 'es',
        dir: 'ltr',
        theme_color: '#121419',
        background_color: '#121419',
        display: 'standalone',
        orientation: 'any',
        start_url: './',
        scope: './',
        categories: ['productivity', 'utilities'],
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'pwa-maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // El bundle de pdf-lib + pdf.js y el worker superan los 2 MB por defecto.
        globPatterns: ['**/*.{js,mjs,css,html,ico,png,svg,webmanifest}'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        navigateFallback: 'index.html',
      },
    }),
  ],
  base: './',
  server: { port: 5173, open: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 4000 },
})
