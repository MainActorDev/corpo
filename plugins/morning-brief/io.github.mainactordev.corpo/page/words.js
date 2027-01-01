// How days, times and marks read. The same words as in the rest of Corpo.

const MIN = 60_000
let locale = 'en-GB'
let timeZone = 'UTC'
/** @param {{ locale: string, timeZone: string }} corpo */
export function speakAs(corpo) { ({ locale, timeZone } = corpo) }

/** @param {Intl.DateTimeFormatOptions} options @param {number} at */
const format = (options, at) => new Intl.DateTimeFormat(locale, { timeZone, ...options }).format(at)
/** Such as 2027-01-02, to compare. @param {number} at */
export const dayKey = at => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at)
export const isToday = at => at !== null && dayKey(at) === dayKey(Date.now())
/** Saturday 2 January */
export const longDay = at => format({ weekday: 'long', day: 'numeric', month: 'long' }, at)
/** Sat, 2 Jan */
export const shortDay = at => format({ weekday: 'short', day: 'numeric', month: 'short' }, at)
export const timeOf = at => format({ hour: '2-digit', minute: '2-digit' }, at)
/** "today 06:00" or "Sun, 3 Jan 06:00" */
export const when = at => `${isToday(at) ? 'today' : shortDay(at)} ${timeOf(at)}`
/** "2 h 10 min" */
export function hoursWord(ms) {
  const min = Math.max(1, Math.round(ms / MIN))
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`
}
/** A start is checked once a minute, so a few minutes say nothing. After that Corpo was not running: nothing else makes a start late. */
export const lateWord = ms => ms !== null && ms >= 5 * MIN ? `Started ${hoursWord(ms)} late, because Corpo was not running` : ''

export const BRIEF_MARKS = [['useful', 'Useful', 'thumbs-up'], ['not useful', 'Not useful', 'thumbs-down']]
export const STORY_MARKS = [['more', 'More like this', 'plus'], ['less', 'Less of this', 'minus']]
export const markWord = mark => mark === 'useful' ? 'Useful' : mark === 'not useful' ? 'Not useful' : 'No mark'
export const storiesWord = n => n === 0 ? 'No stories' : n === 1 ? '1 story' : `${n} stories`
/** 350 words are 2 minutes. */
export function minutesToRead(brief) {
  const text = [brief.title, brief.intro, ...brief.stories.flatMap(s => [s.title, s.text, s.why])].join(' ')
  return Math.max(1, Math.round(text.split(/\s+/).filter(Boolean).length / 175))
}
/** Only an address of the web becomes a link. What else may stand there comes from strangers. @param {string} address */
export function siteOf(address) {
  try {
    const u = new URL(address)
    return u.protocol === 'https:' || u.protocol === 'http:' ? { href: u.href, site: u.host.replace(/^www\./, '') } : null
  } catch { return null }
}
