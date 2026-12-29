import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

// The dev server stays on this machine: no `host` here and no --host in a script.
export default defineConfig({
  plugins: [vue(), tailwindcss()],
  resolve: { alias: { '@repo/shadcn-vue': fileURLToPath(new URL('src/shadcn-vue', import.meta.url)) } },
  server: { proxy: { '/api': 'http://127.0.0.1:4180' } },
  // The content rules allow no inline files.
  build: { assetsInlineLimit: 0 },
})
