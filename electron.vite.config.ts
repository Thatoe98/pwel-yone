import react from '@vitejs/plugin-react'
import autoprefixer from 'autoprefixer'
import { defineConfig } from 'electron-vite'
import tailwindcss from 'tailwindcss'

export default defineConfig({
  main: {},
  preload: {},
  renderer: {
    root: 'src/renderer',
    plugins: [react()],
    css: { postcss: { plugins: [tailwindcss(), autoprefixer()] } },
    build: { rollupOptions: { input: 'src/renderer/index.html' } }
  }
})
