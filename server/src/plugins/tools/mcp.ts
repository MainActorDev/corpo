// mcp.json of the open format. Corpo starts exactly one kind of server: node with one script of the plugin, over stdio. Everything
// else is not run, and the owner reads why. The plugin itself goes on.
import * as z from 'zod'
import { PROGRAM, type PluginFile } from '../folder.ts'

const MCP = 'mcp.json'
const SCHEMA = 'https://agent-plugins.org/schemas/1.1.0/mcp.schema.json'

const text = z.string()
const Config = z.strictObject({ $schema: text, mcpServers: z.record(text, z.unknown()) })
const extensions = z.record(text, z.record(text, z.unknown())).optional()
const Stdio = z.strictObject({ type: z.literal('stdio'), command: text.min(1), args: z.array(text).default([]), env: z.record(text, text).default({}), cwd: text.optional(), extensions })

const ROOT = '${PLUGIN_ROOT}'
const quoted = (input: string): string => JSON.stringify(input.replace(/[^\x20-\x7e]/g, '?').slice(0, 60))

/** The path in the plugin. node would find the same file, because it starts in the folder of the plugin. */
const scriptOf = (arg: string): string => arg.startsWith(`${ROOT}/`) ? arg.slice(ROOT.length + 1) : arg.startsWith('./') ? arg.slice(2) : arg

/** Nothing when there is no mcp.json. `why` is one plain sentence. */
export function readMcp(files: readonly PluginFile[]): { script: string } | { why: string } | undefined {
  const file = files.find(f => f.path === MCP)
  if (!file) return files.some(f => f.path.startsWith(`${MCP}/`)) ? { why: 'mcp.json is a folder and not a file.' } : undefined
  let json: unknown
  try { json = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(file.content)) } catch { return { why: 'mcp.json is not JSON.' } }
  const config = Config.safeParse(json)
  if (!config.success) return { why: 'mcp.json must have the fields "$schema" and "mcpServers", and no others.' }
  if (config.data.$schema !== SCHEMA) return { why: `Corpo knows only version 1.1.0 of the format, so the field "$schema" in mcp.json must be ${SCHEMA}` }
  const servers = Object.values(config.data.mcpServers)
  if (servers.length === 0) return { why: 'mcp.json names no server.' }
  if (servers.length > 1) return { why: `mcp.json names ${servers.length} servers, and Corpo starts only one for a plugin.` }
  const type = (Object(servers[0]) as { type?: unknown }).type
  if (type === 'streamable-http' || type === 'sse') return { why: 'The server is at a web address. Corpo starts only a program that is in the plugin.' }
  const server = Stdio.safeParse(servers[0])
  if (!server.success) return { why: 'The server in mcp.json is not written as the format says.' }
  const { command, args, env, cwd } = server.data
  if (command !== 'node') return { why: `The server starts with the command ${quoted(command)}. Corpo runs only "node" with one script of the plugin.` }
  if (Object.keys(env).length) return { why: 'The server wants variables ("env"). Corpo passes none to a tool.' }
  if (cwd !== undefined && !['./', ROOT, `${ROOT}/`].includes(cwd)) return { why: 'The server wants to start in another folder ("cwd"). Corpo starts it in the folder of the plugin.' }
  if (args.length !== 1) return { why: 'The field "args" must hold one script of the plugin and nothing else.' }
  const script = scriptOf(args[0]!)
  if (!script.startsWith(PROGRAM) || !/\.[mc]?js$/.test(script) || !files.some(f => f.path === script)) return { why: `The script ${quoted(args[0]!)} must be a file of the plugin in the folder server, and end with .js, .mjs or .cjs.` }
  return { script }
}
