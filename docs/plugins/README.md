# How to make a plugin

A plugin is a folder. It can bring a page, skills for agents, and a schedule that it suggests. Start with a copy of [`example/`](example/): it is small, whole, and a test installs and uses it.

```
my-plugin/
  plugin.json
  skills/<name>/SKILL.md
  io.github.mainactordev.corpo/page/main.js
  io.github.mainactordev.corpo/page/main.css
```

The folder has the name of the plugin. Names of files have only the letters a to z, digits, dots, dashes and underscores. A plugin has at most 200 files, 1 MB for each file and 5 MB for all.

## plugin.json

The file has the open format Agent Plugins 1.1.0. What only Corpo knows stands in `extensions`, below `io.github.mainactordev.corpo`.

| Field | What it is |
|---|---|
| `$schema` | Always `https://agent-plugins.org/schemas/1.1.0/plugin.schema.json` |
| `name` | The id: small letters, digits and single dashes |
| `displayName`, `description`, `version` | What the owner reads in the list |

| Field for Corpo | What it is |
|---|---|
| `publisher` | Who made it. Corpo shows it as "says it is from", because nobody checks it |
| `page` | `title`, `script` and `styles`, with names of files in the folder `page` |
| `data` | What the page may ask for, see below |
| `needs` | Other plugins that it needs: `id` and `reason` |
| `schedule` | What you suggest: `title`, `instructions`, `time`, `days` (Monday is 1), `minutes`, `dollars`. The owner saves it, or not |
| `services`, `programs` | The owner sees them, but Corpo cannot give them yet |

A field that Corpo does not know in its own part makes the plugin damaged, so a typing mistake is found.

Corpo never runs programs, servers (`mcp.json`) or hooks (`hooks.json`) of a plugin. It tells the owner that they are there.

## What a page may ask for

The owner reads this list before the install. Ask only for what you use. An update that asks for more shows that first.

| In `data` | Tools |
|---|---|
| `briefs.read` | `list_briefs({ projectId?, after?, limit? })`, `get_brief({ id })` |
| `briefs.mark` | `mark_brief({ requestId, id, mark })`, `mark_story({ requestId, id, nr, mark })` |
| `schedules.read` | `my_schedules()`: those of agents that use a skill of your plugin |

`mark` is `useful` or `not useful` for a brief, `more` or `less` for a story, and `null` takes it back. A page can ask 30 times in 10 seconds.

## The page

Corpo writes the HTML. It has one empty `<div id="page">`, loads your styles, and runs your script as a module. Talk to Corpo with its small module:

```js
import { call, connect, newId, onData, onTheme, open } from './-/corpo.js'

const corpo = await connect()                        // theme, locale, timeZone, tools
const { briefs } = await call('list_briefs')         // fails with a CorpoError: message and code
await call('mark_brief', { requestId: newId(), id: briefs[0].id, mark: 'useful' })
onData(() => {})                                     // something changed, so ask again
onTheme(theme => {})                                 // "light" or "dark", the colours follow by themselves
button.onclick = () => open('https://example.com/')  // only after a click of the owner
```

- Always call `connect()`. It also answers the question of Corpo whether the page still works.
- A normal `<a href>` to a web address works too. Corpo opens an address at once when Corpo gave it to your page. For any other one it shows the whole address and asks the owner.
- `corpo:plugin`, `corpo:thread/<id>` and `corpo:schedule/<project>/<id>` lead to places in Corpo.
- Escape leads the owner out of your page. Call `preventDefault()` when you use the key yourself.
- Texts of a brief come from strangers. Show them as text.

## What the lock forbids

Your page is locked in, so that an owner can try it without fear. These do not work:

- **The network.** No `fetch`, no pictures or fonts from other places. Put the files into the folder `page`.
- **HTML as text.** No `innerHTML`, no `eval`, no script in an attribute. Use `createElement` and `textContent`.
- **Some elements.** No `<link>`, `<iframe>`, `<object>` or `<embed>`, and no form that is sent.
- **Storage.** No cookies and no `localStorage`. The page starts new each time.
- **Leaving.** A page that opens another page in its place is closed. So is one that sends over 200 messages in a second, takes the keyboard without a click, or stops answering.

The lock was tried in Chrome and in the engine of Safari. In Firefox no page of a plugin opens yet.

Nobody has tried Vue or React here. Libraries that build HTML as text will not work.

## The look

The guide `-/guide.css` is there by itself. It styles the plain elements, and the page looks like Corpo in light and dark.

| For | Write |
|---|---|
| Buttons | `<button>`, `class="main"` for the one that matters most, `class="plain"` for a quiet one, `aria-pressed="true"` for one that is on |
| Fields | `<input>`, `<select>`, `<textarea>` |
| Places | `bar`, `part`, `card`, `inset` |
| Tables | `<table class="rows">`, `num` for a column of numbers |
| Words | `quiet`, `small`, `read` for long texts, `data` for numbers and codes, `ok`, `bad`, `ask` |
| Colours | `hsl(var(--foreground))`, and `--background`, `--muted-foreground`, `--border`, `--accent`, `--primary`, `--ring` |

## Before you give it away

1. Try it as the owner does. Open Plugins in Corpo, press "Add a plugin", and choose the folder. Nothing is installed yet: read the page from the top, and open the text of each skill. Then install it.
2. Look at the page of your plugin on a phone and on a laptop, in light and dark, and use it with the keyboard alone.
3. Look at the page with nothing to show, and with very long texts.
4. Pack the folder itself in the normal way of your system: "Compress" on a Mac, "Compress to ZIP file" on Windows, `zip -r my-plugin.zip my-plugin` on Linux. `plugin.json` is then in the one folder of the .zip file, or at its top. Both work. Add this file to Corpo once too, because it is what others get.
5. Give each change a higher `version`, such as 1.0.1 after 1.0.0. Keep `name` as it is. With another name it is another plugin, and nobody gets it as an update.

To bring a newer version, open the plugin in Corpo, and choose "Add a newer version" in its menu.

### What is refused most often

Corpo names the file and the reason. Nothing of a refused plugin stays.

| Refused | Do this |
|---|---|
| A hidden file or folder, such as `.git` or `.env` | Make a copy of the folder without it. What a Mac or Windows adds by itself, such as `.DS_Store`, is left out without a word |
| `node_modules`, or more than 200 files | Put only the built files into the folder `page` |
| A file above 1 MB, or more than 5 MB together | Make pictures and fonts smaller |
| A space or a letter such as `é` in the name of a file | Use a to z, digits, dots, dashes and underscores |
| HTML in the folder `page` | Corpo writes the HTML. Make the elements in your script |
| A link to another file | Put the file itself there |
| A field that Corpo does not know in its own part | Look for a typing mistake |
| A name of a plugin that Corpo brings | Choose another `name` |

A skill that cannot be read does not stop the plugin. It is left out, and the page says why.

### What the owner sees

- "Nobody checked this plugin" stands above the button, for every plugin from a file.
- The whole text of each skill can be read before the install. If the owner has a skill with the same name, your text replaces it only after a yes of its own. So give your skills names that are not taken easily.
- A plugin waits for 7 days. After that it is thrown away, and can be added again.

### Only for plugins that Corpo brings

The folder `plugins/` of Corpo is for its own plugins. After each change there, run `node scripts/catalogue.ts` in the folder of Corpo. It says what is wrong, or writes the version and the checksum into the list. Your own plugin does not need this.
