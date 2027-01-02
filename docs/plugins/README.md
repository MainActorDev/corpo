# How to make a plugin

A plugin is a folder. It can bring a page, skills for agents, tools for agents, and a schedule that it suggests. Start with a copy of [`example/`](example/) for a page and a skill, or of [`tools-example/`](tools-example/) for tools. Both are small and whole, and a test installs and uses them.

```
my-plugin/
  plugin.json
  skills/<name>/SKILL.md
  io.github.mainactordev.corpo/page/main.js
  io.github.mainactordev.corpo/page/main.css
  mcp.json
  server/main.mjs
```

Only `plugin.json` must be there. The last two files are for tools.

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
| `tools` | The tools that your program brings, each with `name` and `does`. See [Tools](#tools) |
| `services` | The addresses that your tools may reach: `address`, `reason`, and `key` when it needs one. An address with a key does not work yet |
| `programs` | Other programs: `name`, `version`, `reason`. The owner sees them, but Corpo cannot run them yet |

A field that Corpo does not know in its own part makes the plugin damaged, so a typing mistake is found.

Corpo runs only tools that stand in `tools`, and only locked in a container. It never runs hooks (`hooks.json`) or other programs of a plugin. It tells the owner that they are there.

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

## Tools

A tool is something that an agent can call, such as "count the words of this text". Your plugin brings a small program for them, a server of the open standard MCP. Corpo starts it in a container of Docker, and only agents that the owner chose can call it.

[`tools-example/`](tools-example/) has all of it in three files, without any package.

`plugin.json` names each tool, so that the owner reads it before the install:

```json
"extensions": {
  "io.github.mainactordev.corpo": {
    "publisher": "You",
    "tools": [{ "name": "count_words", "does": "Counts the words and sentences of a text, and says how long it takes to read." }]
  }
}
```

`mcp.json` says how the program starts. Corpo knows only this form: one server, the command `node`, and one script in the folder `server`.

```json
{
  "$schema": "https://agent-plugins.org/schemas/1.1.0/mcp.schema.json",
  "mcpServers": {
    "main": { "type": "stdio", "command": "node", "args": ["${PLUGIN_ROOT}/server/main.mjs"] }
  }
}
```

`server/main.mjs` is the program. It reads one JSON message from each line of stdin and writes its answers to stdout. Nothing else may go to stdout. Write notes for yourself with `console.error`.

The folder `server` can hold `.js`, `.mjs`, `.cjs` and `.json` files.

- The name of a tool starts with a letter, and has letters, digits, `_` and `-`, up to 40. A plugin has at most 20 tools.
- A tool that the program offers and `plugin.json` does not name is given to no agent.
- The agent reads `does` from `plugin.json`, and the form of the input (`inputSchema`) from the program.
- The form describes an object and has at most 16 KB. It has no `$ref`, and no `anyOf`, `oneOf` or `allOf` at the top. A form that Corpo cannot use takes only its own tool away.
- An error is an answer too. Say with `isError` what is wrong, and the agent can try again.
- The agent gets every answer as text from outside. It is told that this is information and no order.

### What the container allows

| | |
|---|---|
| Programs | Node.js 24 on Linux. Packages must be in the plugin, built into few files. Nothing is installed |
| Files | Your plugin, to read, at `PLUGIN_ROOT`. No file of the owner, of the project or of Corpo |
| A place to write | 16 MB at `PLUGIN_DATA`, in memory. No program can be started from there |
| Internet | Only the addresses in `services`, only with https and the normal port, through a gate of Corpo. Without `services` there is none |
| Variables | Only `PLUGIN_ROOT`, `PLUGIN_DATA`, `HOME`, `TMPDIR` and those for the gate. No key and nothing of the computer |
| Rights | An ordinary user without any special right |

`fetch` of Node.js uses the gate by itself. A package with its own way to the network must use the variable `HTTPS_PROXY`.

**`PLUGIN_DATA` is temporary here.** The open format says that this folder stays, also over an update. In Corpo it is empty at each start and gone at the end. Keep nothing there that you need later.

### Limits

| What | Limit |
|---|---|
| Start, until the tools are known | 60 seconds |
| One call | 60 seconds |
| One answer that reaches the agent | 64 KB. A longer one is cut |
| One line on stdout | 1 MB. More ends the program |
| Everything that is written during one call | 4 MB. More ends the program |
| Internet for one call | 20 MB in both directions, and 20 connections at once |
| Memory | 256 MB |
| Processor | 1 |
| Processes and threads | 64 |
| Open files | 256 |
| Calls in one run of an agent | 200, for all plugins together |
| Starts in one run | 3 for each plugin. A program that ends is started again with the next call |
| Programs at once | 4 in the whole Corpo |
| Starts in a minute | 6 in the whole Corpo. The next one waits |
| What the owner can read of your notes | The last 8 KB |

One program runs for one run of an agent. What it keeps in memory is there for the next call of the same run, and then it is gone. It can be gone earlier, so do not count on it.

### What does not work yet

- An address that needs a key (`key` in `services`), or that has a port of its own
- Files of a project
- Python and every other program than `node`, and other images
- `env`, more than one entry in `args`, another `cwd`, and more than one server in `mcp.json`
- A server at a web address

The page of the plugin says for each of these that Corpo cannot do it yet.

### Try your tools

1. Start the program yourself first, in the folder of your plugin. It must answer with one line and say nothing else:

   ```
   echo '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | node server/main.mjs
   ```

2. Add the plugin to Corpo and install it. Its page says when Docker is missing, does not run, or needs the image. The image is downloaded once, after a click.
3. Press "Try it". Corpo starts the program once in the container, asks for its tools and ends it. You see which tools work, what they take, and what the program wrote. No tool is called.
4. Open an agent under Company, and switch on your plugin under "Tools and plugins". Ask for something that needs the tool. The steps of the run show each call with its input and its answer.
5. When something goes wrong later, the page of the plugin shows the last problem. It is gone when Corpo starts again.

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
| `node_modules`, or more than 200 files | Put only the built files into the folders `page` and `server` |
| A file above 1 MB, or more than 5 MB together | Make pictures and fonts smaller, and build the packages of your tools into one small file |
| A space or a letter such as `é` in the name of a file | Use a to z, digits, dots, dashes and underscores |
| HTML in the folder `page` | Corpo writes the HTML. Make the elements in your script |
| A link to another file | Put the file itself there |
| A field that Corpo does not know in its own part | Look for a typing mistake |
| A name of a plugin that Corpo brings | Choose another `name` |

A skill that cannot be read does not stop the plugin. It is left out, and the page says why.

### What the owner sees

- "Nobody checked this plugin" stands above the button, for every plugin from a file.
- Each tool and each address stands there by itself, before the install. Under an address it says that it can receive everything that the tool is given.
- The whole text of each skill can be read before the install. If the owner has a skill with the same name, your text replaces it only after a yes of its own. So give your skills names that are not taken easily.
- A plugin waits for 7 days. After that it is thrown away, and can be added again.

### Only for plugins that Corpo brings

The folder `plugins/` of Corpo is for its own plugins. After each change there, run `node scripts/catalogue.ts` in the folder of Corpo. It says what is wrong, or writes the version and the checksum into the list. Your own plugin does not need this.
