// Who moved the chat: the reader, or content that came.
import { SECOND, expect, signIn, test, threadOf, untilState } from './support/test.ts'

test('the chat stays at its end when content moves it by one pixel, and leaves it when the reader does', async ({ page, site }) => {
  await page.setViewportSize({ width: 390, height: 600 })
  await signIn(page, site)
  await untilState(page, SECOND, 'needs_you')
  await page.goto((await threadOf(page, SECOND)).path.replace(/\/[^/]+$/, ''))
  const box = page.locator('[aria-label="Messages"][data-scroll]')
  const fromEnd = () => box.evaluate(e => Math.round(e.scrollHeight - e.scrollTop - e.clientHeight))
  await expect(page.locator('[data-entry]')).toHaveCount(3)
  await expect.poll(fromEnd).toBeLessThan(2)
  /** New content, and in the same moment a move up by so many pixels. */
  const grow = (up: number) => box.evaluate((e, by) => new Promise<void>((done) => {
    const more = document.createElement('div')
    more.style.height = '80px'
    e.firstElementChild!.append(more)
    e.scrollTop -= by
    setTimeout(done, 200)
  }), up)
  // Which comes first, the scroll or the new size, differs from time to time.
  for (let i = 0; i < 10; i++) {
    await grow(1)
    expect(await fromEnd()).toBeLessThan(2)
  }
  await grow(60)
  expect(await fromEnd()).toBeGreaterThan(100)
  await expect(page.getByRole('button', { name: 'Scroll to bottom' })).toBeVisible()
})
