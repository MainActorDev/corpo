// What the three checks share: the browser, the address, and a page that reports every error.
import { resolve } from 'node:path'
import { chromium } from '../../../../web/node_modules/@playwright/test/index.mjs'

const file = `file://${resolve(import.meta.dirname, '../../index.html')}`
export const browser = await chromium.launch({ channel: 'chrome' })
export const states = ['busy', 'calm', 'large', 'new', 'first-day', 'over', 'no-price', 'no-price-all', 'away', 'longest']
export async function newPage(width, bad, zone = 'Asia/Jakarta') {
  const page = await browser.newPage({ viewport: { width, height: width === 390 ? 844 : 900 }, timezoneId: zone })
  page.setDefaultTimeout(4000)
  page.on('pageerror', e => bad(`error ${e.message}`))
  page.on('console', m => ['error', 'warning'].includes(m.type()) && bad(`console ${m.text()}`))
  page.on('request', r => !/^(file|data|blob|about):/.test(r.url()) && bad(`request ${r.url()}`))
  return page
}
/** Opens a screen afresh. The server of "away" is gone after one second, and the app says so two seconds later. */
export async function open(page, at) {
  await page.goto('about:blank')
  await page.goto(`${file}#/${at}`)
  await page.waitForTimeout(at.includes('away') ? 3500 : 450)
}
/** Each job in one of four pages at the same time. */
export async function all(jobs, work) {
  await Promise.all(Array.from({ length: 4 }, async () => { for (let job = jobs.shift(); job; job = jobs.shift()) await work(job) }))
}
