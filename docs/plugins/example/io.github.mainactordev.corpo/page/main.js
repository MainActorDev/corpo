import { call, connect, newId, onData } from './-/corpo.js'

const page = document.querySelector('#page')

/** An element with a text or other elements in it. Texts go in as text, never as HTML. */
function make(tag, props, ...inside) {
  const e = Object.assign(document.createElement(tag), props)
  e.append(...inside)
  return e
}

async function show() {
  try {
    const { briefs } = await call('list_briefs')
    if (!briefs.length) return page.replaceChildren(make('p', { className: 'part quiet' }, 'There is no brief yet.'))
    const { brief } = await call('get_brief', { id: briefs[0].id })
    const useful = briefs.filter(b => b.mark === 'useful').length
    const button = make('button', { onclick: () => mark(brief) }, 'Useful')
    button.setAttribute('aria-pressed', String(brief.mark === 'useful'))
    const hadFocus = page.contains(document.activeElement)
    page.replaceChildren(
      make('p', { className: 'bar' }, make('span', { className: 'data', id: 'count' }, `${useful} of ${briefs.length}`), 'briefs were useful'),
      make('section', { className: 'part' }, make('h1', {}, brief.title), make('p', { className: 'quiet' }, brief.intro), button),
      make('ul', { className: 'part stories' }, ...brief.stories.map(s => make('li', {}, make('a', { href: s.address }, s.title)))),
    )
    if (hadFocus) button.focus()
  } catch (e) {
    page.replaceChildren(make('p', { className: 'part bad', role: 'alert' }, e.message))
  }
}
async function mark(brief) {
  await call('mark_brief', { requestId: newId(), id: brief.id, mark: brief.mark === 'useful' ? null : 'useful' }).catch(() => {})
  await show()
}

await connect()
onData(show)
await show()
