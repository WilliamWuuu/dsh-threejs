import { defineConfig } from 'vite'

// Relative base keeps the prebuilt site portable inside any GitHub Pages subdirectory.
export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    target: 'es2022',
    chunkSizeWarningLimit: 1200,
  },
})
