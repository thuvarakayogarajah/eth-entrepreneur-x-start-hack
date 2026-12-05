import path from 'node:path'
import { defineConfig } from 'vitest/config'

// Unit tests run in Node: pure logic and model files, no browser or WebGL.
export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@data': path.resolve(__dirname, '../data'),
    },
  },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
})
