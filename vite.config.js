import { defineConfig } from 'vite'

export default defineConfig({
  root: 'client',
  esbuild: { jsx: 'automatic' },
  build: { outDir: '../dist', emptyOutDir: true },
})
