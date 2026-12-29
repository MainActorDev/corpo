# Corpo: plan for the first version

- Status: **r4, approved by the owner on 2026-12-29** ("yes. but think of other repo name. I'm thinking it has \"corp\""). The section 11 choices are accepted. The name is Corpo ("corpo it is", 2026-12-29); older documents say "AI Company". Review: `reviews/20261228T062326Z-ai-company-platform-review.md`
- Date: 2026-12-29
- Source: `brainstorm/20261228T062326Z-ai-company-platform.md` (C1 to C15, the concept accepted on 2026-12-28) and `brainstorm/20261229-full-mockup.md`
- Design: FigCraft project `ai-company` (master, 47 screens). `sketches/003-technical/index.html` shows movement and typing.

## 1. Goal

One real project runs from a question to a picked design on the owner's own server, with three agents, and **no handoff gets lost, even when the server is killed in the middle**.

The first version is done when all of these are true:

1. The owner signs in from a laptop and a phone browser, with a password and a second step.
2. In one project chat he asks for a landing page direction. The Researcher compares similar tools, the Product Manager writes a brief from it, the Designer makes two page directions, and he picks one.
3. Each agent starts with the previous agent's file already in its thread. Nobody copies anything by hand.
4. The server is killed during each of the three runs. Each time the work continues after the restart, with no duplicate file and no second handoff.
5. No run passes its time, token or money limit. At the limit the agent hands over what it has and the owner is asked.
6. Every screen shows only what is true: "Working" always has a live process behind it.
7. A backup is restored on a clean server and the project opens with all its files.

## 2. Decisions

**Confirmed by the owner**

| # | Decision | From |
|---|---|---|
| D1 | Departments hold agents, an agent is a job role. No CEO agent. A coordinator only routes messages | C6, C7, concept |
| D2 | One chat per project. A thread is one piece of work with an owner, a state and a result | C8, concept |
| D3 | A handoff delivers its files into the next thread before the next agent starts | concept |
| D4 | One "Needs you" list with plain questions | concept |
| D5 | Time and cost limits are enforced by the platform, not asked for in a prompt | concept |
| D6 | Visual work: two directions, the owner picks | concept |
| D7 | Task-specific features are plugins, ours included. Installing a plugin gives no agent access | C9, mockup |
| D8 | Steward runs the agents through its public SDK and knows nothing about companies | C5 |
| D9 | First version: one project chat with threads; Researcher, Product Manager, Designer; one web search plugin; one handoff chain that survives a restart. No agent runs code | accepted 2026-12-28 |
| D10 | It runs on a VPS. Phone apps come later and use the same server | C15 |
| D11 | AI Elements Vue, technical look, all screens approved ("looks good to me", then "yes") | C13, 2026-12-29 |
| D12 | Home shows clear KPIs | 2026-12-29 |
| D13 | Ideas from Paperclip are fine, its code is not | C12 |

**Recommended by me, accepted with the plan on 2026-12-29.** Section 11 explains each in plain words.

| # | Default | Needed by |
|---|---|---|
| P1 | GLM-5.4 through z.ai's pay-as-you-go key. The Coding Plan is not used | Stage 3 |
| P2 | Money limits: $5 a day for everything, $1 for one task | Stage 1 |
| P3 | Tavily for web search | Stage 3 |
| P4 | Private repository `MainActorDev/corpo`, in this folder. Corpo is also the name of the packages and the app | Stage 0 |
| P5 | Reached at a public web address with HTTPS and two-step sign-in, not only through a VPN | Stage 6 |
| P6 | Only the owner has an account | Stage 2 |

## 3. Checked facts (2026-12-29)

| Fact | Evidence |
|---|---|
| z.ai's Coding Plan quota may not be used by "directly invoking model APIs from your own applications" without a written agreement. Violations can lead to restrictions or a ban | z.ai subscription terms, Usage Rules 2; usage policy |
| Pay as you go: GLM-5.4 costs $1.40 per million input tokens, $0.26 cached, $4.40 output. It accepts images | z.ai pricing and GLM-5.4 pages |
| A run like the mockup's comparison (177.2k in, 3.1k out) would cost about $0.26 with nothing cached | arithmetic on those prices |
| Tavily gives 1,000 free credits a month, then $0.008 each | Tavily credits page |
| Steward 0.17.0 is MIT and on npm. Its loop takes the full history back, reports every message and accepts a stop signal | `src/loop.ts:95-145`, `:177-190` at `f835a94e` |
| Steward's token limit is only a warning unless `hardTokenCap` is set | `src/loop.ts`, the token check in the loop |
| Steward repeats a failed model call up to three times by itself, unless told not to. A call has a two-minute limit by default | `src/provider/types.ts:120`, `openai-compat.ts:51-57` |
| Pictures can only be given to an agent at the start of a run, not in the middle | `src/loop.ts:107`, `:134`, `:185` |
| Steward does not pass on a model's thinking text from OpenAI-style APIs | search for `reasoning` in `src/provider`, no hit outside the Claude CLI adapter |
| Two Steward defects still exist: workflow stages ignore permissions, and stopping a parent doesn't stop its children. **This version uses neither feature** | `src/workflow/run.ts:303-304`, `src/orchestrate/supervisor.ts` |
| Work can continue after a hard kill with one SQLite file and Steward's own loop | prototype below |

**Prototype:** `research/20261229-plan-premises/crash.mts` runs Steward's real loop with a scripted model and kills the process at six points. All six recover with exactly two files and one handoff. Removing any one of the four safeguards made at least one case fail. It is a model of the mechanism: no real AI model, no server, one worker.

## 4. How it works

```text
Browser (laptop, phone; later the phone apps)
   | HTTPS
Caddy (web address, certificate)
   |
App server (Node 24, one process)
   |-- API, live updates, sign-in
   |-- Runner: queue, limits, recovery  -> Steward loop -> GLM-5.4
   |-- Plugins: web search              -> Tavily
   |-- SQLite file + files folder
   |
Page camera (separate container, no internet): turns a page into a picture
```

**Tools:** TypeScript, Node 24, Fastify 5, SQLite, Vue 3.5, Vite, Tailwind 4, reka-ui, Vitest, Playwright. These are the versions Steward's Console already uses, apart from SQLite, which Steward's SDK uses. One process and one database keep a handoff in a single transaction.

### The records

| Record | Holds |
|---|---|
| project, thread, post | The chat. A post always has an author |
| task | One per working thread: agent, state, what it waits for, its input files |
| run | One attempt series on a task: state, server process id, limits, start, end, tokens, cost |
| message | Every model and tool message, saved the moment it exists |
| effect | The result of each tool call that changed something, keyed by run and call |
| file, file version | Path, version, size, checksum, who made it. The content is written to disk under its checksum first; the record follows in the transaction. Content without a record is cleaned up later |
| question | Plain text, choices, answer, who answered |
| event | Append-only log; feeds live updates and Activity |
| agent, plugin, access, secret, setting, account, session | Setup |

### Rules the server enforces

1. **States:** a task is waiting, queued, working, needs you, stopped or done. Only the runner sets "working".
2. **Handoff:** in one transaction the file is stored, the task is finished, the next task gets its input files and its run is queued. If any part fails, none happens.
3. **Restart:** at start, every run owned by an older server process goes back in the queue. An unfinished tool call gets its recorded result, or a note that it was cut. After three starts in a row without any new saved step, the owner is asked instead. A planned update does not count.
4. **Tools are safe to repeat.** A tool that changes something records its result in the same transaction. A tool that cannot promise this is not allowed in this version.
5. **Limits:** time, tokens and money are checked before every model call. They belong to the task, not to each run, so asking a question or restarting never hands out a fresh allowance. Starting values: 30 minutes, 1,000,000 tokens and $1 for a task. Every call has a maximum answer length. Its highest possible price is saved as reserved before the call goes out, so two runs cannot both spend the last dollar. Steward's own repeats are switched off; each repeat is a new call with its own reservation. If the server dies or the answer never arrives, the full reservation counts as spent. A model without a known price is refused.
6. **At a limit:** no new model work starts. The agent's saved files and a short, automatic note go to "Needs you" with three choices: more time, accept as it is, stop. One final answer call is allowed only when its cost was reserved at the start.
7. **Questions:** an agent asks through a tool. The run ends, the question appears in "Needs you", and the answer starts the next run with the full history. Waiting costs nothing and survives a restart.
8. **Nothing stalls silently:** a check every minute finds a queued run nobody picks up, a waiting task whose input is done, and a question older than a day. Each becomes a visible item.
9. **One place to write:** a message in the project chat goes to the coordinator; a message in a thread goes to that thread's agent. If the agent is working, the message joins after its current step.

### The coordinator

It is a small model call with a fixed set of actions: open a thread with an agent, chain threads, answer from finished work, or ask the owner. It cannot do the work itself or promise anything else. When its answer is invalid twice, the owner picks the agent from a list.

### The web search plugin

- It is ours, but goes through the same door as later plugins: a manifest with name, version, tools, the access it needs and the secret it uses.
- Two tools: search, and read a page. Access is given per agent; at first only the Researcher has it.
- Reading a page uses Steward's address guard: HTTPS only, no private or local addresses, checked again at every redirect, and the connection goes to the address that was checked. Pages have a size and time limit.
- An agent may only open links that came from a search result, a page it already read, or the owner. Otherwise a hostile page could make it send project text out inside a web address.
- Text from the web is marked as untrusted, and so are files written from it when the next agent receives them. An agent that reads the web has no tool that can reach secrets, settings or other projects.
- Plugins by other people, and installing from a file, are not in this version.

### The Designer's pages

- A direction is one self-contained HTML file. It is shown in a sandboxed frame from a separate address, with no scripts and no internet, so it cannot touch the app or the sign-in.
- The page camera makes a laptop and a phone picture of each version. Pictures can only be given at the start of a run, so the work has two steps: the Designer writes the page and that run ends; the camera takes the pictures; a second run starts with them and improves the page. Both steps share one task and its limits. In the Paperclip trial nobody looked at the page, and it came out ugly.

## 5. Security

| Risk | What we do |
|---|---|
| Someone tries to sign in | Argon2id password, authenticator code with backup codes, slow-down after wrong tries, sessions that can be ended one by one |
| Another website acts as the owner | Same-origin check, strict cookies, strict content rules |
| Keys leak | Encrypted in the database; the master key is a file outside the database and outside the backup, and **the owner keeps a copy of it, because a backup cannot be opened fully without it**; keys are never shown again, never logged, never sent to an agent |
| A web page tricks an agent | Untrusted marking, few tools, no access to secrets, limits. This lowers the risk; it does not remove it |
| An agent's page attacks the owner's browser | Separate address, sandbox, no scripts, no network |
| The server is attacked | Only 80 and 443 open to everyone, key-only SSH, automatic security updates, containers without root, read-only where possible |
| The server is lost | Encrypted backup every night to another provider, kept 14 days: a consistent copy of the database plus the files. A restore test uses the owner's copy of the key |

No agent runs commands in this version, so there is no command sandbox yet. **It becomes the first requirement when an engineering agent is added.**

## 6. Mockup against the first version

| Screen | First version | Later |
|---|---|---|
| Sign in | Yes, with second step | |
| Setup | One command on the server creates the account; then a short page for the model key | The four-step wizard |
| Home | Four KPIs, Needs you, live and finished runs | |
| Project chat, threads, steps | Yes, with the details of real runs | |
| Decision | Pick A or B, ask for changes (makes a new version) | |
| Files | List, versions, preview, approve, comment | |
| Board | | Second version |
| New project | Name and goal; same three agents | Choosing agents and limits |
| Company, agent profile | View; edit instructions and limits | Hiring, departments |
| Plugins | Web search page with its access switches | Library, install, updates |
| Activity | List with filters | Export |
| Settings | Profile and devices, models, limits, secrets, appearance, server | Company, notifications by phone and email, one-click updates |
| Search | | Second version |
| Notices | A list inside the app, open or closed | Email and phone. Until then you must open the app to see that an agent needs you |

**Differences from the mockup, on purpose**

| Mockup | First version | Why |
|---|---|---|
| "AI plan used, 38%" on Home | "AI spend this week", in dollars, against the limit | The Coding Plan may not be used here, and there is no plan percentage to show |
| "Thinking" steps | Left out | Steward does not pass this text on. It can be added to Steward later as a general feature |
| Code changes, tests, terminal, commits | The parts exist but stay unused | No agent writes code yet |
| Context "of 200k" | The model's real limit | The model page says up to 1M |
| Screens that are not built | Hidden, not greyed out | No dead buttons |

## 7. Stages

Each stage is one pull request with tests. It ends with something the owner can see or a check he can read.

| # | Stage | Delivers | Done when |
|---|---|---|---|
| 0 | Project base | Repository, these documents, server and web packages, automatic checks, containers for local use | One command starts an empty app; checks are green; a scan finds no secret, employer name or local path |
| 1 | Reliable engine | Records, runner, limits, handoff, recovery, questions; scripted model, no screens | The six kill points and four removed safeguards from the prototype pass against the real code, plus: kill during a question, two starts at once, the last dollar with two runs, a kill while a model call is open (its reservation counts as spent), and a full disk |
| 2 | Sign-in and project chat | Accounts, second step, sessions, live updates, chat with threads and steps from the approved design, the Needs you list | The owner signs in and watches a scripted project run. After a lost connection the page shows exactly the same as a fresh load |
| 3 | Real agents | GLM-5.4, coordinator, Researcher, Product Manager, web search plugin and its access switches, secret storage, spend tracking, and the settings pages for models, secrets and limits | A real question gives a comparison with working links, then a brief built from it. Spend matches z.ai's own usage page within 5% |
| 4 | Designer and decisions | Page camera, Designer, decision screen, Files | Two clearly different directions; the pick is recorded; a page with a script or a web request is shown without either |
| 5 | Home and control | KPIs, Activity, Company view, agent profile, the other settings | Every number on Home matches a direct count from the database; no dead buttons |
| 6 | The server | VPS setup, HTTPS, updates with a way back, backups, restore, alerts | A restore on a clean server opens the project; an outside scan finds only 80 and 443 open; a failed update returns to the old version and its data before anyone can sign in again |
| 7 | The real trial | The landing page project on the VPS, with a kill during each run | All seven points of section 1. The owner judges the result and the feel |

Stages 1 and 2 need no AI account and cost nothing. Stage 3 is the first that spends money; 6 is the first that needs the VPS.

## 8. Things only the owner can do

| What | Before stage |
|---|---|
| Approve this plan, the new repository and the installs below | 0 |
| Create a z.ai pay-as-you-go key and add credit. Put the key in the app, never in chat | 3 |
| Create a Tavily key | 3 |
| Rent the VPS; point two web addresses at it (one for the app, one for showing agents' pages safely); choose where backups go; keep a copy of the master key | 6 |

**Installs that need an OK:** the packages named in section 4 plus the Fastify cookie and static add-ons, zod and better-sqlite3; Chromium inside the page camera image only; Caddy as a container. Exact versions are listed in the stage's pull request. The authenticator code uses Node's own crypto. Added on 2026-12-29 with the owner's OK, for the screens of the approved design: @lucide/vue, @vueuse/core, class-variance-authority, clsx, tailwind-merge and tw-animate-css.

**Server size to start with:** 2 processors, 4 GB memory, 40 GB disk, Ubuntu LTS. This is an estimate; stage 6 measures it.

## 9. Risks

| Risk | Answer |
|---|---|
| Agents overthink, as in the Paperclip trial | Hard limits from stage 1; stage 3 records time and cost per run |
| The Designer's pages are still not good enough | Stage 4 ends with the owner's judgement. If they fail, try another model for the Designer before building more |
| GLM-5.4 handles tools badly | The model is a setting. Stage 3 tests ten fixed tasks and reports the failures |
| One server process is a limit later | Fine for one owner. The runner sits behind one small interface |
| AI Elements Vue changes | Parts are copied in, so nothing changes without us |

## 10. Left out on purpose

| Item | Why |
|---|---|
| Engineering and Marketing agents, Codex, Claude Code | They need the command sandbox first (D9) |
| Fixing the two Steward defects | Real and worth fixing, but this version doesn't use those parts. Separate work in Steward |
| Plugins by others, plugin store | Needs its own security design |
| Phone apps | Own design round (D10). The web app works on phones until then |
| More users, billing, licence choice | One owner for now |
| Schedules and incoming webhooks | No use in the first project |
| Memory across projects | Not needed for one project |

## 11. The provisional choices in plain words

1. **AI account (P1).** Your z.ai subscription can't be used by your own app. The app needs a separate key that you pay for by use. The other choice is another provider with a pay-by-use key; the app allows that in settings.
2. **Spending limit (P2).** Work stops and asks you at $5 in a day or $1 in one task. You can change both.
3. **Web search (P3).** Tavily gives 1,000 free credits a month and returns page text made for agents. The other choice is z.ai's own search at $0.01 each, with one account less.
4. **Where the code lives (P4).** A private repository under your account, from this folder.
5. **How you reach it (P5).** A normal web address, because the phone apps will need it. A VPN is safer, but every device must join it first.
6. **Who uses it (P6).** Only you. More people would change permissions everywhere.
