// Tools of plugins as the owner sees them: before and after the install, Docker that is missing or not ready, "Try it", the last problem,
// the access of an agent, the steps of a run, and the example of the guide. Docker is a stand-in, so this says nothing about the container.
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Page } from '@playwright/test'
import type { ContainersAnswer, PluginInfo, PluginsAnswer } from '../../server/src/api-types.ts'
import { LIMITS, runArgs } from '../../server/src/plugins/tools/box.ts'
import { finish, step, turns } from '../../server/test/support/fakes.ts'
import { toolPlugin, type ToolMaker } from '../../server/test/support/tools.ts'
import { ready, say, send } from './support/company.ts'
import { keyboard } from './support/keyboard.ts'
import { look } from './support/look.ts'
import { call, plays, work, type Outside, type Reply } from './support/outside.ts'
import { chooseFolder, chooseZip, copyOf, sendPackage, systemZip, zipOf } from './support/packages.ts'
import { install, removePlugin } from './support/plugins.ts'
import { agentId } from './support/skills.ts'
import type { Site } from './support/site.ts'
import { LAPTOP, PHONE, api, expect, onNextPost, signIn, test, threadOf, untilState } from './support/test.ts'

test.use({ program: 'real', timezoneId: 'Asia/Jakarta' })

const EXAMPLE = 'docs/plugins/tools-example'
const docker = (page: Page) => page.locator('[data-docker]')
const tried = (page: Page) => page.locator('[data-tried]')
const tool = (page: Page, name: string) => page.locator(`[data-tool="${name}"]`)
const todo = (page: Page, id: string) => page.locator(`[data-todo="${id}"]`)
const info = async (page: Page, id: string): Promise<PluginInfo> => (await api<PluginsAnswer>(page, '/api/plugins')).plugins.find(p => p.id === id)!
/** The page asks every 5 seconds, and the server asks Docker at most every 10. */
const NOTICED = { timeout: 30_000 }

async function toPlugins(page: Page, size: string): Promise<void> {
  await page.goto('/')
  if (size === 'phone') {
    await page.locator('[data-account]').click()
    await page.getByRole('menuitem', { name: 'Plugins', exact: true }).click()
    await expect(page.getByRole('menu')).toHaveCount(0)
  } else { await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Plugins' }).click() }
}
/** Docker is there and ready from the start. */
function withDocker(site: Site): void { site.docker.arrive() }
async function putTools(page: Page, maker: ToolMaker & { more?: object, skills?: Record<string, string> }, agents: string[] = []): Promise<string> {
  const { more = {}, skills = {}, ...rest } = maker
  const id = (await sendPackage(page, { ...toolPlugin(rest), more, skills })).id
  await install(page, id)
  for (const a of agents) await send(page, `/api/plugins/${id}/access`, { agentId: await agentId(page, a), allowed: true })
  return id
}
/** The Researcher gets one task and does these calls. */
async function run(page: Page, outside: Outside, project: string, title: string, calls: Reply[]): Promise<void> {
  outside.answer = plays({
    coordinator: turns([step(work('Researcher', title))], [finish()]),
    researcher: [...calls, call('write_file', { path: `docs/${title.replaceAll(' ', '-')}.md`, content: 'Done.' }), { ...call('hand_in'), text: 'It is complete.' }],
  })
  await page.goto(`/projects/${project}`)
  await say(page, `Please do this: ${title}`)
  await untilState(page, title, 'done')
}
const steps = (page: Page) => page.locator('[data-steps] [data-step]')

for (const [size, viewport] of [['laptop', LAPTOP], ['phone', PHONE]] as const) {
  test(`the example of the guide, all by clicks on a ${size}: read, get Docker ready, install, try, allow an agent, use, update, remove`, async ({ page, site, outside }) => {
    test.setTimeout(300_000)
    await page.setViewportSize(viewport)
    const project = await ready(page, site)
    const dir = copyOf(EXAMPLE)
    await toPlugins(page, size)
    await page.locator('[data-add-plugin]').click()
    await chooseZip(page, systemZip(dir))

    // Before the install: the tool by name, and that Docker is missing. The plugin can be installed all the same.
    await expect(page).toHaveURL(/\/plugins\/tools-example$/)
    await expect(page.locator('[data-nobody-checked]')).toContainText('Its tools get what an agent gives them')
    await expect(page.locator('[data-name=Access] li')).toHaveText([/Give the tool count_words to the agents that you choose: Counts the words.*locked in a container, without your files, your keys and the internet\./])
    await expect(page.locator('main')).not.toContainText('Corpo cannot do this yet')
    await expect(docker(page)).toHaveAttribute('data-docker', 'missing')
    await expect(docker(page)).toContainText('Docker is not on this computer.')
    await expect(docker(page)).toContainText('You can install it already.')
    await expect(docker(page).getByRole('link', { name: /^Get Docker Desktop ?, opens in a new tab$/ })).toHaveAttribute('href', 'https://www.docker.com/products/docker-desktop/')
    await look(page, 'tools before the install, Docker missing')

    // It is installed in the meantime, and then started. The open page notices both.
    site.docker.set({ runs: false })
    site.docker.arrive()
    await expect(docker(page)).toHaveAttribute('data-docker', 'stopped', NOTICED)
    await expect(docker(page)).toContainText('Docker does not run.')
    await look(page, 'tools, Docker does not run')
    await page.locator('[data-install]').click()
    await expect(page.locator('[data-todo-title]')).toBeFocused()
    await expect(page.locator('[data-todo-title]')).toHaveText('Two things are left to do')
    await expect(todo(page, 'docker')).toContainText('Get Docker ready')
    await expect(page.locator('[data-try]')).toBeDisabled()
    site.docker.set({ hasImage: false, pull: 'stuck' })
    await expect(docker(page)).toHaveAttribute('data-docker', 'image', NOTICED)
    const button = docker(page).getByRole('button', { name: 'Download 79 MB' })
    await expect(button).toBeVisible()
    await look(page, 'tools, the image is missing')
    expect(site.docker.count('pull'), 'nothing is downloaded before the click').toBe(0)

    // The download: parts, a failure, and the second try.
    await button.click()
    const bar = page.getByRole('progressbar', { name: 'Download of the image for tools' })
    await expect(bar).toHaveAttribute('aria-valuetext', '1 of 2 parts are here', NOTICED)
    await expect(bar).toHaveAttribute('aria-valuenow', '1')
    await expect(docker(page).getByRole('heading')).toBeFocused()
    await look(page, 'tools, the download goes on')
    site.docker.set({ hasImage: false, pull: 'bad' })
    await expect(docker(page).getByRole('alert')).toContainText('Not downloaded. The download did not finish.')
    await look(page, 'tools, the download failed')
    expect(site.docker.count('pull')).toBe(1)
    site.docker.set({ hasImage: false, pull: 'good' })
    await docker(page).getByRole('button', { name: 'Try again' }).click()
    await expect(docker(page)).toHaveCount(0, NOTICED)
    expect(site.docker.count('pull')).toBe(2)
    await expect(page.locator('[data-try]')).toBeEnabled()
    await expect(page.locator('[data-todo-title]')).toHaveText('One thing is left to do')

    // Try it.
    expect(site.docker.count('run')).toBe(0)
    await page.locator('[data-try]').click()
    await expect(tried(page)).toHaveAttribute('data-tried', 'works', NOTICED)
    await expect(tool(page, 'count_words')).toContainText('Works')
    await expect(tool(page, 'count_words').locator('[data-field=text]')).toContainText('text, text')
    await expect(tool(page, 'count_words').locator('[data-field=perMinute]')).toContainText('perMinute, whole number, may be left out')
    await expect(page.locator('[data-try]')).toBeFocused()
    await look(page, 'tools, a good try')

    // An agent gets it on its own page, and nowhere else.
    await expect(page.locator('[data-name=Agents]')).toContainText('No agent may use them yet.')
    await expect(page.locator('main').getByRole('switch')).toHaveCount(0)
    await expect(todo(page, 'tools')).toContainText('Open an agent, and switch on Tools example there')
    await todo(page, 'tools').locator('[data-go]').click()
    await expect(page).toHaveURL(/\/company$/)
    await page.getByRole('link', { name: 'Researcher' }).first().click()
    const access = page.locator('[data-access="Tools example"]')
    await expect(access.locator('[data-plugin-tools] li')).toHaveText([/count_words\s*Counts the words/])
    await access.getByRole('switch', { name: 'Let the Researcher use Tools example' }).click()
    await expect(page.locator('[data-tools]')).toContainText('count_words of the plugin Tools example')
    await access.scrollIntoViewIfNeeded()
    await look(page, 'tools on the page of the agent')
    await access.getByRole('link', { name: 'Tools example' }).click()
    await expect(page.locator('[data-todo-title]')).toHaveText('Everything is done')
    await expect(page.locator('[data-name=Agents] li')).toHaveText(['Researcher'])

    // It uses the tool, and the steps say so in words.
    await run(page, outside!, project, 'Count the words', [call('tools-example__count_words', { text: 'One two. Three!' })])
    await page.goto((await threadOf(page, 'Count the words')).path)
    const used = steps(page).filter({ has: page.locator('[data-plugin-tool]') })
    await expect(used).toHaveCount(1)
    await expect(used).toContainText('count_words of the plugin Tools example')
    await used.getByRole('button').first().click()
    await expect(used.locator('[data-outside]')).toContainText('It is a text from outside')
    await expect(used.locator('[data-part=result]')).toContainText('3 words, 2 sentences, about 1 min to read')
    await expect(used.locator('[data-part=result]')).not.toContainText('[outside text')
    await look(page, 'tools, the steps of a run')

    // A newer version brings another tool. The agent that has the plugin gets it too, and the page says so before.
    const plugin = JSON.parse(readFileSync(join(dir, 'plugin.json'), 'utf8'))
    plugin.version = '1.1.0'
    const mine = plugin.extensions['io.github.mainactordev.corpo']
    mine.tools.push({ name: 'shout', does: 'Writes a text in capitals.' })
    mine.services = [{ address: 'https://words.example', reason: 'To look up words' }]
    writeFileSync(join(dir, 'plugin.json'), JSON.stringify(plugin))
    await toPlugins(page, size)
    await page.locator('[data-plugin-row=tools-example]').getByRole('link').click()
    await page.locator('[data-more]').click()
    await page.getByRole('menuitem', { name: 'Add a newer version' }).click()
    await chooseFolder(page, dir)
    await expect(page.locator('[data-new-access] li')).toHaveText([/^Give the tool shout to the agents that you choose: Writes a text in capitals\.$/, /^Reach https:\/\/words\.example: To look up words\. This address can receive everything that the tool is given\.$/])
    await expect(page.locator('[data-new-tools-for]')).toContainText('Researcher may use this plugin already, so this agent gets the new tools with the update.')
    await look(page, 'tools, an update')
    await page.getByRole('button', { name: 'Allow this and update' }).click()
    await expect(page.locator('[data-plugin-page]')).toHaveAttribute('data-plugin-state', 'installed')
    await expect(page.locator('[data-name=Access] li').filter({ hasText: 'words.example' })).toContainText('This address can receive everything that the tool is given.')
    await expect(page.locator('[data-name=Access] [data-effect]')).toHaveCount(2)

    await page.locator('[data-more]').click()
    await page.locator('[data-remove]').click()
    await expect(page.getByRole('dialog')).toContainText('Agents lose its tools.')
    await page.getByRole('dialog').getByRole('button', { name: 'Remove', exact: true }).click()
    await expect(page).toHaveURL(/\/plugins$/)
    await expect(page.locator('[data-plugin-row=tools-example]')).toHaveCount(0)
    // What it did stays readable.
    await page.goto((await threadOf(page, 'Count the words')).path)
    await expect(page.locator('[data-plugin-tool]')).toHaveText('count_words of the plugin tools-example')
  })

  test(`"Try it" says for each kind of failure what is wrong, on a ${size}`, async ({ page, site }) => {
    test.setTimeout(150_000)
    await page.setViewportSize(viewport)
    withDocker(site)
    await signIn(page, site)
    const again = async (state: string) => {
      await page.locator('[data-try]').click()
      await expect(tried(page)).toHaveAttribute('data-tried', state, NOTICED)
    }

    // Some of it works: one tool is gone, one has a form that cannot be used, and two are offered without a word before.
    await putTools(page, { tools: ['echo', 'gone', 'odd'], plan: { offers: ['echo', { name: 'odd', inputSchema: { type: 'object', properties: { a: { $ref: '#/x' } } } }, 'secret', 'other'], stderr: 'Ready.\n' } })
    await page.goto('/plugins/tools')
    await again('works')
    await expect(tool(page, 'echo').locator('[data-status]')).toHaveText('Works')
    for (const [name, why] of [['gone', 'The program of this tool does not offer it.'], ['odd', 'What it takes cannot be used']] as const) {
      await expect(tool(page, name).locator('[data-status]')).toHaveText('Does not work')
      await expect(tool(page, name).locator('[data-tool-why]')).toContainText(why)
    }
    await expect(page.locator('[data-not-named]')).toContainText('It offers 2 tools that it did not name before the install. No agent gets them:')
    await expect(page.locator('[data-not-named] li')).toHaveText(['secret', 'other'])
    await expect(page.locator('[data-log]')).toBeHidden()
    await page.locator('[data-show-log]').click()
    await expect(page.locator('[data-log]')).toContainText('This text is from the plugin.')
    await expect(page.locator('[data-log]')).toContainText('Ready.')
    await look(page, 'tools, a mixed try')

    // Another version: the old result is gone. Its program ends at once.
    await putTools(page, { version: '2.0.0', tools: ['echo'], plan: { end: 3, stderr: 'Cannot find the file words.json\n' } })
    await expect(page.locator('[data-name=About]')).toContainText('2.0.0')
    await expect(tried(page)).toHaveCount(0)
    await again('fails')
    await expect(tried(page)).toContainText('The program does not work')
    await expect(tried(page).locator('[data-why]')).toHaveText('The program of this tool ended by itself, before it answered.')
    await expect(tried(page).getByRole('alert'), 'it is a result and no error of Corpo').toHaveCount(0)
    await expect(tool(page, 'echo').locator('[data-status]')).toHaveCount(0)
    await page.locator('[data-show-log]').click()
    await expect(page.locator('[data-log]')).toContainText('Cannot find the file words.json')
    await look(page, 'tools, a bad try')

    // Docker itself fails.
    site.docker.set({ refuses: 125 })
    await again('fails')
    await expect(tried(page).locator('[data-why]')).toHaveText('Docker could not start the container of this tool.')
    await expect(page.locator('[data-no-log]')).toBeVisible()

    // The connection is lost: that is an error of Corpo, with a way to do it again. Meanwhile the page stays calm.
    site.docker.set({ slowMs: 1500 })
    await onNextPost(page, '**/try', r => r.abort())
    await page.locator('[data-try]').click()
    await expect(page.locator('[data-name=Tools]').getByRole('alert')).toContainText('Not tried. The server cannot be reached.')
    await page.locator('[data-name=Tools]').getByRole('button', { name: 'Try again' }).click()
    await expect(tried(page)).toHaveAttribute('data-tried', 'busy')
    await expect(tried(page)).toContainText('This can take a minute.')
    await look(page, 'tools, a try goes on')
    await expect(tried(page)).toHaveAttribute('data-tried', 'fails', NOTICED)
  })

  test(`the last problem of a tool, a second window, and a plugin with a skill, on a ${size}`, async ({ page, site, outside, context }) => {
    test.setTimeout(150_000)
    await page.setViewportSize(viewport)
    withDocker(site)
    const project = await ready(page, site)
    await putTools(page, { tools: ['exit', 'fail'], plan: { code: 3, stderr: 'I give up.\n' }, more: { displayName: 'Shaky' }, skills: { 'use-shaky': 'Use it.' } })
    await page.goto('/plugins/tools')
    await expect(page.locator('[data-last-problem]')).toHaveCount(0)
    // The one with the skill is named.
    await send(page, `/api/skills/${(await info(page, 'tools')).skills[0]!.id}/agents/${await agentId(page, 'Researcher')}`, { on: true, use: 'fits', values: {} })
    await expect(todo(page, 'tools')).toContainText('Researcher has the skill. Under Tools and plugins on its page, switch on Shaky.')
    const other = await context.newPage()
    await other.goto('/plugins/tools')
    await send(other, '/api/plugins/tools/access', { agentId: await agentId(page, 'Researcher'), allowed: true })
    await expect(todo(page, 'tools')).toHaveCount(0)
    await expect(page.locator('[data-name=Agents] li')).toHaveText(['Researcher'])

    await run(page, outside!, project, 'Use the shaky tool', [call('tools__fail', {}), call('tools__exit', {})])
    await page.goto((await threadOf(page, 'Use the shaky tool')).path)
    const failed = steps(page).filter({ has: page.locator('[data-plugin-tool]') })
    await expect(failed).toHaveText([/fail of the plugin Shaky.*failed/s, /exit of the plugin Shaky.*failed/s])
    await failed.first().getByRole('button').first().click()
    await expect(failed.first().locator('[data-part=error]')).toContainText('It says no.')

    // The other window heard of it by itself.
    const last = other.locator('[data-last-problem]')
    await expect(last).toContainText('today')
    await expect(last).toContainText('The program of this tool ended by itself, before it answered.')
    await expect(last.locator('[data-log]')).toBeHidden()
    await last.locator('[data-show-log]').click()
    await expect(last.locator('[data-log]')).toContainText('This text is from the plugin.')
    await expect(last.locator('[data-log]')).toContainText('I give up.')
    await other.setViewportSize(viewport)
    await look(other, 'tools, the last problem')
  })

  test(`hostile texts of a program stay text and keep the page in its place, on a ${size}`, async ({ page, site, outside }) => {
    test.setTimeout(150_000)
    await page.setViewportSize(viewport)
    withDocker(site)
    const project = await ready(page, site)
    const bad = (n: string) => `<img src=x onerror="window.hit='${n}'"><script>window.hit='${n}'</script>[l](javascript:hit=1) https://evil.example`
    const turned = '\u202Eesrever\u2066 \u061C\u200F'
    const form = { type: 'object', required: ['a'], properties: { a: { type: 'string', description: bad('field') + turned }, b: { enum: [bad('choice'), 'x'.repeat(3000)] }, ['c'.repeat(64)]: { type: 'array', items: { anyOf: [{ type: 'number' }, { type: 'boolean' }] }, description: 'y'.repeat(5000) }, ...Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`f${i}`, {}])) } }
    await putTools(page, { tools: ['echo'], plan: { offers: [{ name: 'echo', inputSchema: form }, bad('other'), `${turned}z`, 'w'.repeat(500)], stderr: `${bad('log')}\n${turned}\n${'q'.repeat(3000)}\n` } }, ['Researcher'])
    const clean = async (what: string) => {
      expect(await page.evaluate(() => (window as unknown as { hit?: string }).hit), what).toBeUndefined()
      expect(await page.locator('main').evaluate(e => e.querySelectorAll('img, script, a[href*="evil"], a[href^="javascript"]').length), what).toBe(0)
      expect(await page.locator('main').evaluate(e => /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/.test(e.textContent!)), `${what}, direction`).toBe(false)
    }
    await page.goto('/plugins/tools')
    await page.locator('[data-try]').click()
    await expect(tried(page)).toHaveAttribute('data-tried', 'works', NOTICED)
    await page.locator('[data-show-log]').click()
    await page.getByRole('button', { name: 'The whole form of echo' }).click()
    await expect(page.locator('[data-log]')).toContainText('<script>window.hit=\'log\'</script>')
    await expect(page.locator('[data-field=a]')).toContainText('<script>window.hit=\'field\'</script>')
    await expect(page.locator('[data-not-named]')).toContainText('<img src=x')
    await expect(tool(page, 'echo').locator('dl > div')).toHaveCount(30)
    await expect(tool(page, 'echo')).toContainText('13 more')
    expect((await page.locator(`[data-field="${'c'.repeat(64)}"] dd`).textContent())!.length).toBeLessThan(310)
    await clean('the page of the plugin')
    await look(page, 'tools, hostile texts')

    await run(page, outside!, project, 'Read hostile text', [call('tools__echo', { text: `${bad('answer')}\n${turned}\n${'m'.repeat(3000)}` })])
    await page.goto((await threadOf(page, 'Read hostile text')).path)
    const used = steps(page).filter({ has: page.locator('[data-plugin-tool]') })
    await used.getByRole('button').first().click()
    await expect(used.locator('[data-part=result]')).toContainText('<script>window.hit=\'answer\'</script>')
    expect(await page.evaluate(() => (window as unknown as { hit?: string }).hit)).toBeUndefined()
    expect(await used.locator('[data-part=result]').evaluate(e => [e.querySelectorAll('img, script, a').length, /[\u202E\u2066]/.test(e.textContent!)])).toEqual([0, false])
    await look(page, 'tools, a hostile answer')
  })
}

test('what works today says so, and what does not work yet says that too', async ({ page, site }) => {
  test.setTimeout(150_000)
  withDocker(site)
  await signIn(page, site)
  const services = [{ address: 'https://a.example', reason: 'Weather.' }, { address: 'https://b.example', reason: 'Maps', key: 'Map key' }, { address: 'https://c.example:8443', reason: 'Odd' }]
  await sendPackage(page, { ...toolPlugin({ tools: ['echo'], services, part: { programs: [{ name: 'ffmpeg', version: '7', reason: 'Films' }] } }), skills: { one: 'x', two: 'y' } })
  await page.goto('/plugins/tools')
  const not = 'Corpo cannot do this yet, so it has no effect today.'
  const line = (text: string) => page.locator('[data-name=Access] li').filter({ hasText: text })
  await expect(line('Give the tool echo')).toContainText('Of the internet it reaches only the addresses in this list.')
  await expect(line('Reach https://a.example')).toHaveText('Reach https://a.example: Weather. This address can receive everything that the tool is given.')
  for (const text of ['Reach https://b.example', 'Use your key "Map key"', 'Reach https://c.example:8443', 'Run the program ffmpeg']) await expect(line(text)).toContainText(not)
  await expect(page.locator('[data-name="Not run"] li')).toHaveCount(3)
  // Docker is ready, so nothing is said about it.
  await expect(docker(page)).toHaveCount(0)

  // Without a program that can run there is no tool, so Docker is not needed.
  await sendPackage(page, { ...toolPlugin({ id: 'python', files: { 'mcp.json': '{}' }, services: services.slice(0, 1) }), skills: {} })
  const asked: string[] = []
  page.on('request', r => { if (r.url().endsWith('/api/containers')) asked.push(r.url()) })
  await page.goto('/plugins/python')
  await expect(page.locator('[data-name="Not run"]')).toContainText('It brings tools of its own (mcp.json). Corpo does not start them')
  await expect(line('Reach https://a.example')).toContainText(not)
  await install(page, 'python')
  await expect(page.locator('[data-todo-title]')).toHaveText('Everything is done')
  await expect(page.locator('[data-docker], [data-try], [data-name=Agents], [data-brings-tools]')).toHaveCount(0)
  expect(asked).toEqual([])

  // An update brings its first tools, so now Docker matters. It was there a moment ago, and the page notices that it has gone.
  site.docker.leave()
  await sendPackage(page, { ...toolPlugin({ id: 'python', version: '2.0.0' }), skills: {} })
  await expect(page.locator('[data-new-access] li')).toHaveText(['Give the tool echo to the agents that you choose: Does echo.'])
  await expect(docker(page)).toHaveAttribute('data-docker', 'missing', { timeout: 60_000 })
  await expect(docker(page)).toContainText('You can update it already.')
  await expect(page.locator('[data-update]')).toBeEnabled()
})

test('while nobody knows whether Docker is ready, the page does not say that it is not', async ({ page, site }) => {
  await signIn(page, site)
  await putTools(page, { tools: ['echo'] })
  let canRun: boolean | null = null
  await page.route('**/api/plugins', async (r) => {
    const res = await r.fetch()
    const body = await res.json() as PluginsAnswer
    for (const p of body.plugins) if (p.run) p.run = { ...p.run, canRun, why: canRun === false ? 'Docker does not run.' : null }
    await r.fulfill({ response: res, json: body })
  })
  let open = (): void => {}
  const waits = new Promise<void>((done) => { open = done })
  await page.route('**/api/containers', async (r) => { await waits; await r.continue() })
  await page.goto('/plugins/tools')
  await expect(docker(page)).toHaveAttribute('data-docker', 'asking')
  await expect(docker(page)).toHaveText('Corpo looks whether Docker is ready for its tools.')
  await expect(page.locator('[data-try]')).toBeEnabled()
  await expect(todo(page, 'docker')).toHaveCount(0)
  await look(page, 'tools, asking Docker')
  // Known to be false, and what exactly is missing is still on its way.
  canRun = false
  await page.reload()
  await expect(docker(page)).toHaveAttribute('data-docker', 'unclear')
  await expect(docker(page)).toContainText('Docker does not run.')
  open()
  await expect(docker(page)).toHaveAttribute('data-docker', 'missing')
})

test('the download in two windows: both show it, one click is enough, and only a click starts it', async ({ page, site, context }) => {
  site.docker.set({ hasImage: false, pull: 'stuck' })
  site.docker.arrive()
  await signIn(page, site)
  await putTools(page, { tools: ['echo'] })
  await page.goto('/plugins/tools')
  const other = await context.newPage()
  await other.goto('/plugins/tools')
  for (const p of [page, other]) await expect(docker(p)).toHaveAttribute('data-docker', 'image')
  // Longer than the page waits between two looks.
  await page.waitForTimeout(6000)
  expect(site.docker.count('pull')).toBe(0)
  await page.locator('[data-download-image]').focus()
  await page.keyboard.press('Enter')
  for (const p of [page, other]) await expect(p.getByRole('progressbar')).toHaveAttribute('aria-valuemax', '2', NOTICED)
  await expect(other.locator('[data-download-image]')).toHaveCount(0)
  site.docker.set({ hasImage: false, pull: 'good' })
  for (const p of [page, other]) await expect(docker(p)).toHaveCount(0, NOTICED)
  expect(site.docker.count('pull')).toBe(1)
  // The focus was in the part that is gone, so it goes on at the next button.
  await expect(page.locator('[data-try]')).toBeFocused()
  await expect(page.locator('[data-said]')).toHaveText('The tools of tools can run now.')
  const { tabTo, hidden } = keyboard(page)
  await page.locator('[data-more]').focus()
  await tabTo('Try it')
  await page.keyboard.press('Enter')
  await expect(tried(page)).toHaveAttribute('data-tried', 'works', NOTICED)
  await tabTo('The whole form of echo')
  expect(hidden).toEqual([])
  await removePlugin(other, 'tools')
})

test('a new agent can get the tools when it is hired, and the list names them', async ({ page, site }) => {
  await ready(page, site)
  await putTools(page, { tools: ['echo', 'count'], more: { displayName: 'Counting' } }, ['Researcher'])
  await sendPackage(page, { id: 'plain' })
  await install(page, 'plain')
  await page.goto('/plugins')
  await expect(page.locator('[data-plugin-row=tools]')).toContainText('2 tools')
  await expect(page.locator('[data-plugin-row=tools] [data-used-by]')).toContainText('Researcher')
  await page.goto('/company/hire')
  const box = page.locator('[data-name=Plugins]').getByRole('checkbox', { name: 'Counting' })
  await box.click()
  await expect(page.locator('[data-tools-of=Counting] li')).toHaveText(['echo', 'count'])
  await expect(page.locator('[data-name=Plugins]').getByRole('checkbox', { name: 'plain' }), 'it has nothing for an agent').toHaveCount(0)
})

test('the guide has the limits of the container, and its example is the one in the folder', () => {
  const read = (path: string) => readFileSync(fileURLToPath(new URL(`../../docs/plugins/${path}`, import.meta.url)), 'utf8')
  const guide = read('README.md')
  const row = (what: string) => guide.split('\n').find(l => l.startsWith(`| ${what}`)) ?? ''
  const MB = 1024 * 1024
  for (const [what, limit] of [
    ['Start, until', `${LIMITS.startMs / 1000} seconds`], ['One call', `${LIMITS.callMs / 1000} seconds`], ['One answer', `${LIMITS.result / 1024} KB`], ['One line', `${LIMITS.line / MB} MB`], ['Everything that is written', `${LIMITS.output / MB} MB`],
    ['Internet for one call', `${LIMITS.traffic / MB} MB in both directions, and ${LIMITS.connections} connections`], ['Calls in one run', `${LIMITS.calls},`], ['Starts in one run', `${LIMITS.starts} for each`], ['Programs at once', `${LIMITS.containers} in`],
    ['Starts in a minute', `${LIMITS.pace.starts} in`], ['What the owner can read', `${LIMITS.log / 1024} KB`],
  ] as const) expect(row(what), what).toContain(limit)
  const args = runArgs({ name: 'n', owner: 'o', folder: '/f', script: 's', hasProxy: false }).join(' ')
  for (const [what, option, limit] of [['Memory', '--memory 256m', '256 MB'], ['Processor', '--cpus 1 ', '| 1 |'], ['Processes', '--pids-limit 64 ', '64'], ['Open files', 'nofile=256:256', '256'], ['A place to write', 'size=16m', '16 MB']] as const) {
    expect(args).toContain(option)
    expect(row(what), what).toContain(limit)
  }
  const mcp = read('tools-example/mcp.json').trim()
  expect(guide).toContain(mcp)
  expect(guide).toContain(JSON.parse(read('tools-example/plugin.json')).extensions['io.github.mainactordev.corpo'].tools[0].does)
  // The command of the guide for trying it alone.
  const out = execFileSync(process.execPath, ['server/main.mjs'], { cwd: fileURLToPath(new URL(`../../${EXAMPLE}`, import.meta.url)), input: '{"jsonrpc":"2.0","id":1,"method":"tools/list"}\n', encoding: 'utf8' })
  expect(JSON.parse(out).result.tools[0].name).toBe('count_words')
})

test('a test server finds no Docker but its stand-in, and can start no other one', async ({ page, site }) => {
  const dir = mkdtempSync(join(tmpdir(), 'corpo-decoy-'))
  const called = join(dir, 'called')
  writeFileSync(join(dir, 'docker'), `#!/bin/sh\ntouch '${called}'\n`, { mode: 0o755 })
  await site.stop()
  const before = process.env.PATH
  process.env.PATH = `${dir}:${before}`
  try { await site.start() } finally { process.env.PATH = before }
  await signIn(page, site)
  expect(await api<ContainersAnswer>(page, '/api/containers')).toMatchObject({ isThere: false, runs: false, canRun: false })
  const res = await page.request.post('/api/containers/image', { headers: { origin: site.origin }, data: { requestId: crypto.randomUUID() } })
  expect(res.status()).toBe(409)
  site.docker.arrive()
  await expect.poll(async () => (await api<ContainersAnswer>(page, '/api/containers')).canRun, NOTICED).toBe(true)
  expect(site.docker.count('image')).toBeGreaterThan(0)
  const leash = fileURLToPath(new URL('./support/leash.ts', import.meta.url))
  for (const name of [join(dir, 'docker'), 'docker']) {
    const { stderr } = spawnSync(process.execPath, ['--import', leash, '--input-type=module', '-e', `import { execFile } from 'node:child_process'; execFile(${JSON.stringify(name)}, ['ps'])`], { env: { PATH: `${dir}:${before}` }, encoding: 'utf8', input: '' })
    expect(stderr).toContain('A test tried to start the real Docker.')
  }
  expect(existsSync(called)).toBe(false)
})
