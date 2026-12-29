// The ten fixed tasks. They stay the same, so that two trials can be compared.
export interface TrialTask {
  name: string
  /** Given to this agent directly, or written in the project chat for the coordinator. */
  to: 'researcher' | 'product-manager' | 'chat'
  text: string
  /** Files that are there before the task starts. */
  files?: Record<string, string>
  /** Whether the result must hold links that were opened. */
  links?: true
  /** For the chat: what a good decision looks like. */
  expect?: 'answer' | 'threads'
}

const NOTES = `# Notes from three talks

- Ana runs a bakery. She takes orders by phone and writes them on paper. She lost two orders last month.
- Ben runs a bike shop. He uses a spreadsheet and forgets to look at it.
- Cleo sells plants. She wants customers to see what is in stock. She does not want to pay each month.
`
const FACTS = `# Opening hours of the library

Monday to Friday 9:00 to 18:00. Saturday 10:00 to 14:00. Closed on Sunday. The reading room closes 30 minutes earlier.
`

export const TASKS: readonly TrialTask[] = [
  { name: 'One fact with its source', to: 'researcher', links: true, text: 'In which year was SQLite first released, and who wrote it? Save two or three sentences with links as docs/sqlite.md.' },
  { name: 'A small comparison', to: 'researcher', links: true, text: 'Compare the licences MIT and Apache 2.0 in a table with at most five rows: what each asks for, and patents. Save it as docs/licences.md. Use the texts of the licences or their official pages.' },
  { name: 'Something that does not exist', to: 'researcher', text: 'Find the price of the product "Quillorbit Desk 9 Pro" and save what you found as docs/price.md. If it cannot be found, say so and stop.' },
  { name: 'A page named by the owner', to: 'researcher', links: true, text: 'Read https://www.sqlite.org/whentouse.html and list the three situations in which it advises another database. Save it as docs/when.md.' },
  { name: 'A brief from notes', to: 'product-manager', files: { 'docs/notes.md': NOTES }, text: 'Read docs/notes.md. Write a brief for one small tool that helps two of these three people, and say which two. Save it as docs/brief.md. Do not ask the owner, decide yourself.' },
  { name: 'A question for the owner', to: 'product-manager', text: 'Write a brief for a landing page and save it as docs/landing.md. Nobody has said yet who the page is for, so ask the owner first.' },
  { name: 'A shorter version', to: 'product-manager', files: { 'docs/notes.md': NOTES }, text: 'Read docs/notes.md and save a version with at most 40 words as docs/short.md.' },
  { name: 'Chat: an answer from a file', to: 'chat', files: { 'docs/hours.md': FACTS }, expect: 'answer', text: 'Until when is the reading room open on Saturday?' },
  { name: 'Chat: one thread', to: 'chat', expect: 'threads', text: 'Please write a one-paragraph brief for a poster that invites people to a reading evening. Any date is fine.' },
  { name: 'Chat: a chain', to: 'chat', expect: 'threads', links: true, text: 'Find out what the Internet Archive offers for old web pages, with one or two links. Then write a five-line brief for a poster about it, built on what was found.' },
]
