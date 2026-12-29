import { expect, test } from '@playwright/test'

test.beforeEach(({ page }) => page.goto('/'))

test('tab goes field, then button', async ({ page }) => {
  await page.keyboard.press('Tab')
  await expect(page.getByLabel('Work email')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Join' })).toBeFocused()
})

test('enter sends the form', async ({ page }) => {
  await page.route('**/api/signups', r => r.fulfill({ status: 201 }))
  await page.getByLabel('Work email').fill('sam@company.com')
  await page.keyboard.press('Enter')
  await expect(page.getByText('You are on the list.')).toBeVisible()
})

test('a wrong address keeps focus', async ({ page }) => {
  await page.getByLabel('Work email').fill('sam@company')
  await page.keyboard.press('Enter')
  await expect(page.getByLabel('Work email')).toBeFocused()
  await expect(page.getByText('Add the ending, like .com')).toBeVisible()
})
