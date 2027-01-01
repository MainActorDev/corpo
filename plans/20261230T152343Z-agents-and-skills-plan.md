# Step 1: agents and skills

- Status: **r1, approved by the owner on 2026-12-30** ("yes"), with the package `yaml` for stage 2. Stages 1 to 3 are merged, and the proof of stage 4 is met (section 8). For the skill pages the owner picked design A on 2026-12-31 (`sketches/004-skills/`), with the additions in its README.
- Source: `plans/roadmap.md` step 1; brainstorm B2, B5, B11, B16, B17; approved screens in `sketches/003-technical/` (Company, agent profile, Hire)
- Code read at `872afe3`; numbers from the owner's database, read only, on 2026-12-30

## 1. Goal

The owner makes a new agent in the app, gives it skills that he can set up, and it does real work. When its AI model is down or out of credit, a backup goes on.

**Done when** a Copywriter that the owner made, with two skills, finishes a real task in each of two projects, and one of them while its first model cannot be used.

## 2. What is there today

| Fact | Where | What follows |
|---|---|---|
| Agents belong to the whole company. There are four, and no page can create or edit one | `server/src/agents/first.ts`, `engine/make.ts` | The table can stay; pages and rules are missing |
| The Coordinator finds an agent by its name, without looking at capitals. Nothing keeps names unique | `engine/coordinator.ts` (`check`), `makeAgent` | Two agents with one name would get each other's work. Names must be unique |
| Instructions are read again at every start of a run | `engine/runner.ts` (`#attempt`) | An edit would change a task half-way. A task must keep what it started with |
| Coordinator and Designer are special in the code | `builtin` in `coordinator.ts`, `designer.ts` | They can be edited, but a copy would not work the same |
| The model is looked up before every call | `models/store.ts` (`forAgent`) | A backup fits exactly there |
| 7 of 13 questions to the owner came from an empty AI account. Corpo already tells that apart from "too busy" | `models/refusal.ts`, `engine/failures.ts` | This is the main case for a backup |
| The only saved model, GLM-5.4, is now marked as able to read pictures | `model.images = 1` | Sending pictures to another model is not needed now |
| Every change by the owner is stored as "owner" or not at all. There is one account | `account` has `check(id = 1)`; `event` has no person | Record the person now, invite people in step 4 |
| A request to the server may have at most 256 KB | `server/src/app.ts` | Importing a skill needs its own, larger limit |
| Of 343 skills in the owner's Hermes, 312 have a main file of 64 KB or less; 215 bring other files, 66 bring programs | counted | Limit of 64 KB; other text files are needed; programs cannot run before step 5 |

## 3. How it works

### Agents

- **Create** from "Write your own", from a ready-made Copywriter, or as a copy. **Edit** name, one line about it, instructions, department, model, backup, limits.
- **Pause:** gets no new work, open work goes on. **Delete** only when it never had a task; otherwise its history would lose its author.
- Departments are a name to group by, and optional.
- Every save makes a new version. "Go back" makes a new version from an old one. The four first agents also have "Corpo's original".
- A task keeps the version of the agent and of its skills from its first start to its end. Access to plugins, pause and model still count at once, because those are for safety and repair.
- Limits for one task (time, tokens, money) can differ for each agent. Empty means the limit of everyone.
- Coordinator: can be edited, not paused, copied or given skills. Designer: can be edited and get skills, not copied.

### Skills

- A skill is a folder in the open **Agent Skills** format: `SKILL.md` with a name, a description and the text, plus other files.
- **Write** one in the app, or **import** a folder or a single file. The owner sees all of the text before he saves. Invisible characters are removed, and the page says how many.
- **Settings:** a skill can bring a small form, in an extra file `corpo.json` in its folder. Kinds: text, number, choice, yes or no; at most 10. Other tools ignore that file, so the skill stays portable. The filled-in values belong to the agent, not to the skill. The agent gets them as a list after the text of the skill; the text itself is never changed.
- **For each agent:** on or off, its settings, and when it is used:
  - *When it fits* (normal): the agent sees name and description, and opens the skill with a tool.
  - *Always:* the whole text is in its instructions. At most 60,000 characters for all of these together.
- The thread shows which skills were opened, with version. It also shows when none was opened.
- A skill never gives rights. If it asks for tools or programs, the page says "Corpo cannot do this yet", and the agent is told the same.
- Limits: main file 64 KB, 100 files, 1 MB in total, text files only. Others are listed as left out.

### Backup model

- A default backup for everyone, and for each agent: "same as everyone", another model, or none.
- Corpo switches when the first model has no credit, does not accept the key, has no key, is not known, is still too busy or cannot be reached after the normal tries. Always between two answers, never inside one.
- It does **not** switch when a service refuses the content, or when a limit of the task is reached.
- Before the switch it checks that the history fits into the backup. If not, it asks.
- The task stays on the backup until it ends, and the thread says so. "Try again" goes back to the first model. Other tasks try the first model again after 5 minutes, or 30 minutes for credit and key.
- If the backup fails too, the owner gets one question that names both.
- A more expensive backup is allowed, because the owner picks it; the form shows both prices side by side. This replaces "ask before every move to a more expensive model" from the brainstorm, which would stop work at night. The limits of the task count both models.

### Who did it

A `person` record, with only the owner in it. Every change made in the app stores that person; work that Corpo starts itself stores none; older events stay without one. Invites, roles and a second account are step 4.

## 4. Screens

| Screen | Source | Differences from the approved picture |
|---|---|---|
| Company | approved | "Used today" has no daily maximum. Tools show names, because allow, ask and deny do not exist yet. Departments only when there are some |
| Agent profile | approved | No "Give it a task": work goes through the project chat. No "Add 10 min" while it runs. No temperature or context edit. New: skills, backup, versions, pause |
| Hire an agent | approved | Offers Copywriter, a copy, or your own; the other examples need plugins that do not exist. No time for one day. New: skills, backup |
| Skill list and skill page | design A in `sketches/004-skills/` | Picked by the owner on 2026-12-31. After his first real use, on the same day: skills are given to an agent only on the page of the agent and when it is hired. The skill page only shows who uses it, and leads there. Skills stand first in the right column of the profile |
| Settings, AI models | exists | New: the backup for everyone. The backup of one agent is only on the page of the agent |

Company comes into the main menu, at its place in the approved design. Skills are a second tab there, unless the picked sketch says otherwise.

## 5. Stages

Each stage is one pull request, with all checks green and the owner's yes before the merge. Each can be used alone.

| # | Stage | Contains | Done when |
|---|---|---|---|
| 1 | Agents | Database: person, agent versions, department, pause, limits. Company, profile, Hire | A new agent gets work through the chat in both provider formats. An edit during a task does not change that task, also after a kill. Two names that differ only in capitals are refused. A paused agent gets nothing new. Every changing route stores the person. The upgrade runs on a copy of the owner's database and keeps every row |
| 2 | Skills | Two sketches, then database, import, editor, settings, tools, thread | An imported skill comes back out unchanged. The same skill with two settings gives two agents different text. A new version does not touch an open task. A path that leaves the folder, a too large folder and invisible letters are handled. No skill can give access to a tool |
| 3 | Backup model | Choice, switch, rest time, thread, question | For each reason above: the switch happens, or does not, as written. A kill during the switch loses and repeats nothing. Costs are booked on the right model. The history that does not fit leads to a question |
| 4 | Proof | Real work, no new features | Section 1 "Done when". The report shows cost, time, opened skills and every question that Corpo asked |

Order: agents first because skills and backup belong to an agent. Skills second because they are the owner's main wish.

## 6. What the owner does

| What | When |
|---|---|
| Approve this plan, and one new package: `yaml` (ISC licence, no dependencies of its own), to read the head of `SKILL.md`. The exact version follows the 7-day waiting rule of the repository | now |
| Pick one of two skill sketches | before stage 2 |
| Add a second AI provider with credit | before stage 4 |
| Update his running Corpo after each merge, with a copy of `data` first | each stage |
| Choose the two real tasks for the Copywriter | stage 4 |

Stages 1 to 3 make no real AI calls. Stage 4 does, in the owner's Corpo and inside its limits.

## 7. Risks

| Risk | Answer |
|---|---|
| The agent does not open a skill that fits | "Always" for important skills; stage 4 counts how often it happened |
| An imported skill contains hostile instructions | Full text before saving, no rights through a skill, only the owner can add one |
| Skills from Hermes speak of tools that Corpo lacks | Shown on the page and told to the agent. Programs come with step 5 |
| A backup writes in another style in the middle of a task | One switch for each task, shown in the thread |
| A failed call may still be billed | It keeps counting toward the limit, as today |
| The Designer still draws only pages A and B | Known, not part of this step |

## 8. Left out on purpose

| Item | Where it goes |
|---|---|
| Work that waits for credit and goes on by itself, without a backup | Step 2, it needs the scheduler |
| Limits for a day for each agent | Step 2, together with budgets |
| Pictures to a model that can see; a panel of models | When real work needs it. The model of today reads pictures |
| Skills for a whole department | When there are enough agents to need it |
| Allow, ask and deny for each tool; plugin rights | Step 2 |
| Running programs of a skill | Step 5 |
| Invites, roles, second account | Step 4 |
| A Designer for other kinds of design | Not planned yet |
| Try-outs and a report card for agents | After step 1 |

## 9. Self-review

Checked against the code and the roadmap on 2026-12-30. Changed because of it:

1. Unique names were missing. Without them the Coordinator can give work to the wrong agent.
2. An edit would have changed running tasks. Now a task keeps its versions.
3. A copied Designer would look right and work wrong. Copying it is not offered.
4. Sending pictures to another model was planned, but the saved model reads them now. Moved out.
5. The approved screens show controls that nothing stands behind. They are listed in section 4 and not built as dead buttons.

## 8. The proof, on 2026-12-31 and 2027-01-01

Done in the owner's Corpo with GLM-5.4. Cost and time are those of the Copywriter alone.

| Task | Project | First model | Skill opened | Cost | Time | Questions |
|---|---|---|---|---|---|---|
| Text of the landing page | landing page | worked | none, none fits | $0.15 | 5.5 min | 0 |
| Announcement of the backup model | landing page | worked | none, none fits | $0.23 | 6 min | 0 |
| Release note | release notes | could not be reached, the backup did the work | `release-note`, by itself | $0.06 | 1.5 min | 0 |
| The same note, sent back by the Coordinator | release notes | left out after the failure, the backup did the work | `release-note`, by itself | $0.03 | 0.7 min | 0 |

- The Copywriter had two skills for the release note and left `short-post` closed, which is right.
- **Found:** the Coordinator sent the note back because of the closing line that the skill asks for. It did not know about skills. It now gets the rules and settings of the skills that were used. Tried with GLM-5.4 on 2027-01-01: the Copywriter forgot the line, the Coordinator sent the note back to add it, and then accepted it.
- **Not tried with a real service:** a first model that fails in the middle of a task, or that has no credit. The first model was a made-up address.
- The landing page text needs three corrections before it is used: who gets work, the account of the demo, and services without a key.
