import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

const root = import.meta.dirname
const variant = process.env.VARIANT

// One file out: put the built script and styles inside the page.
function inline() {
  return {
    name: 'inline',
    enforce: 'post',
    writeBundle(options, bundle) {
      const files = Object.values(bundle)
      const js = files.find(f => f.type === 'chunk').code.replaceAll('</script', '<\\/script')
      const css = String(files.find(f => f.fileName.endsWith('.css')).source)
      const page = readFileSync(resolve(root, 'page.html'), 'utf8')
        .replace('%TITLE%', () => variant === 'a' ? 'A, channel' : 'B, workbench')
        .replace('%CSS%', () => css)
        .replace('%JS%', () => js)
      for (const f of files)
        rmSync(resolve(options.dir, f.fileName))
      writeFileSync(resolve(options.dir, 'index.html'), page)
    },
  }
}

export default defineConfig({
  root,
  cacheDir: resolve(root, '../.vite-cache'),
  plugins: [vue(), tailwindcss(), inline()],
  resolve: { alias: { '@repo/shadcn-vue': resolve(root, 'shadcn-vue') } },
  build: {
    outDir: resolve(root, '../out', variant),
    emptyOutDir: true,
    assetsInlineLimit: 1e8,
    cssCodeSplit: false,
    modulePreload: false,
    rollupOptions: { input: resolve(root, variant, 'main.ts'), output: { format: 'iife' } },
  },
})
