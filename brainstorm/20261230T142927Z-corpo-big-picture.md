# Corpo: the big picture

- Status: Questions open (rev 5). The order of work is approved (B17) and lives in `plans/roadmap.md`. Each step still needs its own approved plan.
- Created: 20261230T142927Z
- Extends: `20261228T062326Z-ai-company-platform.md` (concept, C1 to C15), `20261229-full-mockup.md` (47 approved screens), plan `plans/20261228T062326Z-ai-company-platform-plan.md`
- Readable page: `docs/big-picture.html`. It replaces the unapproved draft `docs/roadmap.html` once a direction is chosen.
- Research from 2026-12-28 (outside the repository): "AI agent company platform design"

## Goal and context

**The owner (2026-12-30):** Corpo is a company for any kind of work, with departments, employees (agents) and plugins (facilities). "This is a big project of mine. I will move my agentic work process into Corpo". He asked for a thorough brainstorm of everything the project could have.

**My one-sentence reading (not confirmed):** a company you own, where work goes on while you are away, and only decisions reach you.

## Confirmed inputs and decisions

| # | Owner's words | Date |
|---|---|---|
| B1 | "Any kind of work we can think of. That’s why it is a company, with departments and its employees (agents). And plugins (facilities)." | 2026-12-30 |
| B2 | "I want the employees to have configurable skills" | 2026-12-30 |
| B3 | Plugins for anything: "automated testing, content production, motion production, creating diagram, penetration testing, web preview, CI/CD pipeline ... Each can have different display, functionalities. But everything should be properly standardized" | 2026-12-30 |
| B4 | "a plugin marketplace that we own and manage" | 2026-12-30 |
| B5 | "each agents can have configurable AI model ... Also can have a combo model" | 2026-12-30 |
| B6 | "each projects will have their own knowledge base, and we can add some information too" | 2026-12-30 |
| B7 | "some kind of scheduler", for example a "morning brief" plugin that gathers news about a chosen topic every morning | 2026-12-30 |
| B8 | "it’s going to be big, so we take our time to really think everything thoroughly" | 2026-12-30 |
| B9 | "Ensure the performance is optimized when working with multiple projects and agents" | 2026-12-30 |
| B10 | "running agents can communicate to each other within the project in the same task in a proper mechanism and if necessary" | 2026-12-30 |
| B11 | "accessed by multiple users via an invite link and approval. Think about the RBAC too" | 2026-12-30 |
| B12 | "ready for the mobile apps version. We need to think how to connect the mobile app with the server" | 2026-12-30 |
| B13 | "a sandbox concept to a project if user choose it", for example for penetration testing or content we are not sure about | 2026-12-30 |
| B14 | "I want to do it right. I don’t want to settle for low." These are rough ideas, stored so that they are not forgotten | 2026-12-30 |
| B15 | Other people: "yes in one company". People who work with the owner share one Corpo; roles control what each one sees and does. Separate companies on one server are out of scope | 2026-12-30 |
| B16 | "company" is just a concept. it doesn’t have to be a really company. My reading: it is a way to organise agents and work, so personal use, a hobby or a small group must fit as well. "One company" in B15 means one shared space | 2026-12-30 |
| B17 | The order of work in eight steps: "yes" | 2026-12-30 |

**Earlier decisions that still stand:** no CEO agent, a coordinator only routes (D1); one chat per project with threads (D2); a handoff delivers its files first (D3); one Needs you list (D4); limits enforced by the platform (D5); installing a plugin gives no agent access (D7); Steward stays generic (D8); server and phone apps (D10); the technical look and all 47 screens (D11).

### Earlier decisions that this changes or reopens

| Earlier | Now |
|---|---|
| Plugin store left out, "needs its own security design" | In scope (B4). Proposed: private first, see Marketplace |
| Schedules left out, "no use in the first project" | In scope (B7) |
| One owner account only | Several people, by invite and approval (B11) |
| Memory across projects left out | Project knowledge in scope (B6). A small company knowledge is my proposal |
| Who writes code first: research recommended Codex as a plugin | Open. The roadmap draft of today assumed a Builder on our own loop and did not mention the conflict. Compare both on three small tasks |
| Order: Home and control, then server, then the real trial (plan stages 5 to 7) | Not built yet. This document proposes a new order |
| Two new sketches for an Agents page (offered 2026-12-30) | Dropped. "Hire an agent", agent profile, Company and Plugins are already approved. Only skills and backup models must be added to them |

### Checked facts (2026-12-30)

| Fact | Source |
|---|---|
| A model can already be chosen for each agent. Effort belongs to the model entry, not to the agent | `agent.model_id`, `model.effort`; Settings, AI models |
| 63% of counted spend ($3.13 of $4.97) went to stopped tasks. 11 of 13 questions were about credit or limits, 7 of them credit | owner's database, read only |
| A plugin result can only be text. The MCP client in Steward replaces pictures and sound with a placeholder, and fixes its tool list at start | `server/src/engine/tools.ts`, Steward `src/tools/mcp-client.ts` |
| Steward has a model router with fallback and cooldown | Steward `src/provider/router.ts` |
| 9router combos have four strategies: fallback, round robin, fusion with a judge, and capacity. It moves models that can read pictures to the front when needed | `9router/open-sse/services/combo.js`, its changelog |
| Agent Plugins 1.1.0 packages skills, MCP servers and hooks, and has an `extensions` place for our own parts. It defines no marketplace, and lists signatures under future considerations | agent-plugins.org, `agentplugins/agent-plugins-spec` |
| SQLite full text search works in our build. A search for "pricing" does not find a text with "harga" | local probe |
| Kubernetes starts only the newest missed run, and says that a job can start twice or not at all, so jobs must be safe to repeat | kubernetes.io, CronJob |
| z.ai's Coding Plan may not be used from your own applications without a written agreement | docs.z.ai, subscription terms |

## Exploration

Everything below is a **proposal**.

### 1. The company has ten parts

The company is a picture for organising work, not a legal or business thing (B16). So departments are optional, one agent and one project are enough to start, and nothing may require business details.

| Part | What it is | Today |
|---|---|---|
| People | Departments, agents, skills, and a model with a backup for each agent. | Four agents. A model can be chosen for each one |
| Project rooms | Chat, threads, board, files and decisions. Some rooms have a goal and end. Others go on, such as News. | Chat, threads, files, picks |
| Knowledge | What the company knows, and what each project knows. | Missing |
| Facilities | Plugins, and your own marketplace to get them from. | One plugin, web search |
| Workshop | A closed-off place to run programs and write code. | Missing |
| Clock | Schedules, and events such as a new GitHub issue. | Missing |
| Procedures | Saved ways of working, with your approval points. | Missing |
| Control | Limits, rights, approvals, one Needs you list, and a full history. | Limits, Needs you, crash recovery |
| Quality | Reviews by a second agent, your ratings, and try-outs before a change. | Missing |
| Reach | Server, phone, messages, backup, and a door for other tools. | Works on this Mac only |

Four things can start work: you, the clock, an event, or a handoff from another agent. Everything after the start is the same: limits, thread, result, Needs you. So a schedule is not a second system.

**A gap nobody named yet:** today every project has a goal and an end. A morning brief never ends. So there are two kinds of room: a project with a goal, and an ongoing room such as News.

### 2. A plugin is a box, and it can bring more than tools

- Tools
- Skills
- Ready-made agents or a whole department
- A schedule, switched off until you allow it
- A procedure
- A display
- A settings form

Standard for the box: Agent Plugins. For tools: MCP. For own screens: MCP Apps. For long jobs: MCP Tasks. For skills: Agent Skills. Our own parts (agents, departments, schedules, procedures, displays, rights) go under `extensions`. Rights, approvals, limits, secrets, the clock and history stay in the core and can never come from a plugin.

### 3. The morning brief, played through

| Moment | What happens | Rule |
|---|---|---|
| 06:00 | The clock starts it | Your time zone. If the Mac sleeps, it runs once when it wakes up, and says that it is late. |
| Gather | An agent reads your sources | Feeds, sites and web search. A source that fails is named and never hidden. |
| Compare | It checks what you already saw | The memory of this room stops the same story from coming back. |
| Write | A short brief with links | In the language and length that you set. On a day with little news it is short. |
| Deliver | On Home, and a message to your phone | With "more like this" and "less of this", which change the next brief. |

The box "Morning brief" brings a skill, a settings form (topic, sources, language, time, length), a schedule and a display. It asks for a plugin that can read the web. News text is untrusted, like all web text.

Clock rules: safe to repeat, never two at once, one catch-up run after a pause, own limit, a forecast of the monthly cost before switching on, pause after three failures in a row, "run now" to try it.

### 4. Models and combos

| Combo | What it does | When |
|---|---|---|
| Backup | Try the first model. If it is down or out of credit, use the next one. | First. With a second account behind it, it could have avoided your 7 credit stops |
| Right one for the job | A question with a picture goes to a model that can see. | First, together with Backup |
| Panel | Several models answer, and a judge writes one answer. | Later, for important decisions only. It costs several times more |
| Taking turns | Spread the calls over several accounts. | No. It saves nothing for one owner, and provider terms can forbid it |

Rules: a switch happens only between two answers and never in the middle of one; the thread says which model answered; the task limit counts every try; each model passes the test first; Corpo asks before it moves to a more expensive model. A switch loses the cheaper cached input, so it is for trouble and not for every call.

A 9router combo should already work in Corpo today, because Corpo accepts any OpenAI-format address. Not tested. Costs would be counted with one fixed price.

### 5. Knowledge

| Where it comes from | What | When agents use it |
|---|---|---|
| You add | Notes, files, links, rules and examples. | Used at once |
| Accepted work | A brief you approved, a direction you picked. | Used at once, with its version |
| Agents suggest | At most three facts after a task, with their source. | Used only after you accept them |

- Two levels: company (who you are, style, rules) and project. A project never reads the knowledge of another project.
- One store: a file gets the mark "knowledge". No second place with copies.
- A short brief is always given to the agent. The rest is searched when needed, and the thread shows what was used.
- Every fact has a source, a date and an owner. Two facts that disagree are shown to you.
- Search starts with full text, and agents search in both English and Indonesian words. Search by meaning is added only if real questions show that it is needed.
- Formats first: notes, Markdown, web links as a saved copy, PDF.

### 6. Marketplace

| Stage | What it is | When |
|---|---|---|
| 1. Your shelf | A private catalogue that you own. Corpo lists it, checks it and installs a fixed version. | With the first plugins |
| 2. Your factory | Publish, automatic checks, your signature, updates that show new rights, and a recall button. | When there are about five plugins |
| 3. Open doors | Other people send plugins in. Needs review, waiting time, reports, licences and legal terms. | Only if Corpo becomes a product |

It holds whole boxes, so you can also get a ready-made agent or department there. Plugins from elsewhere come in only through your shelf, after a check. A fixed version and checksum from the first day; a signature from stage 2. Income from a store is not a plan: the research found no evidence for it.

### 7. What each kind of work needs

My judgement for 14 kinds of work, please correct it. The counts are computed.

| Building block | Needed by, of 14 |
|---|---|
| Skills | 13 |
| Knowledge | 12 |
| Own display | 11 |
| Results beyond text | 10 |
| Backup model | 9 |
| Connected plugin | 9 |
| Procedure | 8 |
| Approval for outside changes | 7 |
| Long jobs | 7 |
| Phone notice | 7 |
| Workshop | 7 |
| Schedule or event | 5 |
| Helper on your Mac | 1 |

| Work | Needs |
|---|---|
| Morning brief | Skills, Knowledge, Own display, Backup model, Connected plugin, Phone notice, Schedule or event |
| Market research | Skills, Knowledge, Results beyond text, Backup model, Connected plugin |
| Landing page | Skills, Knowledge, Own display, Results beyond text, Backup model, Procedure, Approval for outside changes, Workshop |
| Building Corpo itself | Skills, Knowledge, Backup model, Connected plugin, Procedure, Approval for outside changes, Long jobs, Phone notice, Workshop |
| iOS app work | Skills, Knowledge, Results beyond text, Backup model, Connected plugin, Procedure, Approval for outside changes, Long jobs, Phone notice, Workshop, Helper on your Mac |
| Automated testing | Skills, Knowledge, Own display, Results beyond text, Procedure, Long jobs, Phone notice, Workshop, Schedule or event |
| Penetration testing | Skills, Knowledge, Own display, Results beyond text, Procedure, Approval for outside changes, Long jobs, Workshop |
| Articles and social posts | Skills, Knowledge, Own display, Results beyond text, Backup model, Connected plugin, Procedure, Approval for outside changes, Schedule or event |
| Educational videos | Skills, Knowledge, Own display, Results beyond text, Backup model, Connected plugin, Procedure, Long jobs, Phone notice, Workshop |
| Motion graphics | Skills, Own display, Results beyond text, Long jobs, Workshop |
| Diagrams | Skills, Knowledge, Own display, Results beyond text |
| Watching a CI/CD pipeline | Own display, Connected plugin, Approval for outside changes, Long jobs, Phone notice, Schedule or event |
| Mail and calendar | Skills, Knowledge, Own display, Backup model, Connected plugin, Approval for outside changes, Phone notice, Schedule or event |
| Planning a new product | Skills, Knowledge, Own display, Results beyond text, Backup model, Connected plugin, Procedure |

### 8. More ideas

| Idea | What it is | When |
|---|---|---|
| While you were away | One short summary on Home: finished, stuck, spent, and what needs you. | Soon |
| Corrections that stick | When you say "not like this", Corpo offers to save it as knowledge or as a change to a skill. | Soon |
| Quick drop | Send an idea, link or photo from your phone. It lands in the right project. | With the phone |
| A door for other tools | Hermes or Claude Code can give work to Corpo, and get results back. This makes the move easier. | Before the big move |
| Outside contractors | Claude Code or Codex works for a department, inside your limits. | To compare in the workshop step |
| Try-outs | Give the same task to two versions of an agent, or two models, and compare the results and cost. | After People |
| Report card | For each agent: cost, rework, stops and your ratings. | After People |
| Budgets | For each project and month, with a forecast before you switch on a schedule. | With the clock |
| Meetings | Three agents discuss one question for a limited time, and write one conclusion. | Later |
| Project templates | Start "new website" or "video series" with the team, knowledge and procedures already there. | After Procedures |
| Shared shelf of materials | Logos, fonts, pictures and music, each with its licence. | With content work |
| Quiet hours and one stop button | No messages at night, and one button that pauses the whole company. | With the clock |

### 9. Second round of ideas (B9 to B13)

The "Today" column was checked in the code. The rest is a proposal.

| Idea | Today | Proposal | When |
|---|---|---|---|
| Speed with many projects and agents | Several agents already run at once, under one shared limit. The queue is first come, first served, so one busy project can hold up the others. | Fair turns between projects, a limit for each project and AI account, and a load test with a fixed target. | Measure at Morning brief, before the server step |
| Agents that talk to each other | Agents in the same step work side by side but cannot ask each other anything. Only the Coordinator passes work on. | An agent can ask a colleague one clear question. You see it in the thread, it counts toward the task limit, the number of questions is capped, and two agents can never wait for each other. | With Procedures, or earlier if real work needs it |
| More people: invite, approval, roles | Corpo has exactly one account. The database allows no second one. | An invite link that expires and works once, then your approval. Roles for the company and for each project. An agent never gets more rights than the person who gave it the work. | Record who did what from People on. Invites after the server step |
| Phone apps | The web app works on phones. Sign-in uses a browser cookie, and live updates stop when the app is closed. | One versioned API for web and phone, a sign-in for each device that you can revoke, push notices without private text, and safe repeats on a bad connection. | API with the server step, apps after it |
| Isolated projects | No agent can run programs yet, so nothing is isolated yet. | You choose it when you create a project. Two kinds: no internet, for unknown files; or only approved targets, for penetration testing. No company keys or knowledge inside, results leave only after a check, and everything can be wiped. | With the Workshop |

Notes for the later plans:

- **Speed:** the queue is `nextQueued` in `server/src/engine/queue.ts`, the shared limit is `atOnce`. The AI provider's own limit on calls at once may be the real ceiling, so measure before changing the database or splitting the server.
- **Talking:** a question carries its files, has a time limit, and its answer is saved. Free group chat between agents is not proposed: the research of 28 December found little general gain from it, and every message costs money.
- **People:** `account` has `check(id = 1)`, and many tables say only "owner". First roles to discuss: Owner, Admin, Member, Viewer. Rights to separate: spend money, approve outside changes, manage keys, install plugins, invite people. Every check happens on the server.
- **Phone:** sign-in is cookie-only, and live updates are Server-Sent Events. The app fetches the current state when it opens; push only says that something waits.
- **Isolation:** a normal container shares the system core with its host, so hostile files need a stronger wall, such as a small virtual machine. Compare options in the Workshop plan. Text from inside stays untrusted, also after it leaves. Penetration tests run only against targets that the owner has the right to test.

### 10. Where I push back

- **This is several products in one.** A platform, a marketplace, an automation tool and a knowledge tool. Building each one fully before using it would repeat what went wrong so far: a strong engine and little finished work. So every step ends with a real job that you use.
- **More agents do not mean better work.** The research from 28 December found that job titles alone do not improve results. Clear ownership, a fresh reviewer and a real test of "done" do. So a department is a bundle of skills, knowledge, rights and budget, and not extra managers.
- **A marketplace is mostly a safety job.** In 2025, 91% of new security holes around WordPress were in plugins. A 2026 check by Snyk found critical problems in 13.4% of public agent skills. Both companies sell protection, but the pattern is clear. Your shelf stays private until the checks are proven.
- **Knowledge can rot.** If agents save whatever they believe, one mistake spreads to every later task. So their facts wait for you, and every fact has a source and a date.
- **Schedules spend money while you sleep.** Each one has its own limit, never overlaps with itself, and pauses after three failures in a row.
- **AI account.** The rules of the z.ai Coding Plan do not allow use from your own app without a written agreement. You know this and chose it. Schedules make the use regular and unattended, so a pay-as-you-go account should at least be the backup.

### 11. Order of work (approved, B17)

| # | Step | What it adds | Proof from real work |
|---|---|---|---|
| 1 | Agents and skills | Agents page, skills, a model and a backup for each agent. The screens are already approved. | A Copywriter with two skills finishes real work, also when the first model is down |
| 2 | Morning brief | The plugin standard, your shelf, the clock and one display, as small as this one job needs. | Seven useful briefs in a row |
| 3 | Knowledge | Knowledge for each project, and a small one for the company. | A second project starts without you explaining things again |
| 4 | Server and phone | Runs without the Mac, with backups and messages. | The brief arrives while the Mac is off |
| 5 | Workshop | Closed-off code space and an agent that builds. | Your landing page arrives as a pull request |
| 6 | Procedures | Saved processes, a second pair of eyes, GitHub with approvals. | Three real changes to Corpo go through Corpo |
| 7 | Your marketplace | Publish, sign, update and recall. Testing, content, motion and CI/CD plugins. | A new kind of work is added without changing Corpo |
| 8 | The big move | iOS app work, videos, and the rest of your Hermes work, one process at a time. | Hermes is no longer needed for a process that moved |

Why this differs from the draft of this afternoon: the morning brief is small, useful every day, and needs no closed-off code space, so it is the cheapest way to prove plugins, clock and display together. The server moves forward, because a clock on a sleeping Mac is not reliable.

**Considered and left out for now:** paid plugins, voice, managers for departments, plugins that change other plugins, a drag-and-drop editor for procedures.

## Risks

| Risk | Answer |
|---|---|
| The platform grows and nothing gets finished | Every step ends with a real job. The next step waits for it |
| The plugin standard is wrong at first | It starts as small as the brief needs, and grows with diagrams, GitHub and testing. Before outside authors it may still change |
| A hostile web page or plugin | Rights for each agent, untrusted marks, approval for outside changes, private shelf |
| GLM-5.4 is too weak or slow for some work | A model and a backup for each agent, and try-outs |
| The two extensions of MCP are new | Test both in the plan before we depend on them |

## Open questions

1. *Answered (B15):* one company with people the owner invites.
2. *Answered (B17):* yes, the morning brief is step 2.
3. Which topics, sources and language should the first brief have? Needed only when step 2 is planned.

## Next step

Step 1 has a plan that waits for approval: `plans/20261230T152343Z-agents-and-skills-plan.md`. No code before that.
