// Loads a page the way a phone does, and says where the time went.
import { chromium } from 'playwright'
import { device, network, url } from './options.mjs'

const browser = await chromium.launch()
const page = await browser.newPage({ ...device })
await network.apply(page)
await page.goto(url, { waitUntil: 'load' })

const list = await page.evaluate(() => performance.getEntriesByType('resource').map(r => ({ type: r.initiatorType, name: r.name, ms: r.duration, size: r.transferSize })))
print(group(list))
await browser.close()
