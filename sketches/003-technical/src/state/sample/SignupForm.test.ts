import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, expect, test, vi } from 'vitest'
import SignupForm from '../src/components/SignupForm.vue'
import { save } from '../src/lib/signup'

vi.mock('../src/lib/signup', () => ({ save: vi.fn() }))
beforeEach(() => vi.mocked(save).mockReset())

async function submit(address: string) {
  const form = mount(SignupForm, { attachTo: document.body })
  await form.get('input').setValue(address)
  await form.get('form').trigger('submit')
  await flushPromises()
  return form
}

test('shows the problem beside the field', async () => {
  const form = await submit('sam@company')
  expect(form.get('#email-help').text()).toBe('Add the ending, like .com')
  expect(form.get('input').attributes('aria-invalid')).toBe('true')
  expect(save).not.toHaveBeenCalled()
})

test('moves focus back to the field', async () => {
  const form = await submit('')
  expect(document.activeElement).toBe(form.get('input').element)
})

test('says when the address is taken', async () => {
  vi.mocked(save).mockResolvedValue({ ok: false, taken: true })
  const form = await submit('sam@company.com')
  expect(form.get('#email-help').text()).toBe('You are already on the list')
})

test('confirms after joining', async () => {
  vi.mocked(save).mockResolvedValue({ ok: true, taken: false })
  const form = await submit('sam@company.com')
  expect(form.text()).toBe('You are on the list.')
})
