import { reactive } from 'vue'
import type { AgentId, ThreadId } from './types'
import { agents } from './data'
import { log, plugin, pluginsOf } from './log'
import { factsOf } from './run'
import { threads } from './store'

/** What an agent is set to, what it may do, and what it did. */
export type Permission = 'allow' | 'ask' | 'deny'
export interface ToolRule { tool: string, scope: string, permission: Permission }
export interface ToolGroup { plugin?: string, name: string, tools: ToolRule[] }

const rule = (tool: string, scope: string, permission: Permission): ToolRule => ({ tool, scope, permission })
const files = (paths: string): ToolGroup => ({ plugin: 'file-store', name: 'File store', tools: [rule('read', '**', 'allow'), rule('write', paths, 'allow'), rule('delete', '**', 'ask')] })
const builtIn: ToolGroup = { name: 'Built in', tools: [rule('send_message', 'outside the company', 'ask'), rule('read_secret', '*', 'deny')] }
const web: ToolGroup = { plugin: 'web-search', name: 'Web search', tools: [rule('search', 'public web', 'allow')] }

export const toolsOf = reactive<Record<AgentId, ToolGroup[]>>({
  engineer: [
    { plugin: 'code-space', name: 'Code space', tools: [rule('read', '**', 'allow'), rule('list', '**', 'allow'), rule('write', 'src/** test/** e2e/**', 'allow'), rule('edit', 'src/** test/** e2e/**', 'allow'), rule('bash', 'pnpm *, git commit *', 'allow'), rule('delete', '**', 'ask'), rule('add_package', 'registry.npmjs.org', 'ask')] },
    { plugin: 'page-tester', name: 'Page tester', tools: [rule('browser', 'localhost:5173', 'allow')] },
    { plugin: 'page-camera', name: 'Page camera', tools: [rule('screenshot', 'localhost:5173', 'allow')] },
    { name: 'Built in', tools: [rule('git_push', 'origin, all but main', 'ask'), rule('deploy', 'preview, live', 'ask'), rule('fetch', 'public web', 'deny'), rule('read_secret', '*', 'deny')] },
  ],
  researcher: [web, { plugin: 'page-reader', name: 'Page reader', tools: [rule('open_page', 'public web', 'allow')] }, files('docs/** research/**'), builtIn],
  pm: [web, { plugin: 'task-list', name: 'Task list', tools: [rule('read_tasks', 'this project', 'allow'), rule('write_tasks', 'this project', 'allow')] }, files('docs/**'), builtIn],
  designer: [{ plugin: 'image-maker', name: 'Image maker', tools: [rule('draw', 'assets/**', 'allow')] }, { plugin: 'page-camera', name: 'Page camera', tools: [rule('screenshot', 'design/**', 'allow')] }, files('design/** assets/**'), builtIn],
  writer: [web, files('copy/**'), builtIn],
})
/** The tools each plugin adds, and what a new agent may do with them until the owner says otherwise. */
export const pluginTools: Record<string, ToolRule[]> = {
  'web-search': [rule('search', 'public web', 'allow')],
  'page-reader': [rule('open_page', 'public web', 'allow')],
  'paper-finder': [rule('find_papers', 'open libraries', 'allow'), rule('save_paper', 'research/**', 'ask')],
  'survey-reader': [rule('read_survey', 'files you add', 'allow')],
  'task-list': [rule('read_tasks', 'this project', 'allow'), rule('write_tasks', 'this project', 'ask')],
  'roadmap': [rule('read_projects', 'all projects', 'allow'), rule('write_plan', 'docs/roadmap.md', 'ask')],
  'customer-notes': [rule('read_notes', 'all topics', 'allow'), rule('add_note', 'all topics', 'ask')],
  'image-maker': [rule('draw', 'assets/**', 'ask')],
  'page-camera': [rule('screenshot', 'localhost, design/**', 'allow')],
  'contrast-check': [rule('measure_text', 'finished pages', 'allow')],
  'code-space': [rule('read', '**', 'allow'), rule('list', '**', 'allow'), rule('write', 'src/** test/**', 'ask'), rule('edit', 'src/** test/**', 'ask'), rule('bash', 'inside the code space', 'ask'), rule('delete', '**', 'ask'), rule('add_package', 'registry.npmjs.org', 'ask')],
  'page-tester': [rule('browser', 'localhost:5173', 'allow')],
  'error-reports': [rule('read_errors', 'live pages', 'allow')],
  'server-watch': [rule('check_page', 'your own pages', 'allow'), rule('send_message', 'to you', 'allow')],
  'page-analytics': [rule('read_visits', 'counts, no names', 'allow')],
  'video-cutter': [rule('cut', 'media/**', 'ask'), rule('join', 'media/**', 'ask'), rule('resize', 'media/**', 'ask')],
  'captions': [rule('transcribe', 'media/**', 'allow'), rule('write_captions', 'media/**', 'ask')],
  'newsletter': [rule('draft_issue', 'mail/**', 'allow'), rule('read_readers', 'counts, no addresses', 'allow'), rule('send_issue', 'all readers', 'ask')],
  'file-store': [rule('read', '**', 'allow'), rule('write', 'new versions', 'ask'), rule('delete', '**', 'ask')],
  'translator': [rule('translate', 'finished text', 'allow')],
}
const groupOf = (id: string): ToolGroup => ({ plugin: id, name: plugin(id)!.name, tools: JSON.parse(JSON.stringify(pluginTools[id])) })
/** What an agent that is not hired yet would get with these plugins. */
export const toolsWith = (ids: string[]): ToolGroup[] => [...ids.map(groupOf), builtIn]
/** The groups of an agent. A plugin it was given later brings its own rules. */
export function toolGroups(id: AgentId): ToolGroup[] {
  const mine = toolsOf[id] ??= JSON.parse(JSON.stringify([builtIn]))
  for (const p of pluginsOf(id)) {
    if (!mine.some(g => g.plugin === p.id))
      mine.unshift(groupOf(p.id))
  }
  return mine.filter(g => !g.plugin || pluginsOf(id).some(p => p.id === g.plugin))
}
export function setPermission(id: AgentId, r: ToolRule, to: Permission) {
  r.permission = to
  log('you', 'you', `Set ${r.tool} to ${to}: ${agents[id]!.name}`, { to: `/company/${id}` })
}

export const settingsOf = (id: AgentId): [string, string][] => [
  ['reasoning', id === 'designer' || id === 'writer' ? 'high' : 'medium'],
  ['temperature', id === 'writer' ? '0.8' : '0.2'],
  ['max output', '16,384 tokens'],
]
/** Names only. Values stay on the server. */
export const environment: Record<AgentId, { name: string, secret?: boolean, note?: string }[]> = {
  engineer: [{ name: 'NODE_ENV' }, { name: 'VITE_API_URL' }, { name: 'GIT_AUTHOR_NAME' }, { name: 'ZAI_API_KEY', secret: true }, { name: 'SITE_DEPLOY_KEY', secret: true }],
  writer: [{ name: 'ZAI_API_KEY', secret: true }, { name: 'ANALYTICS_TOKEN', secret: true }],
  pm: [{ name: 'ZAI_API_KEY', secret: true }, { name: 'ANALYTICS_TOKEN', secret: true }],
}

export interface PastRun { id: string, task: string, state: 'done' | 'failed' | 'stopped', when: string, seconds: number, input: number, output: number, calls: number }
/** Runs before this week. The minutes add up to the weeks on the Activity page. */
const before: Record<AgentId, PastRun[]> = {
  engineer: [
    { id: 'run_b1e94a', task: 'Write the setup guide page', state: 'done', when: '24 Dec', seconds: 662, input: 241_800, output: 12_940, calls: 21 },
    { id: 'run_47dc03', task: 'Check the links in the setup guide', state: 'failed', when: '23 Dec', seconds: 466, input: 133_500, output: 4_120, calls: 26 },
    { id: 'run_e90a5c', task: 'Add copy buttons to the commands', state: 'done', when: '22 Dec', seconds: 312, input: 88_700, output: 5_360, calls: 12 },
    { id: 'run_3f6b28', task: 'Build the docs sidebar', state: 'stopped', when: '17 Dec', seconds: 900, input: 355_200, output: 17_800, calls: 29 },
    { id: 'run_c2a871', task: 'Fix the menu on phones', state: 'done', when: '15 Dec', seconds: 368, input: 97_400, output: 6_050, calls: 14 },
    { id: 'run_58d1f0', task: 'Set up the guide project', state: 'done', when: '9 Dec', seconds: 487, input: 112_300, output: 7_480, calls: 15 },
  ],
  researcher: [
    { id: 'run_7be420', task: 'Check the commands against the docs', state: 'done', when: '22 Dec', seconds: 371, input: 129_600, output: 3_940, calls: 13 },
    { id: 'run_d105c8', task: 'Find where people get stuck in setup', state: 'done', when: '16 Dec', seconds: 852, input: 318_400, output: 8_120, calls: 25 },
    { id: 'run_2ac96e', task: 'Read three setup guides', state: 'done', when: '8 Dec', seconds: 548, input: 194_700, output: 5_360, calls: 17 },
  ],
  pm: [
    { id: 'run_84fe13', task: 'Decide what the guide leaves out', state: 'done', when: '23 Dec', seconds: 322, input: 58_900, output: 3_710, calls: 7 },
    { id: 'run_b6037d', task: 'Order the steps of the guide', state: 'done', when: '15 Dec', seconds: 496, input: 91_200, output: 5_080, calls: 11 },
    { id: 'run_e8c25a', task: 'Write the brief for the setup guide', state: 'done', when: '8 Dec', seconds: 735, input: 142_800, output: 8_830, calls: 14 },
  ],
  designer: [
    { id: 'run_19d7b2', task: 'Draw the picture for step 3', state: 'done', when: '24 Dec', seconds: 563, input: 187_500, output: 11_240, calls: 16 },
    { id: 'run_a4f860', task: 'Lay out the guide pages', state: 'done', when: '17 Dec', seconds: 974, input: 341_900, output: 19_600, calls: 28 },
    { id: 'run_60b3ce', task: 'Pick a type size for commands', state: 'done', when: '10 Dec', seconds: 251, input: 48_300, output: 2_870, calls: 6 },
  ],
  writer: [
    { id: 'run_f39a07', task: 'Rewrite the guide in short sentences', state: 'done', when: '24 Dec', seconds: 684, input: 121_600, output: 9_450, calls: 12 },
    { id: 'run_0ce51b', task: 'Write the first page of the guide', state: 'done', when: '18 Dec', seconds: 438, input: 77_800, output: 6_020, calls: 9 },
    { id: 'run_935e8d', task: 'Name the guide', state: 'done', when: '10 Dec', seconds: 194, input: 21_400, output: 1_380, calls: 4 },
  ],
}
export const pastRuns = (id: AgentId) => before[id] ?? []
export const threadRuns = (id: AgentId) => Object.values(threads).filter(t => t.agent === id && t.status !== 'waiting').map(t => ({ thread: t.id as ThreadId, title: t.title, status: t.status, ...factsOf(t.id) }))
