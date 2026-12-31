// The largest skills that the server takes. No page may break or stand still with them. The times go into the log of the run.
import type { Page } from '@playwright/test'
import { choose, folder, give, main, skillNamed, writeSkill } from './support/skills.ts'
import { expect, signIn, test } from './support/test.ts'

test.use({ program: 'real' })
/** Generous, because the machine of a test can be busy. A page that builds a piece for every line needs many times that. */
const MOST = 5000
/** Until the page is drawn and can be used again. */
async function timed(page: Page, what: string, work: () => Promise<unknown>): Promise<void> {
  const from = Date.now()
  await work()
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => setTimeout(done))))
  const ms = Date.now() - from
  console.log(`${what}: ${ms} ms`)
  expect.soft(ms, what).toBeLessThan(MOST)
}

const line = 'A line of text that is as long as most lines are.\n'
const LARGEST: Record<string, { body: string, files: { path: string, text: string }[], open: string }> = {
  'a-hundred-files': { body: line, files: Array.from({ length: 99 }, (_, i) => ({ path: `part/${String(i).padStart(3, '0')}.md`, text: line.repeat(200) })), open: 'part/050.md' },
  'a-long-text': { body: '- x\n'.repeat(15_900), files: [], open: 'SKILL.md' },
  'one-line': { body: line, files: [{ path: 'data.csv', text: 'word "x", '.repeat(99_000) }], open: 'data.csv' },
  'no-space': { body: line, files: [{ path: 'data.txt', text: 'x'.repeat(990_000) }], open: 'data.txt' },
  'only-breaks': { body: line, files: [{ path: 'empty.txt', text: '\n'.repeat(990_000) }], open: 'empty.txt' },
  // Each of them is small, but a page that shows all of them has half a million lines.
  'breaks-in-all-files': { body: line, files: Array.from({ length: 98 }, (_, i) => ({ path: `part/${String(i).padStart(3, '0')}.md`, text: 'x\n'.repeat(4900) })), open: 'part/050.md' },
}

for (const [name, { body, files, open }] of Object.entries(LARGEST)) {
  test(`the largest skill: ${name}`, async ({ page, site }) => {
    await signIn(page, site)
    const id = await writeSkill(page, { name, body, files })
    await timed(page, `${name}, page`, async () => { await page.goto(`/company/skills/${id}`); await page.locator('[data-text]').waitFor() })
    await timed(page, `${name}, open a file`, () => page.locator(`[data-file="${open}"]`).click())
    await timed(page, `${name}, scroll to the end`, () => page.locator('[data-skill-page]').evaluate(e => { e.scrollTop = e.scrollHeight }))
    await timed(page, `${name}, switch an agent on`, () => page.getByRole('switch', { name: 'Let the Designer use' }).click())
    await timed(page, `${name}, old version`, async () => { await page.getByRole('button', { name: 'Show version 1' }).click(); await page.locator('[data-old-version] pre').last().waitFor() })
    await page.keyboard.press('Escape')
    await timed(page, `${name}, form`, async () => { await page.locator('[data-edit]').click(); await page.locator('[data-editor]').waitFor() })
    if (open !== 'SKILL.md') await timed(page, `${name}, file in the form`, async () => { if (files.length > 11) await page.getByLabel('File', { exact: true }).selectOption(open); else await page.locator(`[data-file="${open}"]`).click() })
    const text = page.locator('[data-field=text] textarea')
    await text.focus()
    await timed(page, `${name}, one letter`, () => page.keyboard.type('x'))
    await timed(page, `${name}, reload with typed text`, async () => { await page.reload(); await expect(page.locator('[data-editor]')).toBeVisible() })
    await timed(page, `${name}, save`, async () => { await page.getByRole('button', { name: 'Save', exact: true }).click(); await page.locator('[data-skill-page]').waitFor() })
    await expect(page.locator('[data-version="2"]')).toBeVisible()

    const dir = folder({ 'SKILL.md': main(`${name}-2`, body), ...Object.fromEntries(files.map(f => [f.path, f.text])) })
    await page.goto('/company/skills/import')
    await timed(page, `${name}, import, all text`, async () => { await choose(page, dir); await page.locator('[data-import-file]').last().waitFor() })
    await timed(page, `${name}, import, jump to the last file`, () => page.locator('[data-jump]').last().click())
    await expect(page.locator('[data-import-file]').last()).toBeInViewport()
    await timed(page, `${name}, import, save`, async () => { await page.locator('[data-save]').click(); await page.locator('[data-skill-page]').waitFor() })
    expect((await skillNamed(page, `${name}-2`)).files).toBe(files.length + 1)
  })
}

test('two hundred skills', async ({ page, site }) => {
  test.setTimeout(120_000)
  await signIn(page, site)
  for (let n = 0; n < 199; n++) await writeSkill(page, { name: `skill-${n}`, description: 'x'.repeat(1024), settings: Array.from({ length: 10 }, (_, i) => ({ id: `s${i}`, label: `Setting ${i}`, kind: 'text' as const, value: 'x', choices: [] })) })
  const long = await writeSkill(page, { name: 'w'.repeat(64) })
  await give(page, long, 'Designer')
  await timed(page, '200 skills, list', async () => { await page.goto('/company/skills'); await expect(page.locator('[data-skill]')).toHaveCount(200) })
  await timed(page, '200 skills, find one', async () => { await page.getByLabel('Find a skill').fill('SKILL-77'); await expect(page.locator('[data-skill]')).toHaveCount(1) })
  await page.goto('/company')
  await page.getByRole('link', { name: 'Designer' }).click()
  await page.locator('[data-others]').waitFor()
  await timed(page, '200 skills, all on a profile', async () => { await page.locator('[data-others]').click(); await expect(page.locator('[data-agent-skills] [data-use]')).toHaveCount(200) })
  await timed(page, '200 skills, hire', async () => { await page.goto('/company/hire'); await expect(page.locator('[data-hire-skills] [data-use]')).toHaveCount(200) })
})
