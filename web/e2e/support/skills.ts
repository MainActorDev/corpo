// Skills for a test: over the API, and as real folders on the disk.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import type { Page } from '@playwright/test'
import type { AgentUse, AgentsAnswer, SkillAnswer, SkillDraft, SkillSavedAnswer, SkillsAnswer } from '../../../server/src/api-types.ts'
import { send } from './company.ts'
import { api } from './test.ts'

export const draft = (more: Partial<SkillDraft> = {}): SkillDraft => ({ name: 'tone', description: 'How we sound. Use it for every text.', body: '# Tone\n\nShort sentences.\n', files: [], settings: [], broken: null, ...more })
export const writeSkill = async (page: Page, more: Partial<SkillDraft> = {}): Promise<string> => (await send<SkillSavedAnswer>(page, '/api/skills', { draft: draft(more) })).skillId
export const skillOf = async (page: Page, id: string) => (await api<SkillAnswer>(page, `/api/skills/${id}`)).skill
export const allSkills = async (page: Page) => (await api<SkillsAnswer>(page, '/api/skills')).skills
export const skillNamed = async (page: Page, name: string) => (await allSkills(page)).find(s => s.name === name)!
export const agentId = async (page: Page, name: string): Promise<string> => (await api<AgentsAnswer>(page, '/api/agents')).agents.find(a => a.name === name)!.id
export const give = async (page: Page, skill: string, agent: string, use: Partial<AgentUse> = {}): Promise<void> => { await send(page, `/api/skills/${skill}/agents/${await agentId(page, agent)}`, { on: true, use: 'fits', values: {}, ...use }) }
/** Changes only these parts, as another page would. */
export async function changeSkill(page: Page, id: string, more: Partial<SkillDraft>): Promise<void> {
  const { version, name, description, body, settings, broken, allFiles } = await skillOf(page, id)
  const files = allFiles.filter(f => !['SKILL.md', 'corpo.json'].includes(f.path)).map(({ path, text }) => ({ path, text }))
  await send(page, `/api/skills/${id}`, { basedOn: version, draft: { name, description, body, settings, broken, files, ...more } })
}

/** A real folder with these files. Returns its path. */
export function folder(files: Record<string, string | Buffer>, name = 'my-skill'): string {
  const dir = join(mkdtempSync(join(tmpdir(), 'corpo-skill-')), name)
  put(dir, files)
  return dir
}
export function put(dir: string, files: Record<string, string | Buffer>): void {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true })
    writeFileSync(join(dir, path), content)
  }
}
export const main = (name: string, body = 'Do it.\n', description = 'Use it.'): string => `---\nname: ${name}\ndescription: ${description}\n---\n\n${body}`
/** Chooses a folder as the dialog of the browser would. */
export const choose = (page: Page, dir: string) => page.locator('[data-folder]').setInputFiles(dir)
/** The smallest PNG, one red point. */
export const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
