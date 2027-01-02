# Step 2: morning brief

- Status: **r1, approved by the owner on 2027-01-01** ("yes"), with the 12 sources and the package `@xmldom/xmldom`. Stage 1 is merged, and so is stage 2, without pages. Stage 3 changed after the two sketches: **section 10 is r2, approved by the owner on 2027-01-01** ("yes"), and it counts where it differs from the sections before it. A second real brief, after the fixes: 3 stories, all news, every source read, $0.21, 4 and a half minutes. The first real brief came on 2027-01-01 with GLM-5.4: 4 stories, 344 words, $0.21, 4 and a half minutes, no invented claim found. Three things were fixed after it: a feed that came packed was refused, test versions of Codex filled a third of the list, and opinions came before news. All 12 feeds were read with the code of Corpo on 2027-01-01. Found there: the feed of Codex holds only its newest 10 releases, and these are all test versions, so a real release can be missing. For stage 3: a long list of sources stands in a field of one line, which is hard to read.
- Source: `plans/roadmap.md` step 2; brainstorm B3, B4, B7, B17 and its section 3 "The morning brief, played through"
- Code read at `8558b65`; numbers from the owner's database, read only, on 2027-01-01
- Topics, language, time and length: accepted by the owner on 2027-01-01 ("yes")

## 1. Goal

Every morning at 06:00 in Jakarta, without anybody asking, a short brief about the owner's topics is ready in Corpo.

**Done when** seven briefs in a row arrived without help and the owner marked each one "useful". A day on which the Mac was off does not count and does not break the row. A failed or a not useful brief starts the count again.

## 2. The first brief

| Setting | Value |
|---|---|
| Topics | AI agents and coding tools; iOS and Swift development |
| Language | English |
| Time | 06:00, Asia/Jakarta, every day |
| Length | At most 5 stories, 2 minutes to read (about 350 words) |
| Quiet day | Fewer stories, or "Nothing important today". Never filled up |

### Sources, for the owner to check

All answered with a readable feed on 2027-01-01.

| Topic | Sources |
|---|---|
| iOS and Swift | Swift.org; Apple Developer News; Apple Developer Releases; iOS Dev Weekly; SwiftLee; Swift by Sundell |
| AI agents and coding tools | Simon Willison; OpenAI news; GitHub Changelog; Claude Code releases; Codex releases; Latent Space |

- **No feed:** Anthropic's news page. Claude Code releases cover a part of it.
- **Left out:** the Hacker News feed service, which failed in both tries; Hacking with Swift and Donny Wals, with nothing new since early summer. The owner can add any feed.
- Web search stays possible for the background of a story, with a small allowance. It is not the source of the list, because it finds other things every day.

## 3. What is there today

| Fact | Where | What follows |
|---|---|---|
| Nothing starts work by time. A check runs every minute | `engine/engine.ts` (`SWEEP_MS`), `engine/sweep.ts` | The clock fits into that check |
| A task can be made without the Coordinator | `engine/threads.ts` (`openThreads`) | A schedule starts one agent directly: cheaper, and the same every day |
| The page reader refuses the usual types of feeds (`application/rss+xml`, `atom+xml`, `xml`) | `plugins/web/fetch.ts` (`kindOf`) | Feeds need an own reader. The checks of the address stay the same |
| Plugins are a list in the code. There is one, and no page lists them | `server.ts`, `plugins/plugin.ts` | Reading a plugin from a folder is new |
| Skills with settings exist | step 1 | The brief is a skill with settings, and not a new kind of form |
| The time zone is UTC | setting `limits` | The schedule gets a time zone of its own. The time zone of the spending day does not change by itself |
| The limit of a day is $500 in the owner's Corpo, the normal one is $5 | setting `limits` | The brief has its own limit, and the page shows both. The owner decides about the day |
| The Researcher's 3 tasks cost $1.80 together | `spend` | The brief must be far cheaper: code collects, the model only chooses and writes |
| No Home page. The start page leads to questions or projects | `web/src/views/StartView.vue` | The brief needs a place |

## 4. How it works

### The clock

- A schedule belongs to a project: agent, instructions, time, days, time zone, own limits, on or off. It is part of the core and not of a plugin.
- It makes a normal task, so thread, limits, backup model, questions and history work as for all other work.
- **Once for each day:** the day is saved together with the task in one step. A restart or two checks at once cannot start it twice.
- **Late:** when Corpo was not running at the time, it starts once when it is back, and the brief says how late it is. Only for the same day; missed days are not made up.
- **Never two at once:** when the last one still works or waits for an answer, the new one is left out, and the page says so.
- **Pauses by itself** after three failures in a row, and says so under Needs you.
- **Summer time:** a time that does not exist moves to the next one that does; a time that comes twice runs once.
- **Run now** to try it. It does not use up the day.
- **Limit:** $0.50 for each brief, and 10 minutes. Before switching on, the page shows the highest cost for a month ($15) and, after the first runs, the expected one from the real average.

### Collecting

- Code reads all feeds at the same time and gives the agent one list: title, date, source, address, and a short text. Entries of the last 7 days that no earlier brief was offered, at most 60. (Changed on 2027-01-01 from "newer than the last brief": some feeds give only a day, so late entries would be lost.)
- Code remembers what was offered, also what the agent did not choose. The titles of the last 14 days go to the agent too, so that the same story from another site does not come back.
- A source that fails is named at the end of the brief. When all fail, the run counts as failed and no brief is written.
- The agent opens at most 8 pages that it wants to use.
- Everything from a feed is untrusted text, as a page of the web is today.

### Writing and showing

- The agent hands in the brief as data, with a tool: for each story title, address, source, two or three sentences, and why it matters. Code refuses an address that was not in the list or on a page that the agent read, so a link cannot be invented.
- Corpo draws it from that data. The agent and the plugin never bring HTML of their own. Own displays for plugins (MCP Apps) come when a second plugin needs one.
- A Markdown file is saved as well, so that the brief can be used elsewhere.
- **Feedback:** "useful" or "not useful" for the brief; "more like this" and "less of this" for a story. The last 30 answers go to the agent with the next brief.

### The plugin standard, as small as this needs

- A plugin is a folder in the open **Agent Plugins 1.1.0** format: `plugin.json`, and `skills/`. Our own parts stand under `extensions` with our own name: the tools it needs, and a suggested schedule, which is off until the owner switches it on.
- The format allows a client to ignore parts that it does not support. Corpo reads skills and our part. MCP servers and hooks are **not** run; the page says so. They come with the step that needs them.
- **The catalogue** is a folder in this repository, with a fixed version and a checksum for each plugin. No internet shop, no upload.
- "Morning brief" is the first plugin in it. Installing gives no agent anything; the owner picks the agent, as today.
- The feed reader is a tool of Corpo's own code, like web search. A plugin from a folder brings no code that runs.

### Speed

Measured, not changed: time from the planned minute to the start, time for each part, and waiting time in the queue while other work runs. One test with 20 tasks in 4 projects against stand-in services shows when a brief would be late. Fair turns between projects are built in this step only if that test shows more than 10 minutes. Measured on 2027-01-01 with stand-ins: the brief waits 2.6 lengths of a task when it comes due in the middle of the 20 tasks, and 4.4 when it comes due near their start. A real task took 3.7 minutes on average (17 tasks), so that is about 10 and 16 minutes. 20 tasks at 06:00 have never happened in the owner's Corpo, so fair turns wait until they are needed. The owner agreed on 2027-01-01.

## 5. Screens

| Screen | Source | This step |
|---|---|---|
| Home | approved | The brief of today on top, then Needs you, live runs and finished work. The strip with four numbers and the Activity page wait for step 4 |
| Plugins | approved | Built early, on 2027-01-01, because News feeds could not be found. The list, without search and departments, because there are only a few |
| Plugin page | exists | Install, version, what it needs, and what Corpo does not run |
| The brief, older briefs, and the schedule | **not approved yet** | Two sketches, the owner picks one |

What an agent has is changed only on the page of the agent. The settings of the brief are the settings of its skill, so they stand there. The schedule is on the page of its project.

## 6. Stages

Each is one pull request, with all checks green and the owner's yes before the merge.

| # | Stage | Contains | Done when |
|---|---|---|---|
| 1 | Feeds and brief by hand | Feed reader, the list without old stories, the tool for the brief, feedback in the database | A message in the chat makes a correct brief with a real model. Invented links are refused. A broken, huge or hostile feed stops nothing |
| 2 | Clock | Schedules, late start, pause, limits, forecast, run now | Starts once for each day, also with a kill at any point, a sleeping Mac, and a change of summer time |
| 3 | Plugin and pages | Two sketches first; then folder format, catalogue, install, Home, brief, feedback | A new Corpo gets the brief only by clicks. A wrong checksum is refused |
| 4 | Proof | Seven days, no new features | Section 1. The report shows time, cost, sources that failed and the owner's marks for each day |

Stage 1 comes first because it shows after one day whether the briefs are any good. If they are not, the clock has nothing to start.

## 7. What the owner does

| What | When |
|---|---|
| Approve this plan, the sources, and one new package that reads XML: `@xmldom/xmldom` 0.9.12 (MIT licence, no dependencies of its own) | now |
| Check the limit of $500 for a day | before stage 2 |
| Pick one of two sketches | stage 3 |
| Read the brief and mark it, each day | stage 4 |
| Keep the Mac on and Corpo running at 06:00 | stage 4 |
| Add a second AI provider with credit. Without it a brief fails when z.ai does | best before stage 4 |

**Real AI calls:** a few in stage 1 and 2 as tests in the owner's Corpo, and one brief a day in stage 4. Expected cost for a brief: $0.05 to $0.20. That is an estimate until the first real run.

## 8. Risks

| Risk | Answer |
|---|---|
| The briefs are correct but boring | Stage 1 is tried on real days before more is built. Feedback changes the next one |
| A feed carries hostile instructions | Untrusted text; the agent of the brief has only the tools for feeds, pages and the brief |
| The Mac sleeps or Corpo is not started | Late start, and the page says so. Solved for good in step 4 |
| Apple or others change a feed | The source is named as failed, the rest goes on |
| The rules of the z.ai Coding Plan do not allow this kind of use without an agreement | Known from the brainstorm. A schedule makes the use regular, so a normal paid account should at least be the backup |
| The plugin format is wrong at first | Only our own plugin uses it, so it may still change |

## 9. Left out

Messages to the phone (step 4), a public shop (step 7), more than one brief, sound, pictures, and Activity.

## 10. Change r2: plugins have pages and tools of their own (approved)

The owner on 2027-01-01: design A is fine, but Home would become a mess. "Home is for corpo. But the plugin can create a submenu under the plugin menu". "The UI comes with the plugin and with the Corpo rules/guides. The plugin can be added by anyone", like WordPress.

### What changes

| Before | Now |
|---|---|
| The brief stands on top of Home | Home holds only Corpo's own: Needs you, live runs, finished work. A brief is there one ordinary line of finished work |
| Corpo draws the brief | The plugin "Morning brief" brings its page. It looks as in design A: the whole brief, its marks, a bar to older ones |
| Plugins is one list | Plugins has a submenu: "All plugins", then each installed plugin that has a page |
| Only plugins from our folder | Anyone can make one. The owner installs it from a folder or a .zip file |

Schedules stay a part of Corpo, as a tab of the project (design A). There are no widgets on Home.

**Home is a dashboard (owner, 2027-01-01).** The first Home, three sections in a list, was turned down: "It should be a 'dashboard' to oversee everything in corpo. Show cards, tables, and so on". Of the two sketches in `sketches/006-dashboard` he picked **A, "Overview"**: number cards, what needs him, spending of 14 days, live runs, agents, projects, coming up, finished work and problems. Three rules for the build that differ from the sketch or complete it:

- Days are counted in the time zone of the limits, because the spending is stored by it. Times of the day are shown in the time zone of the browser, as on every other page. Where the two differ, the page says when a day starts.
- A turn of the Coordinator takes a place, so it counts in "Working now" and stands under Live runs. It is never counted as a finished task.
- The page counts everything again at most once every two seconds while agents work.

### The page of a plugin

- A plugin may bring a folder `page/` with JavaScript, CSS, fonts and pictures. **Corpo writes the HTML**, because a fixed `<link>` in it is a way out that WebKit does not close. Corpo shows the page in its own shell, so menu, title and sign-in are always Corpo's.
- **It runs locked in.** WordPress gives a plugin full access to everything; Corpo does not. The page runs in a sandboxed frame from the separate address that pages of the Designer use today. It has no access to the session, the keys, the rest of Corpo or the internet.
- **It asks Corpo for data** by messages. Corpo answers only what the plugin declared and the owner saw at the install, such as "read the briefs" and "mark a brief". Everything else is refused on the server too.
- **Links** open through Corpo, only http and https, after a click.
- **A broken page** shows an error in its own place. In Chrome the rest of Corpo goes on, also when the page never ends a loop. In WebKit, the engine of Safari, such a page freezes the tab. Corpo remembers that and does not open the plugin by itself the next time.
- **No code of a plugin runs inside the server of Corpo.** The feed reader stays a tool of Corpo.

### The tools of a plugin

- The format covers skills, a page and tools from the start, so that it does not change when tools come.
- Tools are an MCP server that the plugin brings. It runs as a program of its own, locked in: no files of Corpo or the owner, no keys, and only the internet addresses that the owner allowed at the install.
- An agent gets them only when the owner gives it the plugin, as today.
- **Tried before it is built:** how well a strange program can be locked in on a Mac and on Linux. When it is not safe enough, plugins from strangers get no tools, and the owner is told.
- **The guide:** a stylesheet with Corpo's colours, type and controls in light and dark, one example plugin, and a short document with the rules. Corpo can enforce the lock and the permissions, but not good taste.

### What a plugin needs from outside

Approved by the owner on 2027-01-01. A plugin never installs anything on the computer by itself.

| It needs | What happens |
|---|---|
| Code libraries | The author packs them into the plugin, at fixed versions. The install downloads nothing and runs no scripts |
| Another plugin | Corpo checks for it and shows what is missing, with a link |
| An outside service or account | The plugin names the address and the key. The owner allows the address and enters the key in Corpo |
| A program, such as a video converter or Python, or any tool made by other people | The plugin names it with a version. It runs in a container, apart from the computer and from other plugins |

- A container app is required only for plugins of the last row. Without one, Corpo says so and everything else works.
- **Tools from other people always run in a container** (owner, 2027-01-01, after the trial). Only tools that the owner or Corpo made may use the Node.js that Corpo runs on, locked in.
- An update that asks for new access shows it, and waits for the owner's yes.
- Known price: plugins are bigger, and a fix in a library comes only with an update from the author.
- The lock was tried on 2027-01-01, with and without a container. The results stand below.

### What the two trials showed (2027-01-01)

Made with decoy files and keys on the owner's Mac (macOS 27.3). The stand-in for Corpo had its real rules for the browser, but it was not Corpo itself, so the same hostile page becomes a test of Corpo.

**Pages.** 84 ways out were tried. With the full lock none arrived in Chrome 159 and in WebKit; without it 71 and 72 did. Firefox is not tried yet. The lock needs all of these together:

- a sandboxed frame with scripts only, never with an origin of its own; a path for each plugin on the separate address; the app lets its frames go nowhere else;
- a strict policy with trusted types, a list of allowed connections, and a short text before each script that takes WebRTC and `<link>` away. What Corpo uses for pages of the Designer is not enough for pages with scripts;
- a private channel for the first document only. The frame is removed when it loads a second time, sends too many messages, or takes the keyboard away again and again. No page of a plugin stands beside a text field of Corpo;
- messages in the form of the open standard MCP Apps, a small part of it. Corpo does not claim the whole standard, because that asks for an origin of its own.

Until Firefox is tried, no page of a plugin opens there, and Corpo says why. Who made a plugin is only what the plugin says itself, so it makes no difference here.

While it was built, two more ways out were found in WebKit and closed: a script that hides the names which the lock uses, and a picture file opened as a page. The lock is now a file of its own that runs first, and every file except the page itself is sent as a download. 94 ways are a test of the real app now.

**Tools.** The rules of Node.js alone are no lock: links, its database module, signals and the whole network went through. The lock of macOS together with a proxy held, but only after two holes were found by trying, and Apple calls it outdated. A strict container held. So:

| Part | Rule |
|---|---|
| Tools from other people | Only in a strict container: no network, read only, no rights, other user, limits, and the filter for system calls switched on by name, because Docker Desktop leaves it off |
| Tools of the owner or Corpo | The lock of macOS and the rules of Node.js together. A self-test at each start; when it fails, no tool starts |
| Internet | Only through a proxy of Corpo that knows the exact allowed addresses and refuses private ones |
| Guard | A small process between Corpo and the tool. It ends the tool when Corpo is gone, and with too much time, memory or output |
| Start | A clean environment without keys. Corpo removes what was left over from the last time |
| Package | No links. Compiled add-ons only for tools in a container |
| Words at the install | An address that is allowed can receive everything that the tool is given |

A container starts in about 3 to 4 seconds. Linux is tried only in part, so it gets its own trial before the server in step 4 of the roadmap.

### Check before building

1. Done: a small part of MCP Apps fits.
2. Done for Chrome and WebKit. Open for Firefox and for the Safari app.
3. That keyboard, screen reader and phone work through the frame.

### The installer (stage 5, settled 2027-01-02)

- **One way in.** The owner chooses a folder or a .zip file. The browser packs a folder into a .zip itself, so the server has one reader and one set of checks. They are the checks of a folder: limits, names, no links, known kinds of files.
- **Choosing is not installing.** A good package waits in the database, and its page shows the same facts as a plugin of Corpo. A bad one leaves nothing behind, and the answer names the file and the reason.
- **Nobody checked it.** The page says so at the top. The owner can read the whole text of each skill before the install, because an agent follows that text.
- **A skill that the owner has already** is replaced only after a click of its own.
- **Names cannot be taken over.** A package cannot have the id of a plugin that Corpo brings, and the catalogue never updates a plugin that came from a file. Nobody can prove that a new package is from the same maker as the old one, and the page says that too.
- **Update** is a new package with the same id. An older version is allowed and named as older.
- No new package from outside is needed: Node.js unpacks, and Corpo reads the list of files strictly.

### The tools (stage 6, settled 2027-01-02)

- **Every tool of a plugin runs in the strict container**, also one that Corpo brings. The lock of macOS is not built: Apple calls it outdated, it needs a second set of checks, and nobody can prove who made a plugin.
- **In two steps.** 6a: the container, the proxy, the guard, and tools in JavaScript that work with text. 6b: files of a project, keys of services, Python and other programs. Until 6b the page says that Corpo cannot do these yet.
- **The images are a fixed list in Corpo**, each by its checksum. A plugin names one and never brings its own. Corpo downloads an image only after a click of the owner.
- **The list of tools is fixed at the install.** The plugin names each tool in its own part of plugin.json, and the owner reads it. A tool that the program offers and that is not named there is not given to an agent.
- **An agent gets the tools only when the owner gives it the plugin**, as with Web search. What a tool answers is a text of a stranger, and the agent is told so.
- **At most 6 containers start in a minute**, for all agents together. Docker Desktop 4.41.2 needs about 200 MB for each start, also for the plainest container, and gives it back only a minute later. About 65 starts in seven minutes used up the memory of its machine, and other containers of the owner were killed.
- **Without a container app** the plugin installs, its skills and its page work, and its tools say why they do not.

### Stages from here

| # | Stage | Done when |
|---|---|---|
| 3a | Corpo's own pages: Home, and the tab Schedules | The owner switches a schedule on by clicks, and the brief comes at 06:00. Until 3b he reads it in its thread |
| 3b | Plugin standard: folder, permissions, locked page, submenu, guide. "Morning brief" uses it without any special path | A new Corpo gets the brief only by clicks. A hostile test page gets nothing out |
| 4 | Proof: seven days. Stages 5 and 6 are built at the same time | As before |
| 5 | Installer: from a folder or .zip, update, remove, with a clear warning that nobody has checked it | A plugin made only from the guide works. A bad package changes nothing |
| 6 | Tools of plugins. The trial of the lock is done | A hostile test program reaches no file, key or address that was not allowed |

Plugins from others are opened only after the proof, so that the format has been in real use before others build on it. The building does not wait for it. A public shop stays in step 7.
