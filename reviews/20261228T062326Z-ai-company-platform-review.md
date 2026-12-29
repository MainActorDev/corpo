# Review: AI Company, first version

- Plan: `plans/20261228T062326Z-ai-company-platform-plan.md`
- Reviewed: r1. Fixes applied in r2 (SHA-256 starts with `67150e67af02827e`), then the changed text was checked again.
- Reviewer: the plan's author, using the plan-review checklist against Steward `f835a94e`. Not an independent reviewer.
- **Verdict on r2: ready for implementation once the owner approves.** The six provisional choices in section 11 are the owner's to confirm.

## Findings in r1, all fixed in r2

| # | Severity | Finding | Evidence | Fix |
|---|---|---|---|---|
| F1 | High | Steward repeats a failed call up to three times by itself, so one reservation could be billed four times | `src/provider/types.ts:120` | Repeats off; each repeat is a new call with its own reservation |
| F2 | High | A crash during a model call loses its cost, so the money limit could be passed | the prototype kills there, but counts no money | The reservation is saved first and counts as spent if no answer arrives. New stage 1 test |
| F3 | High | The Designer was to see pictures in the middle of a run, which Steward can't do | `src/loop.ts:107`, `:134`, `:185` | Two runs: write, then improve with the pictures |
| F4 | High | The backup leaves out the master key, so a lost server would also lose every saved key | plan section 5 | The owner keeps a copy; the restore test uses it |
| F5 | High | A hostile page could make an agent send project text out inside a web address | the page-reading tool as described in r1 | Only links from search, from pages already read, or from the owner |
| F6 | Medium | Files on disk can't join a database transaction | r1 rule 2 | Content first under its checksum, then the record |
| F7 | Medium | Three planned updates in a row would have looked like three crashes | r1 rule 3 | Only starts without a new saved step count |
| F8 | Medium | Stage 3 needs a place to enter keys, but settings came in stage 5 | r1 stages | Those settings pages moved to stage 3, Needs you to stage 2 |
| F9 | Medium | Showing agents' pages safely needs a second web address | plan section 4 | Added to the owner's list |
| F10 | Medium | The owner gets no message outside the app when an agent needs him | mockup settings | Stated openly in section 6 as later work |

## Coverage

- Every row of the accepted concept is in section 2 or 4. Trial findings F1 to F11 map to: coordinator and one place to write (F1, F11), restart (F2, F7), handoff with files (F3, F4, F6, F8), plain questions (F5), pictures and the owner's pick (F9), limits (F10).
- Every mockup screen has a row in section 6.

## Not proven yet

- The prototype used a scripted model, one worker and no server. Stage 1 repeats it on the real code.
- No GLM-5.4 pay-as-you-go call was made. Its tool use, its real cost and the Designer's taste are unknown until stages 3 and 4.
- The server size is an estimate.
- Prices and terms were read on 2026-12-29 and can change. Copies of the z.ai pages are in `research/20261229-plan-premises/zai/`.
