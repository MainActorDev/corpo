// A plugin with tools, a stand-in for Docker, and the whole server around both.
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { CatalogueAnswer, PluginInfo, PluginsAnswer } from '../../src/api-types.ts'
import { setAccess } from '../../src/plugins/access.ts'
import { openDocker } from '../../src/plugins/tools/docker.ts'
import type { ProgramsOptions } from '../../src/plugins/tools/sessions.ts'
import { openCompany, type CompanyOptions } from './company.ts'
import type { FakeState } from './fake-docker.ts'
import { shelf, yesTo, type Files, type Maker } from './plugins.ts'
import { tempDir } from './setup.ts'

export const MCP = 'https://agent-plugins.org/schemas/1.1.0/mcp.schema.json'
export const mcpJson = (server: object = {}, more: object = {}) => JSON.stringify({ $schema: MCP, mcpServers: { main: { type: 'stdio', command: 'node', args: ['${PLUGIN_ROOT}/server/main.mjs'], ...server } }, ...more })
const SERVER = readFileSync(new URL('./tool-server.mjs', import.meta.url), 'utf8')

export interface ToolMaker { id?: string; version?: string; tools?: string[]; /** What the program does, see tool-server.mjs. `offers` is `tools` when it is left out. */ plan?: object; services?: object[]; files?: Files; part?: object }
/** A plugin that is nothing but its tools. */
export const toolPlugin = ({ id = 'tools', version = '1.0.0', tools = ['echo'], plan = {}, services = [], files = {}, part = {} }: ToolMaker = {}): Maker => ({
  id, version, skills: {}, part: { page: undefined, data: [], tools: tools.map(name => ({ name, does: `Does ${name}.` })), services, ...part },
  files: { 'mcp.json': mcpJson(), 'server/main.mjs': SERVER, 'server/plan.json': JSON.stringify({ offers: tools, ...plan }), ...files },
})

/** A program "docker" in a folder of its own. */
export function fakeDocker(start: Partial<FakeState> = {}) {
  const dir = tempDir()
  const script = fileURLToPath(new URL('./fake-docker.ts', import.meta.url))
  const command = join(dir, 'docker')
  const set = (state: Partial<FakeState>) => writeFileSync(join(dir, 'state.json'), JSON.stringify({ runs: true, hasImage: true, pull: 'good', ...state }))
  set(start)
  writeFileSync(command, `#!/bin/sh\nexec '${process.execPath}' '${script}' '${dir}' "$@"\n`, { mode: 0o755 })
  const place = { command: command as string | undefined }
  return {
    dir, place, set, docker: openDocker(() => place.command),
    command: (...args: string[]) => execFileSync(command, args, { encoding: 'utf8' }),
    /** Every call so far, without the questions of the first word in `not`. */
    calls: () => existsSync(join(dir, 'calls.jsonl')) ? readFileSync(join(dir, 'calls.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l) as string[]) : [],
    count(word: string) { return this.calls().filter(c => c[0] === word).length },
    running: () => readdirSync(dir).filter(f => f.endsWith('.box')).length,
  }
}
export type FakeDocker = ReturnType<typeof fakeDocker>

export interface ToolSiteOptions extends CompanyOptions { fake?: FakeDocker; real?: boolean; programs?: Pick<ProgramsOptions, 'guard' | 'times'> }
/** The whole server with a shelf of plugins, and Docker or its stand-in. */
export async function toolSite({ fake = fakeDocker(), real = false, programs, engine, ...rest }: ToolSiteOptions = {}) {
  const s = shelf()
  const c = await openCompany({ catalogue: s.dir, ...rest, engine: { docker: real ? openDocker() : fake.docker, programs: { ...programs, times: { pace: { starts: Infinity, ms: 0 }, ...programs?.times } }, ...engine } })
  // Without an account nobody can sign in, and then only the engine is used.
  const b = rest.account === false ? undefined as never : await c.owner()
  const entry = async (id = 'tools') => ((await b.get('/api/catalogue')).json() as CatalogueAnswer).plugins.find(p => p.id === id)!
  return {
    ...c, fake, b, shelf: s, entry,
    post: (url: string, body: object = {}) => b.post(url, { requestId: randomUUID(), ...body }),
    info: async (id = 'tools') => ((await b.get('/api/plugins')).json() as PluginsAnswer).plugins.find(p => p.id === id) as PluginInfo,
    async install(maker: ToolMaker = {}, agents: string[] = [c.manager]) {
      const id = s.put(toolPlugin(maker))
      const res = await b.post(`/api/plugins/${id}/install`, { requestId: randomUUID(), ...yesTo(await entry(id)) })
      if (res.statusCode !== 200) throw new Error(res.body)
      c.store.write(() => { for (const a of agents) setAccess(c.store, id, a, true) })
      return id
    },
    leftFolders: () => existsSync(join(c.dir, 'tools')) ? readdirSync(join(c.dir, 'tools')) : [],
  }
}
export type ToolSite = Awaited<ReturnType<typeof toolSite>>
