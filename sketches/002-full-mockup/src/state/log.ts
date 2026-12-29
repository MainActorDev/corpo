import type { AgentId, Event, Plugin } from './types'
import { computed, reactive, ref } from 'vue'
import { frozen } from '../size'

/** Seconds on the sample clock. It starts at 09:41, and 20 real seconds are one minute. */
export const seconds = ref(0)
export function now() {
  const m = 9 * 60 + 41 + Math.floor((frozen.on ? 0 : seconds.value) / 20)
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

const e = (id: number, day: number, time: string, by: Event['by'], kind: Event['kind'], text: string, more: Partial<Event> = {}): Event => ({ id, day, time, by, kind, text, ...more })

/** What happened, newest first. Day 0 is Monday, day 2 is today. */
export const events = reactive<Event[]>([
  e(22, 2, '09:38', 'engineer', 'fixed', 'Fixed the email check. The test passes', { thread: 'form' }),
  e(21, 2, '09:36', 'engineer', 'fail', 'A step failed: testing the email check', { thread: 'form', more: 'The form took "sam@company" as a full address. The Frontend Engineer fixed it 2 min later.' }),
  e(20, 2, '09:32', 'designer', 'ask', 'Asks you to pick a direction', { thread: 'design' }),
  e(19, 2, '09:20', 'engineer', 'start', 'Started: Build the signup form', { thread: 'form' }),
  e(18, 2, '09:18', 'researcher', 'stop', 'Stopped at its 10 min limit', { thread: 'examples' }),
  e(17, 2, '08:42', 'pm', 'recover', 'Went on after the restart, from the last saved step', { thread: 'brief', more: 'Step 1 of 4 was saved. Nothing was done twice.' }),
  e(16, 2, '08:41', 'server', 'restart', 'Server restarted for an update', { to: '/settings/server', more: 'Down for 40 seconds. Three agents were working and all went on.' }),
  e(15, 2, '08:07', 'pm', 'start', 'Started: Write the page brief', { thread: 'brief' }),
  e(14, 2, '08:06', 'researcher', 'start', 'Started: Collect launch post examples', { thread: 'examples' }),
  e(13, 2, '08:05', 'designer', 'start', 'Started: Design two directions', { thread: 'design' }),
  e(12, 2, '07:55', 'researcher', 'done', 'Finished the comparison', { thread: 'compare', doc: 'comparison' }),
  e(11, 1, '21:05', 'researcher', 'done', 'Finished the questions people ask', { thread: 'faq', doc: 'faq' }),
  e(10, 1, '19:30', 'engineer', 'done', 'Measured the old page', { thread: 'speed', doc: 'speed' }),
  e(9, 1, '18:32', 'you', 'you', 'Asked for a comparison, questions and a speed check', { to: '/projects/landing' }),
  e(8, 1, '15:40', 'you', 'you', 'Picked headline 3', { thread: 'headlines' }),
  e(7, 1, '15:22', 'writer', 'done', 'Wrote ten headlines', { thread: 'headlines', doc: 'headlines' }),
  e(6, 1, '10:15', 'pm', 'done', 'Planned the page sections', { thread: 'sections', doc: 'sections' }),
  e(5, 0, '14:41', 'designer', 'done', 'Fixed the logo at small sizes', { thread: 'logo', doc: 'logo' }),
  e(4, 0, '11:30', 'researcher', 'done', 'Found who the page is for', { thread: 'audience', doc: 'audience' }),
  e(3, 0, '10:58', 'you', 'you', 'Started the project Steward landing page', { to: '/projects/landing' }),
])

let next = 100
export function log(by: Event['by'], kind: Event['kind'], text: string, more: Partial<Event> = {}) {
  events.unshift(e(next++, 2, now(), by, kind, text, more))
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
  { id: 'web-search', name: 'Web search', dept: 'Research', installed: true, version: '3.2', allowed: ['researcher', 'pm', 'writer'], line: 'Finds public pages', about: 'Searches the public web and returns a short list of pages with their sources.', may: 'Search the web', access: [web('Search the public web'), read('Read the words of the search')] },
  { id: 'page-reader', name: 'Page reader', dept: 'Research', installed: true, version: '2.0', allowed: ['researcher', 'designer'], line: 'Reads a page and keeps the link', about: 'Opens a public page, takes out the text and saves the link next to it.', may: 'Read public pages', access: [web('Open public pages'), write('Save notes to the project')] },
  { id: 'paper-finder', name: 'Paper finder', dept: 'Research', version: '1.4', allowed: [], line: 'Finds studies and reports', about: 'Looks through open libraries of studies and brings back a summary with the source.', may: 'Search open libraries', access: [web('Search open libraries'), write('Save files to the project')] },
  { id: 'survey-reader', name: 'Survey reader', dept: 'Research', version: '1.1', allowed: [], line: 'Sorts answers into themes', about: 'Reads a file of survey answers and groups them by what people mean.', may: 'Read survey files you add', access: [read('Read survey files you add')] },
  { id: 'task-list', name: 'Task list', dept: 'Product', installed: true, version: '4.1', allowed: ['pm'], line: 'Plans and follows tasks', about: 'Keeps the plan of a project as tasks, with who does what and what waits.', may: 'Read and change project tasks', access: [read('Read project tasks'), write('Add and change tasks')] },
  { id: 'roadmap', name: 'Roadmap', dept: 'Product', version: '1.8', allowed: [], line: 'Shows what comes next', about: 'Draws a simple plan of the next months from your projects.', may: 'Read all projects', access: [read('Read all projects'), write('Save the plan as a file')] },
  { id: 'customer-notes', name: 'Customer notes', dept: 'Product', version: '2.3', allowed: [], line: 'Keeps what customers say', about: 'One place for calls, mails and requests, sorted by topic.', may: 'Read and add notes', access: [read('Read customer notes'), write('Add new notes')] },
  { id: 'image-maker', name: 'Image maker', dept: 'Design', installed: true, version: '2.6', allowed: ['designer'], line: 'Draws pictures and icons', about: 'Makes pictures from a short description and saves every try.', may: 'Make pictures', access: [run('Use the AI plan to draw'), write('Save pictures to the project')] },
  { id: 'page-camera', name: 'Page camera', dept: 'Design', installed: true, version: '1.9', allowed: ['designer', 'engineer'], line: 'Takes pictures of pages', about: 'Opens a page at phone, tablet and computer size and takes a picture of each.', may: 'Take pictures of pages', access: [web('Open pages you name'), write('Save pictures to the project')] },
  { id: 'contrast-check', name: 'Contrast check', dept: 'Design', version: '1.2', allowed: [], line: 'Finds text that is hard to read', about: 'Measures every text on a page and lists what is too faint or too small.', may: 'Read finished pages', access: [read('Read finished pages')] },
  { id: 'code-space', name: 'Code space', dept: 'Engineering', installed: true, version: '5.0', allowed: ['engineer'], line: 'Writes and runs code safely', about: 'A closed room on your server where code can run without touching anything else.', may: 'Write and run code in a closed room', access: [write('Change files of the project'), run('Run code in a closed room')] },
  { id: 'page-tester', name: 'Page tester', dept: 'Engineering', installed: true, version: '2.2', allowed: ['engineer'], line: 'Clicks through a page', about: 'Uses a page like a person would, and reports where it breaks.', may: 'Open and click test pages', access: [run('Open and click test pages'), read('Read the project code')] },
  { id: 'error-reports', name: 'Error reports', dept: 'Engineering', version: '3.0', allowed: [], line: 'Collects what went wrong', about: 'Gathers errors from your live pages and groups the ones with the same cause.', may: 'Read errors of live pages', access: [read('Read errors of live pages')] },
  { id: 'server-watch', name: 'Server watch', dept: 'Engineering', version: '1.5', allowed: [], line: 'Tells you when a page is down', about: 'Checks your pages every minute and writes to the project when one does not answer.', may: 'Check your pages', access: [web('Open your own pages'), sendOut('Send you a message')] },
  { id: 'page-analytics', name: 'Page analytics', dept: 'Marketing', installed: true, version: '2.0', allowed: ['writer', 'pm'], line: 'Counts visits and signups', about: 'Shows how many people visit a page and how many sign up. It keeps no names.', may: 'Read visit numbers', access: [read('Read visit numbers')], wants: { version: '2.1', why: 'The update can mail a report every Monday.', access: [read('Read your email address'), sendOut('Send email to you')] } },
  { id: 'video-cutter', name: 'Video cutter', dept: 'Marketing', version: '1.6', allowed: [], line: 'Cuts and joins clips', about: 'Cuts long recordings into short clips, joins them and changes the size for each channel.', may: 'Cut videos in the project', access: [read('Read videos in the project'), write('Save new clips to the project'), run('Use up to 2 GB of space')] },
  { id: 'captions', name: 'Captions', dept: 'Marketing', version: '2.1', allowed: [], line: 'Writes the words under a video', about: 'Listens to a clip and writes captions with the right timing.', may: 'Read clips and add captions', access: [read('Read clips in the project'), write('Add caption files')] },
  { id: 'newsletter', name: 'Newsletter', dept: 'Marketing', version: '3.3', allowed: [], line: 'Prepares and sends mail', about: 'Lays out a newsletter and keeps the list of readers. Every issue waits for you.', may: 'Prepare mail, and send after your yes', access: [read('Read the list of readers'), sendOut('Send mail after your yes')] },
  { id: 'file-store', name: 'File store', dept: 'Everyone', installed: true, version: '4.4', allowed: ['researcher', 'pm', 'designer', 'engineer', 'writer'], line: 'Keeps results and versions', about: 'Saves every result with its versions, so that nothing is lost and you can go back.', may: 'Save and read project files', access: [read('Read project files'), write('Save new versions')] },
  { id: 'translator', name: 'Translator', dept: 'Everyone', version: '2.7', allowed: [], line: 'Puts text into other languages', about: 'Translates finished text and marks the lines a person should check.', may: 'Translate finished text', access: [read('Read finished text'), write('Save the translation')] },
])
export const installed = computed(() => plugins.filter(p => p.installed))
export const waitingPlugins = computed(() => plugins.filter(p => p.installed && p.wants))
export const plugin = (id: string) => plugins.find(p => p.id === id)
export const pluginsOf = (id: AgentId) => installed.value.filter(p => p.allowed.includes(id))
