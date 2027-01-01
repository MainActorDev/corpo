import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import tailwindcss from '../../../web/node_modules/@tailwindcss/vite/dist/index.mjs'
import vue from '../../../web/node_modules/@vitejs/plugin-vue/dist/index.mjs'
import { patches } from './patches.mjs'

const root = import.meta.dirname
const web = resolve(root, '../../../web/src')
const out = join(tmpdir(), 'corpo-sketch-006')

/** The pages of the app, with the few lines that the dashboard changes. A line that is not there exactly once stops the build. */
function patched() {
  const left = new Set(Object.keys(patches))
  return {
    name: 'patched',
    enforce: 'pre',
    load(id) {
      const name = id.startsWith(`${web}/`) ? id.slice(web.length + 1) : ''
      if (!patches[name]) return null
      left.delete(name)
      return patches[name].reduce((text, [from, to]) => {
        if (text.split(from).length !== 2) throw new Error(`${name}: not there exactly once: ${from}`)
        return text.replace(from, () => to)
      }, readFileSync(id, 'utf8'))
    },
    // The sketch has no packages of its own. It takes those of the app.
    resolveId(source, importer) {
      return importer?.startsWith(`${root}/`) && /^[@a-z]/.test(source) && !source.startsWith('@web') && !source.startsWith('@repo') && !source.startsWith('@sketch')
        ? this.resolve(source, join(web, 'main.ts'), { skipSelf: true }) : null
    },
    buildEnd(error) { if (!error && left.size) throw new Error(`Never used: ${[...left]}`) },
  }
}

/** One file out: the script and the styles go inside the page. */
function inline() {
  return {
    name: 'inline',
    enforce: 'post',
    writeBundle(options, bundle) {
      const files = Object.values(bundle)
      const js = files.find(f => f.type === 'chunk').code.replaceAll('</script', '<\\/script')
      const css = String(files.find(f => f.fileName.endsWith('.css')).source)
      const page = readFileSync(resolve(root, 'page.html'), 'utf8').replace('%CSS%', () => css).replace('%JS%', () => js)
      writeFileSync(resolve(root, '../index.html'), page)
      rmSync(options.dir, { recursive: true, force: true })
    },
  }
}

export default defineConfig()
function defineConfig() {
  return {
    root,
    cacheDir: join(tmpdir(), 'corpo-sketch-006-cache'),
    plugins: [patched(), vue(), tailwindcss(), inline()],
    resolve: { alias: { '@repo/shadcn-vue': join(web, 'shadcn-vue'), '@web': web, '@sketch': root } },
    build: {
      outDir: out, emptyOutDir: true, assetsInlineLimit: 1e8, cssCodeSplit: false, modulePreload: false, chunkSizeWarningLimit: 5000,
      rollupOptions: { input: join(root, 'main.ts'), output: { format: 'iife' } },
    },
  }
}
