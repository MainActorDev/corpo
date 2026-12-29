import type { ProjectsAnswer } from '../../server/src/api-types.ts'
import { api, expect, onNextPost, signIn, test } from './support/test.ts'
import { saveKeys } from './support/company.ts'

test.use({ program: 'real' })

test('a goal is needed, a double click makes one project, and so does a retry', async ({ page, site }) => {
  await signIn(page, site)
  await saveKeys(page)
  const projects = async () => (await api<ProjectsAnswer>(page, '/api/projects')).projects.map(p => [p.name, p.goal])
  await page.goto('/projects/new')
  const goal = page.getByLabel('Goal')
  const create = page.getByRole('button', { name: 'Create project' })
  await expect(goal).toBeFocused()
  await expect(create).toBeDisabled()
  await expect(page.getByText('Write the goal first')).toBeVisible()
  await goal.fill('   ')
  await expect(create).toBeDisabled()

  // Without a name of its own it gets the first words of the goal.
  await goal.fill('Write a welcome mail for new users, short.')
  await create.evaluate((b: HTMLButtonElement) => { b.click(); b.click() })
  await expect(page).toHaveURL(/\/projects\/(?!new)[\w-]+$/)
  await expect(page.getByLabel('Message the project')).toBeFocused()
  expect(await projects()).toEqual([['Write a welcome mail for', 'Write a welcome mail for new users, short.']])

  // The button is in the list of projects.
  await page.getByRole('link', { name: 'New project' }).click()
  await expect(goal).toHaveValue('')
  await goal.fill('Second goal')
  await page.getByLabel('Short name').fill('Second')
  // The server makes it, but its answer gets lost. The page still has everything, also after a reload.
  await onNextPost(page, '**/api/projects', async r => { await r.fetch(); await r.abort() })
  await create.click()
  await expect(page.getByRole('alert')).toContainText('Your text is still here.')
  await page.reload()
  await expect(goal).toHaveValue('Second goal')
  await expect(page.getByLabel('Short name')).toHaveValue('Second')
  await create.click()
  await expect(page).toHaveURL(/\/projects\/(?!new)[\w-]+$/)
  await expect(page.getByRole('heading', { name: 'Second', exact: true })).toBeVisible()
  expect(await projects()).toEqual([['Write a welcome mail for', 'Write a welcome mail for new users, short.'], ['Second', 'Second goal']])
  // The box is asked to be ready only once.
  await page.reload()
  await expect(page.getByLabel('Message the project')).not.toBeFocused()
})
