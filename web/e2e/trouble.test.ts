// What the page does when the server fails for a moment without going away.
import { SECOND, expect, signIn, test, threadOf, untilState } from './support/test.ts'

test('a request that fails while the stream stands is asked again by itself', async ({ page, site }) => {
  await signIn(page, site)
  await untilState(page, SECOND, 'needs_you')
  await page.goto('/needs')
  await expect(page.locator('[data-need]')).toBeVisible()
  const { id } = (await (await page.request.get('/api/questions')).json() as { questions: { id: string }[] }).questions[0]!
  await page.route('**/api/questions', r => r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"internal","message":"Something went wrong inside the server."}' }), { times: 1 })
  // Answered from outside this page, so only the event tells it.
  await page.evaluate(q => fetch(`/api/questions/${q}/answer`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ requestId: crypto.randomUUID(), answer: 'Developers' }) }), id)
  await expect(page.locator('[data-nothing]')).toBeVisible()
})

test('a page that opened while the server went away goes on by itself', async ({ page, site }) => {
  await signIn(page, site)
  await untilState(page, SECOND, 'needs_you')
  const { path } = await threadOf(page, SECOND)
  let away = true
  await page.route('**/api/**', r => away ? r.abort() : r.continue())
  await page.goto(path)
  await expect(page.getByText('The server cannot be reached.').first()).toBeVisible()
  away = false
  await expect(page.locator('[data-panel] [data-need]')).toBeVisible()
  // And it hears what happens from now on.
  await page.getByRole('button', { name: 'Developers' }).click()
  await expect(page.locator('[data-finished]')).toBeVisible()
})

test('a first answer that failed can be asked for again', async ({ page, site }) => {
  await signIn(page, site)
  // A stream that opens would ask again by itself, so there is none here.
  await page.route('**/api/live*', r => r.abort())
  await page.route('**/api/questions', r => r.fulfill({ status: 400, contentType: 'application/json', body: '{"error":"bad_input","message":"The request cannot be read."}' }))
  await page.goto('/needs')
  await expect(page.locator('[data-loading]')).toContainText('The request cannot be read.')
  await page.unroute('**/api/questions')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.locator('[data-nothing], [data-need]')).toBeVisible()
})
