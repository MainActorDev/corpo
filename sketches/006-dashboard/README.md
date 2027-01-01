# Round 006: Home as a dashboard, two designs

Open `index.html`. The striped bar on top is not part of the app: it switches design, state and theme. Every state has an address, such as `#/a/busy` or `#/b/large?theme=light`.

| | A, Overview | B, Control room |
|---|---|---|
| What you see first | Four number cards. Below them what needs you on the left, and the spending of 14 days on the right | One line of numbers with a small spending chart. Below it the day of each agent from midnight to midnight, and beside it what needs you |
| Best at | Seeing all of Corpo in one look. The spending chart is large and has a scale | Seeing who did what, when, and what a schedule starts later today |
| Weak at | It does not show when something ran. Problems stand at the bottom, and only their number is on top | Most runs take a few minutes, so their bars are small in a day of 24 hours. Without schedules the afternoon is empty. Of 30 agents it shows 7. The page is longer |
| Phone | One column in the order of weight | The same, and the lanes become a list: what starts later, and what ran |
| First view at 1440 x 900, normal morning | Needs you, numbers, spending and live runs are complete | The same |
| First view, large company | 5 of 12 live runs | 3 of 12 live runs |

All cards below the first view are the same in both designs: live runs, agents, recently finished, projects, coming up, problems.

**Recommendation: A.** You asked for a dashboard to oversee everything. A answers your questions in the order in which they matter, it looks full with 22 tasks and stays calm with 200, and nothing in it depends on how the day went. B is the better tool for the one question "who did what, when". A smaller form of its lanes is on the Company page already.

Both designs work as they were described. Neither had to change.

## States
`busy` (a normal morning), `calm`, `large`, `new`, `first-day`, `over` (the limit of the day is reached), `no-price` (one of two models has no price), `no-price-all` (no model has a price), `away`, `longest`.

In `large`, "12 live" is 10 that work and 2 that wait, because Corpo lets at most 10 agents work at once.

## What each number is counted from
| Card | Counted from |
|---|---|
| Needs you | Open rows of `question`, and rows of `schedule` with `paused_at` |
| Working now | Rows of `task` with the state "working", and "queued" for those that wait for a place. The most at once is in `setting` |
| Finished in 7 days | `task` with the state "done", by `updated_at`: today and the six days before. The week before counts up to the same time of day, so both are equally long |
| Spent today | `spend` of today, with calls that run now at their highest possible cost, as the limits count. Yesterday up to the same time comes from `created_at` |
| Problems | `task` stopped in the last 7 days, `model.rest` that is not over, `agent.paused_at`, and the limit of the day |
| Spending | `spend` by `day`, 14 days. The dashed part is held for calls that run now |
| Live runs | `task`, `run` and `message` for the current step, `spend` for the cost |
| Projects | `task` and `spend` of the last 30 days for each project. The last activity is the newest change of a task |
| Agents | The same for each agent. The Coordinator has cost and no tasks, so its two fields stay empty |
| Coming up | `schedule`: the next day and time of each one that is on and whose agent is not paused |
| Recently finished | The newest 6 of `task` with the state "done", with the first file of `file_version` |
| Today (B) | Every `run` that touched today, its cost from `spend`, and the starts of `schedule` that still come today |

The cost of the Coordinator is part of every sum, but its turns are not counted as tasks.

## Proposals beyond the task
1. The fourth number is **Problems**. Without it the first view of A would say nothing about "Is anything broken?". Its small bars show the stopped tasks of each day, and a click jumps to the card.
2. Whatever is empty becomes a part of one line: "Nothing needs you", "Nobody is working", "No problems in the last 7 days". No card is there for nothing.
3. Your own answer to a question opens with a button, so that a card is half as high.
4. A question shows its day too. Today the app shows only the time, also when the question is three days old.
5. Home shows whole cents. The page of a task keeps every digit.
6. With "back" you come to the same place on Home, and the link you used has the focus.
7. On the first day a sentence stands in place of a chart with one bar.
8. While the server is away, the bar says "Last known state" before the time.
9. B has a lane for the Coordinator too, in grey, because it works and costs money. Its bars lead to the project chat.
10. The state `no-price-all`, because a plan without a price for each call is common.

Ideas that are not drawn: a page with all finished work, and one with all schedules; lanes that show only the working hours; one project at a time.

## What the API does not have yet
`src/missing.ts` has the types. Everything can be counted from tables that are there. No migration is needed for the numbers.

1. **One answer for the dashboard**, `/api/dashboard`. Today `/api/home` has questions, live runs and five finished tasks. From many answers the numbers would be from different moments.
2. Finished and stopped tasks by day, with the week before.
3. The cost for each project. `/api/spend` has it by day, by agent and by model.
4. What yesterday had cost at this time.
5. The next starts of all schedules. Today each project is asked on its own.
6. Why a task was stopped. It is in its last `question`. And since when an agent is paused.
7. The cost of each run, runs that began yesterday and ended today, and the starts that still come today (only B).
8. A page for "all finished work" and "all schedules". So those two cards say "newest 6 of 169" and have no link to all.

**What is expensive to count:**
- Each model call changes the cost, and each change would count the whole dashboard again. This is the real cost. Count it at most once every few seconds.
- `run` has no index on its times, so the lanes of B read the whole table. They need an index on `ended_at`.
- `task` has no index on `updated_at`, so the finished and stopped tasks read all tasks. That is fine for thousands.
- The cost for each project joins 30 days of `spend` with `task`. It uses the index on `day`.

To settle before the build: a turn of the Coordinator takes one of the places too. In the sample none runs at this moment. The server should count it in "Working now" and show it under live runs, or the two numbers will not agree with the limit.

## Small faults of the app that this round found
`src/patches.mjs` has the change for each.
- Times follow the time zone of the browser, and the limits follow the one in the settings. In the sketch all times follow the settings.
- A choice with a very long word runs out of its button (`QuestionCard.vue`).

## Sample
One invented pottery studio on Saturday, 2 January 2027, 10:30 in Jakarta. Everything is counted in code from the one list of tasks in `src/data.ts`. An answer changes that list, so every number follows. A task that goes on after an answer works on and never ends.

## Build and check
`sh src/build.sh` needs the packages of `web/`. The sketch runs the real pages of `web/src` with a stand-in server (`src/server.ts`). `src/patches.mjs` lists each line it changes in them, and the build stops when one no longer fits. The charts are plain SVG, and there is no new package.

All checks use the installed Chrome:
- `node src/check/screens.mjs`: every state at 1440, 1280, 768 and 390, dark and light, the first view, the order on a phone, and where each link leads
- `node src/check/numbers.mjs`: counts every number again from the list, with code of its own, also after an answer and with a browser in New York. It fails on a digit that nobody counted
- `node src/check/clicks.mjs`: answers, rows, chart and lanes with mouse and keyboard, the way back, and the focus after each step
