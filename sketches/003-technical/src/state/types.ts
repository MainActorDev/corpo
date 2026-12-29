export type AgentId = 'coordinator' | 'researcher' | 'pm' | 'designer' | 'engineer' | 'writer' | (string & {})
export type ThreadId = 'compare' | 'brief' | 'form' | 'design' | 'examples' | 'post' | 'page' | 'audience' | 'logo' | 'sections' | 'headlines' | 'speed' | 'faq'
export type DocId = 'comparison' | 'brief' | 'form' | 'direction-a' | 'direction-b' | 'examples' | 'post' | 'audience' | 'logo' | 'sections' | 'headlines' | 'speed' | 'faq'
export type Status = 'working' | 'needs' | 'stopped' | 'halted' | 'waiting' | 'done'

export type Dept = 'Research' | 'Product' | 'Design' | 'Engineering' | 'Marketing'
export interface Agent {
  name: string
  dept: Dept | 'Routes messages'
  /** Which portrait to draw, when it is not the agent's own id. */
  look?: string
  line: string
  instructions: string
  /** Minutes. */
  perTask: number
  perDay: number
  /** What it must ask the owner first. */
  asks: string[]
}
export interface FileRef { id: string, name: string, type: string, url: string }

export type Item
  = | { kind: 'say', by?: AgentId, text: string, time?: string, stream?: boolean }
    | { kind: 'you', text: string, time?: string, files?: FileRef[], pending?: boolean }
    | { kind: 'note', text: string }
    | { kind: 'handoff', from: AgentId, doc: DocId }
    | { kind: 'steps', lines: string[], at: number }
    | { kind: 'tool', name: string, lines: string[] }
    | { kind: 'doc', doc: DocId, sources?: boolean }
    | { kind: 'decision' | 'limit' }

export interface Thread {
  id: ThreadId
  title: string
  agent: AgentId
  status: Status
  /** Minutes. */
  used: number
  limit: number
  time: string
  items: Item[]
  result?: DocId
  /** What the agent says when it is done. */
  closing?: string
  /** Threads that must finish first. */
  after?: ThreadId[]
  waitsFor?: string
  /** Steps to run when a waiting thread starts. */
  plan?: string[]
  /** Seconds per step. */
  pace: number
  /** Characters written so far, for the live views. */
  typed: number
  clock: number
}

export type Post
  = | { kind: 'day', text: string }
    | { kind: 'you', text: string, time: string, files?: FileRef[], pending?: boolean }
    | { kind: 'say', by: AgentId, text: string, time: string, stream?: boolean }
    | { kind: 'thread', by: AgentId, time: string, thread: ThreadId, text?: string }
    | { kind: 'update', by: AgentId, time: string, thread: ThreadId, text: string }
    | { kind: 'queue', by: AgentId, time: string, threads: ThreadId[], text: string }

export interface Notice { id: number, text: string, time: string, unread: boolean, thread?: ThreadId, to?: string, plugin?: string }

export interface Access { kind: 'read' | 'write' | 'send' | 'web' | 'run', text: string }
export interface Plugin {
  id: string
  name: string
  dept: Dept | 'Everyone'
  line: string
  about: string
  /** What an agent may do with it, in one line. */
  may: string
  access: Access[]
  installed?: boolean
  version: string
  publisher: string
  size: string
  updated: string
  /** Agents that may use it. */
  allowed: AgentId[]
  /** New access an update asks for. It waits for the owner. */
  wants?: { version: string, why: string, access: Access[] }
}

/** What kind of thing happened. The Activity page also shows it as an action name. */
export type EventKind = 'done' | 'start' | 'ask' | 'stop' | 'fail' | 'fixed' | 'restart' | 'recover' | 'you' | 'plugin' | 'hire'
export interface Event { id: number, day: number, time: string, by: AgentId | 'you' | 'server', kind: EventKind, text: string, more?: string, thread?: ThreadId, doc?: DocId, to?: string }

export interface FileInfo {
  state: 'waiting' | 'approved' | 'changes'
  versions: { n: number, time: string, note: string }[]
  comments: { by: AgentId | 'you', text: string, time: string }[]
}
export interface Project { id: string, name: string, goal?: string, agents?: AgentId[], limit?: number }
