# AI Company platform — brainstorm

- Source prompt: "Help me brainstorm for my 'AI agent company' platform …" (2026-12-28; the substance is quoted in C4–C10)
- Created: 2026-12-28T06:23:26Z
- Status: Questions open (rev 4, 2026-12-28: Paperclip trial ended by the owner; concept and first version accepted by the owner; sketches next)
- Location: a new folder next to `steward/`, not a git repo yet; move it when the project gets its home.

## Goal and context

**Said by the owner:** a platform that models a company. Departments hold agents, each agent is a job role, and projects are worked on through chat. Features are plugins. It may become open source or commercial later.

**My interpretation (not confirmed):**
- The owner is the "boss": gives direction, reviews results, makes the final calls.
- "Can take inspirations from" ADEs means borrowing patterns, not necessarily running Claude Code/Codex inside the platform.
- "One chat per project with threads" means one project channel, and one thread per task, as in Slack.
- "Every feature that does a specific task is a plugin" means a small core plus plugins, including the first-party ones.

## Confirmed inputs (owner's words)

| # | Statement | Source |
|---|---|---|
| C1 | "a platform for my own 'AI Company' where I do my projects there. with agents from Research, Product, Engineering, Marketing, you name it. (rough ideas)" | Steward brainstorm `20261215T064704Z-butler-ai-platform.md`, D2 (2026-12-15) |
| C2 | "we do not need to brainstorm the 'AI Company' right away … I need to add more context. Why don't we focus on Butler?" | same file, D3 |
| C3 | "can we move to my 'AI Company' platform now?" | session, 2026-12-28 |
| C4 | "it can take some inspirations from existing coding agent or ADE like: t3code, pi code, orca, etc" | session, 2026-12-28 |
| C5 | "it uses Steward, but I don't want steward to be tight-coupled with any particular platform (generic)" | same |
| C6 | "a company" consists of "departments" like Research, Products, Engineering, Marketing | same |
| C7 | Each department has agents; each agent is like a job role (Products: Product Manager; Engineering: Backend Engineer) | same |
| C8 | AI chats: per project; "One chat per project with 'Threads' system (grouped by task context). Think of thread system in Slack of Discord" | same |
| C9 | "Every feature that does specific task should be treated or created as plugin" (example: a web search plugin for Research). "Think of wordpress plugin." | same |
| C10 | "in the future I might want make this project open-source or commercial. So, user can create their own plugin" | same |
| C11 | "There are so many obstacles and bugs in Paperclip. I'd like to skip the drill." | session, 2026-12-28 |
| C12 | "we can still took inspiration from it in term of concepts. Not code. But take into account my requirements" | same |
| C13 | "yes" to the concept and first version; then, asked how it should feel: "Use this https://www.ai-elements-vue.com" | session, 2026-12-28/29 |
| C14 | "I'd pick A for the direction", but "I don't like 'how simple' it is now"; wants "the full feature mockup, such as login, settings, chats, and so on" | session, 2026-12-29 |
| C15 | "Also, I plan to make mobile apps out of this. And put the project in a VPS server" | session, 2026-12-29 |

Standing rules that carry over:
- It is the owner's private project, unrelated to their employer (D1 of the Steward brainstorm).
- Steward stays generic: departments, roles and company vocabulary live in this app; Steward supplies mechanisms (D2, repeated in C5).

## Verified facts (2026-12-28)

| Fact | Source |
|---|---|
| Steward main is `f835a94e`; SDK 0.17.0 is on npm, Console 0.9.0 and the serve image are released | local repo, npm, ghcr |
| T3 Code: `pingdotgg/t3code`, MIT, ~114.6k stars, "control Claude Code, Codex and more from any computer or phone" | GitHub API |
| Pi: `earendil-works/pi` (formerly `badlogic/pi-mono`), MIT, ~130k stars, agent toolkit and coding agent CLI. Assumed to be the owner's "pi code" | GitHub API |
| Orca: `stablyai/orca`, MIT, ~218k stars, runs a fleet of agents on your own subscriptions. Assumed to be the owner's "orca" (not `VirtusLab/orca`) | GitHub API, web search |
| Paperclip: `paperclipai/paperclip`, MIT, ~125k stars, "manage agents at work". Not named by the owner; looks like the closest existing product | GitHub API |

## What Steward already gives it (SDK 0.17.0 / Console 0.9.0)

| Need of an AI company | Steward today |
|---|---|
| Role agents | Agent profiles and Console agent versions with aliases |
| Handoffs between roles, human sign-off | Workflows (sequential stages, pause points, resume); per-call approvals |
| Parallel research | `fanOut` / `spawnTool` child agents with their own budgets |
| Memory per project | Notes with provenance; sqlite or Postgres; retrieval over ingested sources |
| Cost control | Console budgets with a hard stop; serve keys with per-key budgets and rate limits |
| Seeing what agents did | Console traces, sessions, usage, cost, audit log, evals and gates |
| Running agents as a service | `steward serve`: run API, OpenAI Responses API, stored runs, MCP tools, the image |
| Tools | Tool registry, permission classes, MCP servers |

**Code check at `f835a94e` (2026-12-28; notes: `(local research notes) research_notes/AI agent company platform design/steward_baseline.md`):**
- The app can start on Steward's public SDK; no new Steward feature is needed first.
- Absent: schedules, incoming webhooks, sandboxing, git worktree management, a credential broker, file handling, a Codex adapter, plugins and skills. These belong to the app or its plugins.
- Partial: several agents in one conversation (messages carry no author), questions and approvals that survive a restart, scoped retrieval, driving Claude Code.
- Proposal: embed the SDK in the app's server. `steward serve` fixes agents, tools and MCP servers at startup and has no steering or mid-run answers. Keep the Console optional.

**Steward defects to fix before the app relies on them (generic fixes, separate from this app):**

| Defect | Evidence |
|---|---|
| Workflow stages ignore the agent's permission policy: a `read` agent can run an `act` tool | `src/workflow/run.ts`, `toolFromRegistry` does `void policy`; confirmed by a probe |
| Stopping a parent run doesn't stop its child agents, although the file header says it does | `src/orchestrate/supervisor.ts:3` vs `:71-98` (no signal passed to the child `runLoop`); confirmed by a probe |

**Traps when projects share one Steward database** (reported by the code check): the conversation API with an embedder puts every project's notes in the prompt; notes under `project:1` also match `project:10`; a document ingested by two projects is stored only under the first.

## Exploration

**Not yet decided. Hypotheses and what the research found:**

| # | Hypothesis | Verdict |
|---|---|---|
| H1 | Existing products already cover departments, roles and tasks, so this one needs a clear difference | **Held, and stronger than expected.** Paperclip, Orca and iPolloWork together cover most of it. None was found with one chat per project, threads tied to tasks and department rules under a licence we can build on. That is a product shape, not a defence |
| H2 | A department is data (roles, default plugins, budget, knowledge), not a running agent | **Held.** Personas and set hierarchies showed little general gain; a clean-context reviewer and parallel research did help |
| H3 | A thread is one task | **Changed.** A thread has zero or one task; every task has exactly one home thread |
| H4 | A small fixed core that is not a plugin | **Held.** Plugins perform tasks; the core decides who may do what |
| H5 | WordPress is right for the ecosystem, wrong for trust | **Held.** 91% of 11,334 new WordPress ecosystem vulnerabilities in 2025 were in plugins (Patchstack, which sells protection) |
| H6 | Build on MCP and skills, plus our own manifest | **Changed.** Agent Plugins 1.1.0 already packages skills, MCP and hooks; put our roles, departments and panels under its `extensions` key |
| H7 | Steward needs only generic additions | **Held.** No new Steward feature is needed to start; two defects need fixing |

### Recommended direction (proposal, not accepted)

| Topic | Recommendation |
|---|---|
| Headline promise | Work handed from one agent to another never stalls unnoticed: every handoff is a stored record with a receiver, a deadline, retries and an alert |
| Organisation | Company → department → agent (a role installed in a department); permissions can narrow downwards, never widen. One agent owns a task; a clean-context reviewer checks it |
| Chat | One stream per project; threads can become tasks; a coordinator takes unaddressed messages; an agent's message wakes nobody, only a recorded handoff or help request does; one "Needs you" list |
| Core | Identity, projects, threads, tasks, handoffs, approvals, budgets, secrets, audit, timers, plugin host |
| Plugins | Everything else, ours included. Installing grants no agent a tool; tools are granted per agent or department. Unreviewed code only in a real sandbox |
| Agents | Embedded Steward SDK behind a runner interface. Code-writing by Codex app-server as a plugin, then Claude Code; API keys by default. This is the report writer's view: the notes put Steward's own loop first |
| Licence | Private now; later an Apache-2.0 plugin SDK, and an AGPL core if commercial options matter |

**Build order:** check the need → project room → reliable work → internal plugins (Research, Product) and Engineering in parallel → private plugin SDK (Marketing) → trusted authors → public or hosted. Internal timers come with the first handoff, a secret store with the first connector, and command isolation before Engineering runs unattended.

**Commercial limits:** Anthropic does not let third-party apps offer Claude login without approval; OpenAI requires a waitlist for paid or remotely hosted apps using ChatGPT plans, and one person's plan can't serve another's requests.

**Not verified:** no product was run; no live model was used with Steward; willingness to pay is unknown; not every web link in the report was reopened.

Research report: `(local research notes) reports/AI agent company platform design.md`

## Open questions

1. **Closed 2026-12-28 by C11 (trial stopped).** Earlier answer ("steward page"): try Paperclip, then Orca, on one real project before fixing the design. Safety check first; the owner approves each install.
2. **Answered 2026-12-28 ("steward page"):** write and build a landing page for Steward. Research looks at competitors, Product writes the brief, Engineering builds the page, Marketing writes the launch post. Nothing is published.
3. Is "handoffs never stall unnoticed" the headline promise?

**Paperclip trial (set up 2026-12-28, no agent run yet):** `trials/paperclip/` holds the pinned setup (release 2026.1221.0) and two check scripts. Verified live: reachable only at `127.0.0.1:3100`, login required, foreign host names refused, no capabilities, no host files or Docker socket, private networks blocked, internet open, telemetry switched off by setting. Remaining risk: agents can send out anything they can read, including the API key. `.env` there holds local secrets; never commit it. Remove with `docker compose down -v --rmi all`.

**Trial findings so far:**
- F1 (15:25-15:37): the CEO spent its first 12 minutes without one hire, task or reply. Its log shows it searching Paperclip's own web code for how to hire. The model is GLM-5.4, so model and product causes are not separated.
- F2 (unplanned crash test, 16:00): the Mac was force-reset mid-run. After the restart Paperclip kept its data, but still showed the CEO and the run as "running" although its process died with the container. The run carries the error "cannot prove child pid 510 stopped … stop the run to release it" and waits for a person. Our design needs automatic recovery for this case.
- F3 (17:10): the first handoff started by itself. When the Researcher's task was done, the task link woke the Product Manager in the same second.
- F4 (17:10-17:29): the work did not travel with the handoff. The Product Manager could not open the Researcher's task. A copy of the comparison reached its own task at 17:14, but at 17:16 it still reported the copy missing and asked the CEO. The CEO's run to answer was cancelled at 17:23 ("issue assignee changed"), and the CEO had told the user "nothing is needed from you". No agent ran for almost 6 minutes, until the user commented at 17:29. Unknown whether Paperclip would have recovered later. Our design: a handoff delivers its inputs before the next agent starts, and an unanswered agent question reaches a person.
- F5: the user read the agent's "document with the key `comparison`" as an API key. Agent questions to people need plain words and a link.
- F6 (17:44-17:54): the second handoff had the same gap. The next agent started at once but could not open the brief; the CEO copied it over at 17:48 and the agent only noticed at 17:54. This time it recovered without a person.
- F7 (19:26, the owner moved to another Mac, so not a crash): same result as F2. The Frontend Engineer's run still shows "running" with no process, and needs a manual stop. Its half-built `index.html` (saved 18:14) survived on disk.
- F8 (19:43-19:57): Paperclip woke the Product Manager for step 4 while step 3 was still running. It spent 7 minutes, then asked the CEO how it will get the built page, because it cannot open the build task and has no browser. Paperclip cancelled the CEO's run because the task was still waiting, so the question stays open with nobody working on it. This is the third handoff where the next agent cannot open the previous agent's task.
- F9 (20:28): the owner found the finished page ugly. It reads like a styled README: a three-line headline, bordered text boxes, no product image. Causes: our request asked for no visual quality and hired no designer; the brief banned pictures, reused the Console's dashboard colours, and has a ten-item checklist with nothing about looks. The engineer spent over 44 minutes satisfying that checklist. Our design: visual work needs a designer role, a direction the owner picks before the build, and the owner's taste as a review gate.
- F10 (20:30-21:15): the third handoff recovered by itself; the CEO copied the page over in about two minutes and answered the open question. Then the Product Manager spent over 44 minutes and about 114 tool calls checking a 21 KB page, including its own test scripts for keyboard and touch scrolling in the code boxes. No verdict yet at 21:15. Our design: effort limits enforced by the platform, not only requested in a prompt.
- F11 (21:15-21:26): the owner's round-two message landed on the Product Manager's task instead of the CEO chat. The Product Manager could not hire, but spent over 10 minutes planning instead of passing it on. Our design: one place to write, and the platform routes the message.
- **Trial ended (C11).** The containers are stopped; the data volume, which still holds the z.ai key, is kept until the owner agrees to delete it. Round two never ran. All findings come from one project, one model (GLM-5.4) and one release, so slowness and overthinking can't be blamed on Paperclip alone. The Orca trial is dropped too unless the owner asks for it.

## Concept after the trial (accepted by the owner 2026-12-28: "yes")

Ideas only, no Paperclip code (C12).

| Topic | Our concept | From |
|---|---|---|
| Company | Departments hold agents; each agent is a job role. No CEO agent: the owner is the boss, and a coordinator only routes messages | C6, C7, F1, F11 |
| Chat | One chat per project. A thread groups one piece of work and shows its owner, status and result | C8, F11 |
| Handoff | The result is delivered into the next thread before the next agent starts. Everyone on a project can read its finished work | F3, F4, F6, F8 |
| Waiting on people | One "Needs you" list with plain questions; an unanswered agent question reaches the owner | F4, F5, F8 |
| Honest status | "Working" needs a live process. After a restart, dead work is resumed or reported. "Waiting its turn" is not "blocked" | F2, F7 |
| Effort limits | Each task has a time and cost limit enforced by the platform; at the limit the agent hands over what it has | F10 |
| Taste | Visual work: two directions, the owner picks, then the build; the owner approves the look | F9 |
| Plugins | Every task-specific feature is a plugin, ours included, e.g. web search for Research. The core keeps chat, threads, tasks, handoffs, approvals, limits and the plugin host | C9, C10 |
| Steward | Runs the agents through its public SDK and knows nothing about companies or departments | C5 |

**Taken from Paperclip as ideas:** hire approval, task links that start the next agent, question cards, one inbox.
**First version (accepted):** one project chat with threads, three agents (Researcher, Product Manager, Designer), one web search plugin, and one handoff chain that survives a restart. No code-writing agent yet, because that needs isolation first.
4. **Where it runs: answered by C15, on a VPS.** Who uses one install is still open; assumed only the owner for now.
5. Which agent writes code first? Recommended: Codex app-server as a plugin with API keys, tested against Steward on the owner's own repository.
6. The two Steward defects: fix now? Asked separately; recommended yes.

The report's table of ten owner decisions holds the rest (licence, subscriptions, unreviewed plugins).

## Interface library (C13)

AI Elements Vue 1.5.2 (`vuepont/ai-elements-vue`), Apache-2.0, built on shadcn-vue, about 1,200 stars, last push 2026-10-11. Components are copied into our code, so we own them and get no automatic fixes. It covers chat, tasks, tools, confirmations, queues and results; the project list, threads, departments and "Needs you" are ours to build. Sketch round: `sketches/001-project-room/`.

## Next step

Sketch A (Channel) is picked (C14). Next is a full clickable mockup: `20261229-full-mockup.md` holds the screen list, extended for phone apps and a VPS (C15); All screens are drawn in `sketches/003-technical/`, stored in FigCraft and approved by the owner. The plan for the first version is `plans/20261228T062326Z-ai-company-platform-plan.md`, waiting for his approval. No product code before that.

**Correction (2026-12-29):** z.ai's Coding Plan may not be used from our own app, so the "AI plan used" number becomes spend in dollars.
