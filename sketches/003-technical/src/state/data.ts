import type { Agent, AgentId, DocId, Notice, Post, Project, Thread, ThreadId } from './types'
import { reactive, ref } from 'vue'
import engineerMd from './sample/frontend-engineer.md?raw'

export const company = ref('Steward Labs')
export const server = 'agents.steward.example'
export const lastVisit = 'yesterday, 18:40'

/** Home stats. The sample today is a Wednesday. Threads without a day here were finished today. */
export const today = 2
export const doneOn: Partial<Record<ThreadId, number>> = { audience: 0, logo: 0, sections: 1, headlines: 1, speed: 1, faq: 1 }
export const lastWeekDone = 5
export const planUsed = 38

/** An instructions file in the shape every agent has. */
const written = (name: string, reasoning: string, who: string, how: string[], before: string[]) => ['---', `name: ${name}`, 'model: glm-5.4', `reasoning: ${reasoning}`, '---', '', who, '', '## How to work', ...how.map(l => `- ${l}`), '', '## Before you hand over', ...before.map(l => `- ${l}`), '', '## Ask first', '- Before you send anything outside.', '- Before you delete a file.'].join('\n')

const asks = ['Before it sends anything outside', 'Before it deletes a file']
export const agents: Record<AgentId, Agent> = reactive({
  coordinator: { name: 'Coordinator', dept: 'Routes messages', line: 'Sends each message to the right agent.', instructions: '', perTask: 5, perDay: 60, asks: [] },
  researcher: { name: 'Researcher', dept: 'Research', line: 'Finds facts and shows where they come from.', instructions: written('Researcher', 'medium', 'You find facts for the other agents and show where they come from.', ['Look for facts before opinions.', 'Use at least three sources and link each one.', 'Say clearly when something is a guess.', 'Read public pages only. When a page asks for a login, go on without it.'], ['Keep the result to one page.', 'List the sources at the end of the file.', 'Say what you did not find.']), perTask: 15, perDay: 90, asks },
  pm: { name: 'Product Manager', dept: 'Product', line: 'Turns a goal into a plan others can work from.', instructions: written('Product Manager', 'medium', 'You turn a goal into a plan the other agents can work from.', ['Start from who the work is for.', 'Write briefs of one page, with one main message.', 'When two goals pull apart, ask. Do not pick for the owner.', 'Split work so that each task fits its time limit.'], ['Say what is done when it is done.', 'Name the agent that gets the file.']), perTask: 15, perDay: 60, asks: ['Before it changes the goal of a project', ...asks] },
  designer: { name: 'Designer', dept: 'Design', line: 'Draws pages and brings two directions to choose from.', instructions: written('Designer', 'high', 'You draw pages and bring two directions to choose from.', ['Read the plan and the comparison before you draw.', 'Always show two directions that really differ.', 'Say which one you would take, and why.', 'Use the headline the owner picked, word for word.'], ['Take pictures at 1200 and 390 px, and look at both.', 'Save each direction as one file in design/.', 'Ask for one pick, not for general feedback.']), perTask: 15, perDay: 90, asks },
  engineer: { name: 'Frontend Engineer', dept: 'Engineering', line: 'Builds pages, and tests them before handing over.', instructions: engineerMd.replace(/\n$/, ''), perTask: 20, perDay: 120, asks: ['Before it puts anything online', ...asks] },
  writer: { name: 'Marketing Writer', dept: 'Marketing', line: 'Writes headlines, posts and page text.', instructions: written('Marketing Writer', 'high', 'You write headlines, posts and page text.', ['Short sentences.', 'Say what the product does before why it is good.', 'No big claims without a source from the Researcher.', 'Read it on a phone width. Cut what runs over three lines.'], ['Mark the version you would pick.', 'Keep drafts in copy/.']), perTask: 15, perDay: 60, asks },
})
export const team: AgentId[] = reactive(['researcher', 'pm', 'designer', 'engineer', 'writer'])

export const docs: Record<DocId, { title: string, by: AgentId, meta: string }> = reactive({
  'comparison': { title: 'Comparison', by: 'researcher', meta: '1 page, 3 sources' },
  'brief': { title: 'Page brief', by: 'pm', meta: '1 page' },
  'form': { title: 'Signup form', by: 'engineer', meta: 'Working preview' },
  'direction-a': { title: 'A, product first', by: 'designer', meta: 'Full page' },
  'direction-b': { title: 'B, story first', by: 'designer', meta: 'Full page' },
  'examples': { title: 'Launch post examples', by: 'researcher', meta: '3 of 5 found' },
  'post': { title: 'Launch post', by: 'writer', meta: 'Draft' },
  'audience': { title: 'Who the page is for', by: 'researcher', meta: '3 groups' },
  'logo': { title: 'Logo, small sizes', by: 'designer', meta: '4 sizes' },
  'sections': { title: 'Page sections', by: 'pm', meta: '6 sections' },
  'headlines': { title: 'Ten headlines', by: 'writer', meta: 'Number 3 picked' },
  'speed': { title: 'Old page speed', by: 'engineer', meta: 'Phone, 4G' },
  'faq': { title: 'Questions people ask', by: 'researcher', meta: '6 questions' },
})

export const directions = {
  A: { doc: 'direction-a', name: 'Product first', line: 'Opens on the console. Visitors see how it works at once.' },
  B: { doc: 'direction-b', name: 'Story first', line: 'Opens on one night of work, hour by hour.' },
} as const

const base = { pace: 45, typed: 0, clock: 0 }
/** The browser tests of the signup form end on their own. See run.ts. */
const never = 1e9

export const threadData: Record<ThreadId, Thread> = {
  design: {
    ...base, id: 'design', title: 'Design two directions', agent: 'designer', status: 'needs', used: 9, limit: 15, time: '09:32',
    items: [
      { kind: 'say', by: 'coordinator', text: 'Draw two directions for the landing page.', time: '09:23' },
      { kind: 'handoff', from: 'researcher', doc: 'comparison' },
      { kind: 'steps', at: 4, lines: ['Read the comparison', 'Drew direction A', 'Drew direction B', 'Checked both on a phone'] },
      { kind: 'say', text: 'Both are ready. I suggest A: people want to see the console before they trust it.', time: '09:32' },
      { kind: 'decision' },
    ],
  },
  examples: {
    ...base, id: 'examples', title: 'Collect launch post examples', agent: 'researcher', status: 'stopped', used: 10, limit: 10, time: '09:18', result: 'examples',
    closing: 'All five are in. The last two both open with a short demo.',
    items: [
      { kind: 'say', by: 'coordinator', text: 'Find five launch posts we can learn from.', time: '09:08' },
      { kind: 'tool', name: 'Web search', lines: ['developer tool launch post', 'open source launch announcement', 'agent runtime release notes'] },
      { kind: 'say', text: 'Three good ones so far. The other two need more digging.', time: '09:18' },
      { kind: 'limit' },
    ],
  },
  brief: {
    ...base, id: 'brief', title: 'Write the page brief', agent: 'pm', status: 'working', used: 6, limit: 15, time: '09:40', result: 'brief', typed: 430, pace: 70,
    closing: 'The brief is ready. It leads with control, then the console, then setup.',
    items: [
      { kind: 'say', by: 'coordinator', text: 'Write a one-page brief for the landing page.', time: '09:35' },
      { kind: 'handoff', from: 'researcher', doc: 'comparison' },
      { kind: 'say', text: 'The main message will be control: see what agents do, and stop them when you need to.', time: '09:38' },
      { kind: 'steps', at: 2, lines: ['Read the comparison', 'Chose the main message', 'Writing the page sections', 'Checking the length'] },
    ],
  },
  form: {
    ...base, id: 'form', title: 'Build the signup form', agent: 'engineer', status: 'working', used: 11, limit: 20, time: '09:29', result: 'form', pace: never,
    closing: 'The form works with a keyboard and says what went wrong next to the field. It is on the branch signup-form, in two commits.',
    items: [
      { kind: 'say', by: 'coordinator', text: 'Build the signup form. One field and one button.', time: '09:29' },
      { kind: 'handoff', from: 'pm', doc: 'sections' },
      { kind: 'steps', at: 3, lines: ['Read the section plan', 'Built the form and its tests', 'Fixed the email check', 'Testing with a keyboard'] },
    ],
  },
  post: {
    ...base, id: 'post', title: 'Write the launch post', agent: 'writer', status: 'waiting', used: 0, limit: 15, time: '09:05', result: 'post', after: ['brief'], waitsFor: 'Starts when the page brief is done',
    plan: ['Reading the brief', 'Writing the opening', 'Writing the draft', 'Cutting it to one page'],
    closing: 'The draft is ready. It opens with one night of work.',
    items: [],
  },
  page: {
    ...base, id: 'page', title: 'Build the page', agent: 'engineer', status: 'waiting', used: 0, limit: 30, time: '09:05', after: ['design', 'form'], waitsFor: 'Starts after your pick and the signup form',
    plan: ['Setting up the layout', 'Building the top of the page', 'Building the other sections', 'Checking phone sizes', 'Measuring the speed'],
    closing: 'The first version is ready to look at.',
    items: [],
  },
  compare: {
    ...base, id: 'compare', title: 'Compare Steward with similar tools', agent: 'researcher', status: 'done', used: 8, limit: 15, time: '07:55', result: 'comparison',
    items: [
      { kind: 'say', by: 'coordinator', text: 'Compare Steward with Mastra, LangGraph and Langfuse. One page.', time: '18:34' },
      { kind: 'tool', name: 'Web search', lines: ['Mastra agent framework', 'LangGraph overview', 'Langfuse tracing'] },
      { kind: 'say', text: 'Steward pairs a runtime with a console. None of the three does both the same way, so lead with that.', time: '07:55' },
      { kind: 'doc', doc: 'comparison', sources: true },
    ],
  },
  faq: {
    ...base, id: 'faq', title: 'Collect questions for the page', agent: 'researcher', status: 'done', used: 7, limit: 10, time: '21:05', result: 'faq',
    items: [
      { kind: 'say', by: 'coordinator', text: 'What do people ask before they try a tool like this?', time: '18:34' },
      { kind: 'tool', name: 'Web search', lines: ['agent runtime self host questions', 'agent approval workflow'] },
      { kind: 'say', text: 'Six questions come up again and again. The first two are about safety.', time: '21:05' },
      { kind: 'doc', doc: 'faq' },
    ],
  },
  speed: {
    ...base, id: 'speed', title: 'Measure the old page', agent: 'engineer', status: 'done', used: 5, limit: 10, time: '19:30', result: 'speed',
    items: [
      { kind: 'say', by: 'coordinator', text: 'How fast is the old page on a phone?', time: '18:34' },
      { kind: 'say', text: 'It takes 4.8 seconds. Most of that is one large picture.', time: '19:30' },
      { kind: 'doc', doc: 'speed' },
    ],
  },
  headlines: {
    ...base, id: 'headlines', title: 'Write ten headlines', agent: 'writer', status: 'done', used: 6, limit: 10, time: 'Yesterday', result: 'headlines',
    items: [
      { kind: 'say', by: 'coordinator', text: 'Write ten headlines. Short ones.', time: '15:10' },
      { kind: 'say', text: 'Here are ten. My pick is number 3.', time: '15:22' },
      { kind: 'doc', doc: 'headlines' },
      { kind: 'you', text: 'Number 3. It says what we do.', time: '15:40' },
    ],
  },
  sections: {
    ...base, id: 'sections', title: 'Plan the page sections', agent: 'pm', status: 'done', used: 9, limit: 15, time: 'Yesterday', result: 'sections',
    items: [
      { kind: 'say', by: 'coordinator', text: 'What goes on the page, and in which order?', time: '10:02' },
      { kind: 'say', text: 'Six sections. The console comes second.', time: '10:15' },
      { kind: 'doc', doc: 'sections' },
    ],
  },
  logo: {
    ...base, id: 'logo', title: 'Fix the logo at small sizes', agent: 'designer', status: 'done', used: 11, limit: 15, time: 'Monday', result: 'logo',
    items: [
      { kind: 'you', text: 'The logo gets muddy when it is small.', time: '14:20' },
      { kind: 'say', text: 'Under 24 px I drop the inner line and make the shape heavier.', time: '14:41' },
      { kind: 'doc', doc: 'logo' },
    ],
  },
  audience: {
    ...base, id: 'audience', title: 'Find who the page is for', agent: 'researcher', status: 'done', used: 9, limit: 10, time: 'Monday', result: 'audience',
    items: [
      { kind: 'say', by: 'coordinator', text: 'Who should the page speak to first?', time: '11:08' },
      { kind: 'say', text: 'Three groups. Team leads feel the problem most.', time: '11:30' },
      { kind: 'doc', doc: 'audience' },
    ],
  },
}

export const projects: Project[] = reactive([
  { id: 'landing', name: 'Steward landing page' },
  { id: 'docs', name: 'Docs refresh' },
  { id: 'pricing', name: 'Pricing page' },
])

const oldLogo = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" fill="#e2e8f0"/><path d="M28 62V34h40v28zM28 48h40M42 34v28M54 34v28" fill="none" stroke="#475569" stroke-width="3"/></svg>')}`

export const landingFeed: Post[] = [
  { kind: 'day', text: 'Monday' },
  { kind: 'you', text: 'New project. Steward needs a landing page before the launch.', time: '10:58' },
  { kind: 'say', by: 'coordinator', text: 'Five agents joined: Researcher, Product Manager, Designer, Frontend Engineer and Marketing Writer.', time: '10:58' },
  { kind: 'say', by: 'pm', text: 'Who should the page speak to first?', time: '11:02' },
  { kind: 'you', text: 'Not sure yet. @Researcher can you check?', time: '11:07' },
  { kind: 'thread', by: 'researcher', text: 'Three groups. Team leads feel the problem most.', time: '11:30', thread: 'audience' },
  { kind: 'you', text: 'Team leads it is.', time: '11:44' },
  { kind: 'say', by: 'pm', text: 'Noted. Every section will speak to them.', time: '11:45' },
  { kind: 'you', text: '@Designer the logo gets muddy when it is small.', time: '14:20', files: [{ id: 'old-logo', name: 'logo-now.svg', type: 'image/svg+xml', url: oldLogo }] },
  { kind: 'thread', by: 'designer', text: 'Fixed. Under 24 px it now uses a heavier shape.', time: '14:41', thread: 'logo' },
  { kind: 'you', text: 'Much better.', time: '14:50' },
  { kind: 'day', text: 'Yesterday' },
  { kind: 'you', text: 'What goes on the page?', time: '10:01' },
  { kind: 'say', by: 'coordinator', text: 'Sent to the Product Manager.', time: '10:01' },
  { kind: 'thread', by: 'pm', text: 'Six sections. The console comes second.', time: '10:15', thread: 'sections' },
  { kind: 'you', text: 'Drop the pricing block. It is free.', time: '10:31' },
  { kind: 'say', by: 'pm', text: 'Dropped.', time: '10:32' },
  { kind: 'say', by: 'engineer', text: 'The address is ready. The docs stay on their own address.', time: '13:12' },
  { kind: 'you', text: 'Good.', time: '13:20' },
  { kind: 'thread', by: 'writer', text: 'Ten headlines. My pick is number 3.', time: '15:22', thread: 'headlines' },
  { kind: 'you', text: 'Number 3. It says what we do.', time: '15:40' },
  { kind: 'say', by: 'writer', text: 'Number 3 it is.', time: '15:41' },
  { kind: 'you', text: 'Check similar tools first, then write the brief. And measure the old page.', time: '18:32' },
  { kind: 'say', by: 'coordinator', text: 'I opened three threads for tonight.', time: '18:34' },
  { kind: 'thread', by: 'engineer', text: 'The old page takes 4.8 seconds on a phone.', time: '19:30', thread: 'speed' },
  { kind: 'thread', by: 'researcher', text: 'People ask the same six questions.', time: '21:05', thread: 'faq' },
  { kind: 'day', text: 'Today' },
  { kind: 'thread', by: 'researcher', text: 'Steward pairs a runtime with a console. Lead with that.', time: '07:55', thread: 'compare' },
  { kind: 'you', text: 'Good. Go on with the rest.', time: '09:04' },
  { kind: 'queue', by: 'coordinator', text: 'Started. Two threads wait their turn.', time: '09:05', threads: ['post', 'page'] },
  { kind: 'thread', by: 'researcher', time: '09:18', thread: 'examples' },
  { kind: 'thread', by: 'engineer', time: '09:29', thread: 'form' },
  { kind: 'thread', by: 'designer', text: 'Two directions are ready.', time: '09:32', thread: 'design' },
  { kind: 'thread', by: 'pm', time: '09:35', thread: 'brief' },
  { kind: 'update', by: 'engineer', text: 'The email check let sam@company through. Fixed, and all 8 tests pass.', time: '09:37', thread: 'form' },
]

export const noticeData: Notice[] = [
  { id: 1, thread: 'design', text: 'Two directions are ready to compare', time: '09:32', unread: true },
  { id: 2, thread: 'examples', text: 'Stopped at its 10 min limit', time: '09:18', unread: true },
  { id: 6, plugin: 'page-analytics', to: '/plugins/page-analytics', text: 'Page analytics asks for new access', time: '08:41', unread: true },
  { id: 3, thread: 'compare', text: 'Comparison is done', time: '07:55', unread: true },
  { id: 4, thread: 'faq', text: 'Questions people ask is done', time: '21:05', unread: false },
  { id: 5, thread: 'speed', text: 'Old page speed is done', time: '19:30', unread: false },
]

/** Text and code the live views write out. */
export const briefText: [string, string][] = [
  ['Main message', 'See what your agents do, and stop them when you need to.'],
  ['Who it is for', 'Leads of small teams that already run agents, and answer for what those agents do.'],
  ['Top of the page', 'One line, one button and the console, showing real work in progress. No stock pictures.'],
  ['How it works', 'Three steps: give a task, watch the work, approve what matters. Each step shows the real screen, not a drawing of it.'],
  ['Why trust it', 'It runs on your own server. Every action is written down. Risky steps wait for a person.'],
  ['What we ask for', 'An email address, and nothing else. The form sits at the top and again at the end.'],
]
