// Puts each pair on one picture: the design on the left, the app on the right. Run after pairs.ts, with the same PAIRS.
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { test } from '@playwright/test'

test('side by side', async ({ browser }) => {
  const out = process.env.PAIRS!
  mkdirSync(resolve(out, 'both'), { recursive: true })
  for (const name of readdirSync(out).filter(f => f.endsWith('-app.png')).map(f => f.slice(0, -8))) {
    const files = ['sketch', 'app'].map(who => resolve(out, `${name}-${who}.png`))
    if (!files.every(existsSync)) continue
    const wide = name.startsWith('1440')
    const page = await browser.newPage({ viewport: { width: wide ? 2900 : 800, height: wide ? 900 : 844 } })
    await page.setContent(`<body style="margin:0;display:flex;gap:20px;background:#f0f">${files.map(f => `<img src="data:image/png;base64,${readFileSync(f).toString('base64')}">`).join('')}</body>`)
    await page.screenshot({ path: resolve(out, 'both', `${name}.png`) })
    await page.close()
  }
})
