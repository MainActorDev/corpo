import type { AgentId, Event, Plugin } from './types'
import { computed, reactive, ref } from 'vue'
import { frozen } from '../size'
import { clock, timeIn } from './run'

/** Seconds on the sample clock. It starts at 09:41:12 and runs in real time. */
export const seconds = ref(0)
export const nowExact = () => clock(9 * 3600 + 41 * 60 + 12 + (frozen.on ? 0 : seconds.value))
export const now = () => nowExact().slice(0, 5)

const e = (id: number, day: number, time: string, by: Event['by'], kind: Event['kind'], text: string, more: Partial<Event> = {}): Event => ({ id, day, time, by, kind, text, ...more })

/** What happened, newest first. Day 0 is Monday, day 2 is today. Times inside a run are counted from its start. */
export const events = reactive<Event[]>([
  e(22, 2, timeIn('form', 459), 'engineer', 'fixed', 'Fixed the email check. The test passes', { thread: 'form', more: 'Two lines added to src/lib/email.ts. The same four tests ran again and passed.' }),
  e(21, 2, timeIn('form', 402), 'engineer', 'fail', 'A step failed: testing the email check', { thread: 'form', more: 'The form took "sam@company" as a full address. The Frontend Engineer fixed it 1 min later.' }),
  e(15, 2, timeIn('brief', 0), 'pm', 'start', 'Started: Write the page brief', { thread: 'brief' }),
  e(20, 2, timeIn('design', 561), 'designer', 'ask', 'Asks you to pick a direction', { thread: 'design', more: 'Both pages are ready and checked at 1200 and 390 px. The Designer suggests A.' }),
  e(19, 2, timeIn('form', 0), 'engineer', 'start', 'Started: Build the signup form', { thread: 'form' }),
  e(13, 2, timeIn('design', 0), 'designer', 'start', 'Started: Design two directions', { thread: 'design' }),
  e(18, 2, timeIn('examples', 600), 'researcher', 'stop', 'Stopped at its 10 min limit', { thread: 'examples', more: 'Three of five posts found. The search that was running was cut off.' }),
  e(23, 2, timeIn('examples', 514), 'researcher', 'fail', 'A step failed: opening a release notes page', { thread: 'examples', more: 'The page asks for a login. The Researcher may only read public pages, so it went on without it.' }),
  e(27, 2, timeIn('examples', 216), 'researcher', 'fail', 'A step failed: opening a launch post', { thread: 'examples', more: 'The page did not answer within 20 seconds. Other posts were enough, so the run went on.' }),
  e(14, 2, timeIn('examples', 0), 'researcher', 'start', 'Started: Collect launch post examples', { thread: 'examples' }),
  e(17, 2, '08:41:37', 'server', 'recover', 'Server is back after 40 seconds', { to: '/settings/server', more: 'No agent was working, so nothing had to be picked up again.' }),
  e(16, 2, '08:40:57', 'server', 'restart', 'Server restarted for an update', { to: '/settings/server', more: 'Version 1.8.1 to 1.8.2. Down for 40 seconds. No agent was working.' }),
  e(24, 2, '03:00:00', 'server', 'done', 'Backup finished', { to: '/settings/server', more: '412 MB, checked after writing. Kept for 14 days.' }),
  e(12, 2, timeIn('compare', 504), 'researcher', 'done', 'Finished the comparison', { thread: 'compare', doc: 'comparison' }),
  e(11, 1, timeIn('faq', 431), 'researcher', 'done', 'Finished the questions people ask', { thread: 'faq', doc: 'faq' }),
  e(10, 1, timeIn('speed', 312), 'engineer', 'done', 'Measured the old page', { thread: 'speed', doc: 'speed' }),
  e(9, 1, '18:32:18', 'you', 'you', 'Asked for a comparison, questions and a speed check', { to: '/projects/landing' }),
  e(8, 1, '15:40:26', 'you', 'you', 'Picked headline 3', { thread: 'headlines' }),
  e(7, 1, timeIn('headlines', 380), 'writer', 'done', 'Wrote ten headlines', { thread: 'headlines', doc: 'headlines' }),
  e(25, 1, '10:31:44', 'you', 'you', 'Dropped the pricing block', { thread: 'sections', doc: 'sections' }),
  e(6, 1, timeIn('sections', 558), 'pm', 'done', 'Planned the page sections', { thread: 'sections', doc: 'sections' }),
  e(5, 0, timeIn('logo', 665), 'designer', 'done', 'Fixed the logo at small sizes', { thread: 'logo', doc: 'logo' }),
  e(26, 0, timeIn('logo', 209), 'designer', 'fail', 'A step failed: taking a picture of the logo', { thread: 'logo', more: 'The drawing was saved as a .png and the page asked for an .svg. The Designer wrote the .svg by hand.' }),
  e(4, 0, timeIn('audience', 542), 'researcher', 'done', 'Found who the page is for', { thread: 'audience', doc: 'audience' }),
  e(3, 0, '10:58:06', 'you', 'you', 'Started the project Steward landing page', { to: '/projects/landing' }),
])
/** The audit name of an event, as a machine would write it. */
export const actionOf = (x: Event) => x.by === 'server' ? { restart: 'server.restart', recover: 'server.ready', done: 'backup.done' }[x.kind as 'restart'] ?? 'server.event'
  : { done: 'run.done', start: 'run.start', ask: 'run.ask', stop: 'run.stop', fail: 'step.fail', fixed: 'step.pass', restart: 'server.restart', recover: 'server.ready', you: x.doc ? 'file.answer' : x.thread ? 'thread.answer' : x.to?.startsWith('/company') ? 'agent.change' : x.to?.startsWith('/settings') ? 'settings.change' : 'project.message', plugin: 'plugin.change', hire: 'agent.hire' }[x.kind]

let next = 100
export function log(by: Event['by'], kind: Event['kind'], text: string, more: Partial<Event> = {}) {
  events.unshift(e(next++, 2, nowExact(), by, kind, text, more))
}

/** Minutes and AI plan in the weeks before this one: [Researcher, Product Manager, Designer, Frontend Engineer, Marketing Writer]. */
export const pastWeeks: { label: string, plan: number, minutes: Record<AgentId, number> }[] = [
  { label: '3 weeks ago', plan: 17, minutes: { researcher: 9, pm: 12, designer: 4, engineer: 8, writer: 3 } },
  { label: '2 weeks ago', plan: 30, minutes: { researcher: 14, pm: 8, designer: 16, engineer: 21, writer: 7 } },
  { label: 'Last week', plan: 26, minutes: { researcher: 6, pm: 5, designer: 9, engineer: 24, writer: 11 } },
]
export const oldProject = 'Setup guide'

const read = (text: string) => ({ kind: 'read' as const, text })
const web = (text: string) => ({ kind: 'web' as const, text })
const write = (text: string) => ({ kind: 'write' as const, text })
const sendOut = (text: string) => ({ kind: 'send' as const, text })
const run = (text: string) => ({ kind: 'run' as const, text })

export const plugins = reactive<Plugin[]>([
  { id: 'web-search', name: 'Web search', dept: 'Research', installed: true, version: '3.2', publisher: 'Steward', size: '1.2 MB', updated: '18 Dec', allowed: ['researcher', 'pm', 'writer'], line: 'Finds public pages', about: 'Searches the public web and returns a short list of pages with their sources.', may: 'Search the web', access: [web('Search the public web'), read('Read the words of the search')] },
  { id: 'page-reader', name: 'Page reader', dept: 'Research', installed: true, version: '2.0', publisher: 'Steward', size: '0.9 MB', updated: '18 Dec', allowed: ['researcher', 'designer'], line: 'Reads a page and keeps the link', about: 'Opens a public page, takes out the text and saves the link next to it.', may: 'Read public pages', access: [web('Open public pages'), write('Save notes to the project')] },
  { id: 'paper-finder', name: 'Paper finder', dept: 'Research', version: '1.4', publisher: 'Open Shelf', size: '2.1 MB', updated: '2 Dec', allowed: [], line: 'Finds studies and reports', about: 'Looks through open libraries of studies and brings back a summary with the source.', may: 'Search open libraries', access: [web('Search open libraries'), write('Save files to the project')] },
  { id: 'survey-reader', name: 'Survey reader', dept: 'Research', version: '1.1', publisher: 'Tallyworks', size: '0.6 MB', updated: '11 Nov', allowed: [], line: 'Sorts answers into themes', about: 'Reads a file of survey answers and groups them by what people mean.', may: 'Read survey files you add', access: [read('Read survey files you add')] },
  { id: 'task-list', name: 'Task list', dept: 'Product', installed: true, version: '4.1', publisher: 'Steward', size: '0.8 MB', updated: '9 Dec', allowed: ['pm'], line: 'Plans and follows tasks', about: 'Keeps the plan of a project as tasks, with who does what and what waits.', may: 'Read and change project tasks', access: [read('Read project tasks'), write('Add and change tasks')] },
  { id: 'roadmap', name: 'Roadmap', dept: 'Product', version: '1.8', publisher: 'Tallyworks', size: '1.1 MB', updated: '27 Nov', allowed: [], line: 'Shows what comes next', about: 'Draws a simple plan of the next months from your projects.', may: 'Read all projects', access: [read('Read all projects'), write('Save the plan as a file')] },
  { id: 'customer-notes', name: 'Customer notes', dept: 'Product', version: '2.3', publisher: 'Northlight', size: '1.4 MB', updated: '5 Dec', allowed: [], line: 'Keeps what customers say', about: 'One place for calls, mails and requests, sorted by topic.', may: 'Read and add notes', access: [read('Read customer notes'), write('Add new notes')] },
  { id: 'image-maker', name: 'Image maker', dept: 'Design', installed: true, version: '2.6', publisher: 'Pixel Yard', size: '3.8 MB', updated: '14 Dec', allowed: ['designer'], line: 'Draws pictures and icons', about: 'Makes pictures from a short description and saves every try.', may: 'Make pictures', access: [run('Use the AI plan to draw'), write('Save pictures to the project')] },
  { id: 'page-camera', name: 'Page camera', dept: 'Design', installed: true, version: '1.9', publisher: 'Steward', size: '2.4 MB', updated: '9 Dec', allowed: ['designer', 'engineer'], line: 'Takes pictures of pages', about: 'Opens a page at phone, tablet and computer size and takes a picture of each.', may: 'Take pictures of pages', access: [web('Open pages you name'), write('Save pictures to the project')] },
  { id: 'contrast-check', name: 'Contrast check', dept: 'Design', version: '1.2', publisher: 'Pixel Yard', size: '0.4 MB', updated: '20 Nov', allowed: [], line: 'Finds text that is hard to read', about: 'Measures every text on a page and lists what is too faint or too small.', may: 'Read finished pages', access: [read('Read finished pages')] },
  { id: 'code-space', name: 'Code space', dept: 'Engineering', installed: true, version: '5.0', publisher: 'Steward', size: '6.2 MB', updated: '21 Dec', allowed: ['engineer'], line: 'Writes and runs code safely', about: 'A closed room on your server where code can run without touching anything else.', may: 'Write and run code in a closed room', access: [write('Change files of the project'), run('Run code in a closed room')] },
  { id: 'page-tester', name: 'Page tester', dept: 'Engineering', installed: true, version: '2.2', publisher: 'Steward', size: '4.9 MB', updated: '21 Dec', allowed: ['engineer'], line: 'Clicks through a page', about: 'Uses a page like a person would, and reports where it breaks.', may: 'Open and click test pages', access: [run('Open and click test pages'), read('Read the project code')] },
  { id: 'error-reports', name: 'Error reports', dept: 'Engineering', version: '3.0', publisher: 'Northlight', size: '1.7 MB', updated: '12 Dec', allowed: [], line: 'Collects what went wrong', about: 'Gathers errors from your live pages and groups the ones with the same cause.', may: 'Read errors of live pages', access: [read('Read errors of live pages')] },
  { id: 'server-watch', name: 'Server watch', dept: 'Engineering', version: '1.5', publisher: 'Harborside', size: '0.5 MB', updated: '3 Nov', allowed: [], line: 'Tells you when a page is down', about: 'Checks your pages every minute and writes to the project when one does not answer.', may: 'Check your pages', access: [web('Open your own pages'), sendOut('Send you a message')] },
  { id: 'page-analytics', name: 'Page analytics', dept: 'Marketing', installed: true, version: '2.0', publisher: 'Northlight', size: '1.3 MB', updated: '30 Dec', allowed: ['writer', 'pm'], line: 'Counts visits and signups', about: 'Shows how many people visit a page and how many sign up. It keeps no names.', may: 'Read visit numbers', access: [read('Read visit numbers')], wants: { version: '2.1', why: 'The update can mail a report every Monday.', access: [read('Read your email address'), sendOut('Send email to you')] } },
  { id: 'video-cutter', name: 'Video cutter', dept: 'Marketing', version: '1.6', publisher: 'Reel Tools', size: '18.6 MB', updated: '16 Dec', allowed: [], line: 'Cuts and joins clips', about: 'Cuts long recordings into short clips, joins them and changes the size for each channel.', may: 'Cut videos in the project', access: [read('Read videos in the project'), write('Save new clips to the project'), run('Use up to 2 GB of space')] },
  { id: 'captions', name: 'Captions', dept: 'Marketing', version: '2.1', publisher: 'Reel Tools', size: '9.4 MB', updated: '16 Dec', allowed: [], line: 'Writes the words under a video', about: 'Listens to a clip and writes captions with the right timing.', may: 'Read clips and add captions', access: [read('Read clips in the project'), write('Add caption files')] },
  { id: 'newsletter', name: 'Newsletter', dept: 'Marketing', version: '3.3', publisher: 'Harborside', size: '2.2 MB', updated: '8 Dec', allowed: [], line: 'Prepares and sends mail', about: 'Lays out a newsletter and keeps the list of readers. Every issue waits for you.', may: 'Prepare mail, and send after your yes', access: [read('Read the list of readers'), sendOut('Send mail after your yes')] },
  { id: 'file-store', name: 'File store', dept: 'Everyone', installed: true, version: '4.4', publisher: 'Steward', size: '1.0 MB', updated: '21 Dec', allowed: ['researcher', 'pm', 'designer', 'engineer', 'writer'], line: 'Keeps results and versions', about: 'Saves every result with its versions, so that nothing is lost and you can go back.', may: 'Save and read project files', access: [read('Read project files'), write('Save new versions')] },
  { id: 'translator', name: 'Translator', dept: 'Everyone', version: '2.7', publisher: 'Open Shelf', size: '3.1 MB', updated: '1 Dec', allowed: [], line: 'Puts text into other languages', about: 'Translates finished text and marks the lines a person should check.', may: 'Translate finished text', access: [read('Read finished text'), write('Save the translation')] },
])
export const installed = computed(() => plugins.filter(p => p.installed))
export const waitingPlugins = computed(() => plugins.filter(p => p.installed && p.wants))
export const plugin = (id: string) => plugins.find(p => p.id === id)
export const pluginsOf = (id: AgentId) => installed.value.filter(p => p.allowed.includes(id))
