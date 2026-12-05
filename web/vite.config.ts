import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// Backend: ASP.NET Core on localhost (src/VaccNav.Api). Everything stays on this machine.
// API_TARGET overrides it, e.g. when Docker already uses 5163.
const apiTarget = process.env.API_TARGET ?? 'http://localhost:5163'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Vaccination Navigator',
        short_name: 'VaccNav',
        start_url: '/',
        display: 'standalone',
        icons: [{ src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml' }],
      },
      workbox: {
        // Precache fonts, canton coats of arms, the booklet file converters, the WebAssembly rules engine
        // (public/engine), the 3D models/posters and the UI sounds, so the app works fully offline.
        globPatterns: ['**/*.{js,mjs,css,html,svg,woff2,wasm,glb,png,wav}'],
        // The PDF renderer (pdf.js worker) and HEIC decoder are large but must work offline too.
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        // Never cache API responses: they may contain patient data.
        navigateFallbackDenylist: [/^\/api\//],
      },
    }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@data': path.resolve(__dirname, '../data'),
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    host: 'localhost',
    proxy: { '/api': apiTarget },
    // Allow importing the generated canton table from ../data.
    fs: { allow: ['..'] },
  },
  build: {
    outDir: 'dist',
  },
})
