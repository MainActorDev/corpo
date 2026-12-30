import type { LoopTool } from '@mainactordev/steward'
import type { KeyName } from '../api-types.ts'
import type { Store } from '../db/store.ts'
import type { ToolContext } from '../engine/tools.ts'

/** What a plugin says about itself. The owner sees all of it before he gives an agent access. */
export interface PluginManifest {
  id: string
  name: string
  version: string
  about: string
  tools: { name: string; does: string }[]
  /** What it can reach. Nothing else. */
  access: { kind: 'web' | 'files' | 'key'; text: string }[]
  /** The stored key that it uses. No agent ever sees it. */
  secret: KeyName | null
}

export interface Plugin {
  id: string
  /** Asked each time, because it can depend on what the owner chose. */
  manifest(store: Store): PluginManifest
  /** The tools for one run. The runner checks the access of the agent, before each model call and before each tool call. */
  tools(context: ToolContext): LoopTool[]
}
