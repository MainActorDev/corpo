import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

const root = import.meta.dirname

// Colours as plain sRGB and width rules as container rules. The design tool reads both; the look is the same.
function plainCss(css) {
  const hex = v => `#${v.map(x => Math.round(Math.min(1, Math.max(0, x)) * 255).toString(16).padStart(2, '0')).join('')}`
  const gamma = x => x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055
  const oklch = (l, c, h) => oklab(l, c * Math.cos(h * Math.PI / 180), c * Math.sin(h * Math.PI / 180))
  const oklab = (l, a, b) => {
    const [x, y, z] = [l + 0.3963377774 * a + 0.2158037573 * b, l - 0.1055613458 * a - 0.0638541728 * b, l - 0.0894841775 * a - 1.291485548 * b].map(v => v ** 3)
    return hex([4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z, -1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z, -0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z].map(gamma))
  }
  const hsl = (h, s, l) => {
    const f = n => { const k = (n + h / 30) % 12; return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)) }
    return hex([f(0), f(8), f(4)])
  }
  const source = readFileSync(resolve(root, 'style.css'), 'utf8')
  const tokens = name => [...source.match(new RegExp(`\\n  ${name.replace('.', '\\.')} \\{([^}]*)\\}`))[1].matchAll(/--([\w-]+): ([\d.]+) ([\d.]+)% ([\d.]+)%;/g)].map(([, n, h, s, l]) => `--c-${n}:${hsl(+h, s / 100, l / 100)}`).join(';')
  return `${css
    .replace(/oklch\(([\d.]+)(%?) ([\d.]+) ([\d.]+)\)/g, (_, l, p, c, h) => oklch(p ? l / 100 : +l, +c, +h))
    .replace(/oklab\(([\d.]+)% (-?[\d.]+) (-?[\d.]+)\/([\d.]+)\)/g, (_, l, a, b, alpha) => `${oklab(l / 100, +a, +b)}${Math.round(alpha * 255).toString(16).padStart(2, '0')}`)
    .replace(/color-mix\(in oklab, ?hsl\(var\((--[\w-]+)\)\) ([\d.]+)%, ?transparent\)/g, 'hsl(var($1) / $2%)')
    .replaceAll('color-mix(in oklab,', 'color-mix(in srgb,')
    .replace(/@media not all and (\((?:min-|max-)?width[^)]*\))/g, '@container app not $1')
    .replace(/@media (\((?:min-|max-)?width[^)]*\))/g, '@container app $1')}\n:root{${tokens(':root')}}.dark{${tokens('.dark')}}`
}

// One file out: put the built script and styles inside the page.
function inline() {
  return {
    name: 'inline',
    enforce: 'post',
    writeBundle(options, bundle) {
      const files = Object.values(bundle)
      const js = files.find(f => f.type === 'chunk').code.replaceAll('</script', '<\\/script')
      const css = plainCss(String(files.find(f => f.fileName.endsWith('.css')).source))
      const page = readFileSync(resolve(root, 'page.html'), 'utf8')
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
    outDir: resolve(root, '../out'),
    emptyOutDir: true,
    assetsInlineLimit: 1e8,
    cssCodeSplit: false,
    modulePreload: false,
    rollupOptions: { input: resolve(root, 'main.ts'), output: { format: 'iife' } },
  },
})
