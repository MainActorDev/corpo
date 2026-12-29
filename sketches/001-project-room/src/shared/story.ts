import { computed, reactive } from 'vue'

export type AgentId = 'coordinator' | 'researcher' | 'pm' | 'designer'
export type ThreadId = 'compare' | 'brief' | 'design' | 'examples' | 'post'
export type DocId = 'comparison' | 'direction-a' | 'direction-b' | 'examples'
export type Status = 'working' | 'needs' | 'stopped' | 'waiting' | 'done'

// Avatar tints are the badge tints the library itself uses (schema-display, test-results).
export const agents: Record<AgentId, { name: string, initials: string, dept: string, tint: string }> = {
  coordinator: { name: 'Coordinator', initials: 'CO', dept: 'Routes messages', tint: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300' },
  researcher: { name: 'Researcher', initials: 'RE', dept: 'Research', tint: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400' },
  pm: { name: 'Product Manager', initials: 'PM', dept: 'Product', tint: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' },
  designer: { name: 'Designer', initials: 'DE', dept: 'Design', tint: 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400' },
}

export const docs: Record<DocId, { title: string, by: AgentId }> = {
  'comparison': { title: 'Comparison, 1 page', by: 'researcher' },
  'direction-a': { title: 'A, product first', by: 'designer' },
  'direction-b': { title: 'B, story first', by: 'designer' },
  'examples': { title: 'Launch post examples', by: 'researcher' },
}

export type Item
  = | { kind: 'you' | 'say' | 'note' | 'live', text: string, by?: AgentId }
    | { kind: 'handoff', text: string, doc: DocId }
    | { kind: 'steps' | 'tool', text: string, lines: string[] }
    | { kind: 'doc', doc: DocId, sources?: boolean }
    | { kind: 'pick' | 'limit' | 'wait' }

export interface Thread {
  id: ThreadId
  title: string
  agent: AgentId
  status: Status
  used: number
  limit: number
  /** The open question, shown in the thread lists. */
  ask?: string
  items: Item[]
}

export const threads = reactive<Record<ThreadId, Thread>>({
  compare: {
    id: 'compare', title: 'Compare Steward with similar tools', agent: 'researcher', status: 'done', used: 8, limit: 15,
    items: [
      { kind: 'say', by: 'coordinator', text: 'Compare Steward with Mastra, LangGraph and Langfuse. One page.' },
      { kind: 'tool', text: 'Web search', lines: ['Mastra agent framework', 'LangGraph overview', 'Langfuse tracing'] },
      { kind: 'say', text: 'The page is ready. Steward pairs a runtime with a console, so lead with that.' },
      { kind: 'doc', doc: 'comparison', sources: true },
    ],
  },
  brief: {
    id: 'brief', title: 'Write the page brief', agent: 'pm', status: 'working', used: 6, limit: 15,
    items: [
      { kind: 'handoff', text: 'Comparison received from Researcher', doc: 'comparison' },
      { kind: 'say', by: 'coordinator', text: 'Write a one-page brief for the landing page.' },
      { kind: 'steps', text: '2 of 4 steps done', lines: ['Read the comparison', 'Chose the main message', 'Writing the page sections', 'Check the length'] },
      { kind: 'note', text: 'Resumed after a restart' },
      { kind: 'say', text: 'The main message will be control: see what agents do, and stop them when needed.' },
      { kind: 'live', text: 'Writing the page sections' },
    ],
  },
  design: {
    id: 'design', title: 'Design two directions', agent: 'designer', status: 'needs', used: 9, limit: 15, ask: 'Which direction?',
    items: [
      { kind: 'say', by: 'coordinator', text: 'Draw two directions for the landing page.' },
      { kind: 'steps', text: '3 steps done', lines: ['Read the comparison', 'Drew direction A', 'Drew direction B'] },
      { kind: 'say', text: 'Both are ready. A opens on the product, B opens on a story.' },
      { kind: 'pick' },
    ],
  },
  examples: {
    id: 'examples', title: 'Collect launch post examples', agent: 'researcher', status: 'stopped', used: 10, limit: 10, ask: 'Stopped at limit. Keep looking?',
    items: [
      { kind: 'say', by: 'coordinator', text: 'Find five launch posts we can learn from.' },
      { kind: 'tool', text: 'Web search', lines: ['developer tool launch post', 'open source launch announcement'] },
      { kind: 'limit' },
    ],
  },
  post: {
    id: 'post', title: 'Write the launch post', agent: 'pm', status: 'waiting', used: 0, limit: 15,
    items: [{ kind: 'wait' }],
  },
})
export const threadList = Object.values(threads)

export const projects = [
  { id: 'landing', name: 'Steward landing page' },
  { id: 'docs', name: 'Docs refresh' },
  { id: 'pricing', name: 'Pricing page' },
]

/** What you typed in each project chat. */
export const sent = reactive<Record<string, string[]>>({ landing: [], docs: [], pricing: [] })

export const ui = reactive({
  project: 'landing',
  thread: null as ThreadId | null,
  doc: null as DocId | null,
  picked: null as 'A' | 'B' | 'neither' | null,
  dark: false,
})

export const isOpenQuestion = (t: Thread) => t.status === 'needs' || t.status === 'stopped'
export const needsYou = computed(() => threadList.filter(isOpenQuestion))

export function openThread(id: ThreadId | null, doc: DocId | null = null) {
  ui.thread = id
  ui.doc = doc
}

export function pick(choice: 'A' | 'B' | 'neither') {
  const t = threads.design
  ui.picked = choice
  if (choice === 'neither') {
    Object.assign(t, { status: 'working', used: 0 })
    t.items.push({ kind: 'live', text: 'Drawing two new directions' })
    return
  }
  t.status = 'done'
  t.items.push({ kind: 'say', text: `Direction ${choice} is now the design for this page.` })
}

export function extend() {
  const t = threads.examples
  Object.assign(t, { status: 'working', limit: 20 })
  t.items.push({ kind: 'note', text: 'You gave 10 more min' }, { kind: 'live', text: 'Looking for example 4 of 5' })
}

export function accept() {
  const t = threads.examples
  t.status = 'done'
  t.items.push({ kind: 'note', text: 'You accepted 3 examples' }, { kind: 'doc', doc: 'examples' })
}

export function send(text: string, thread: ThreadId | null) {
  const clean = text.trim()
  if (!clean)
    return
  if (thread)
    threads[thread].items.push({ kind: 'you', text: clean })
  else
    sent[ui.project]!.push(clean)
}

export function toggleDark() {
  ui.dark = !ui.dark
  document.documentElement.classList.toggle('dark', ui.dark)
}
