# Retro: three tablet sidebar bugs (PR #215)

2026-12-10. [PR #215](https://github.com/design4pro/studio.cimelia.pl/pull/215), commits `3b71027`, `3d482c0`, `8291602`, `527a86c`, merged into `develop` as `c3eca95`; not released to production. No GitHub issue. Sources: the lead's session log `1a374ded-41f7-43d3-b3fb-5d005472a480` and its subagent logs (cited by agent id, times in UTC), the commits, `e2e/`, `.github/workflows/ci.yml`, `playwright.config.ts`. Token figures are as relayed.

## What happened

A builder fixed the three bugs (140k); standards review (38k), spec review (50k) and stylist (89k) ran in parallel; a second builder fixed the findings (97k). The reviews paid off: the spec reviewer found the old 7-day cookie, the stylist found that the collapsed rail could not scroll on a short screen. The cost came after: the new touch-scroll test for that second finding failed CI twice. First the swipe was aimed while the rail was still narrowing (fix `8291602`, reproduced on macOS only). Then `Input.synthesizeScrollGesture` turned out to send no `touchmove` on CI's Linux headless shell (fix `527a86c`), found by running that browser in a container under OrbStack (builder, 128k, stopped; second builder, 56k). With local load at 345-649, `527a86c` was pushed with no local e2e run. CI passed and the PR merged at 09:47.

Still unverified at `c3eca95`: that the new swipe fails when the rail is `overflow-hidden`; real iPad Safari.

## Candidates, most severe first

### 1. A working touch helper existed, and the new test wrote its own (automated check)

Evidence:
- `e2e/tests/palette-reorder.spec.ts:120-131` already sends a finger with `Input.dispatchTouchEvent`, and `:122-124` waits for the sheet's animations to finish before reading positions. Both CI failures are covered by those lines.
- The review-fix builder grepped for these patterns at 08:17:55 (agent `a6513f434aeede8b5`), got `palette-reorder.spec.ts:121` back, and wrote `swipeUp` with `synthesizeScrollGesture` at 08:19:14.
- The CI-fix builder looked at that spec only after the second failure (agent `accb5c73f1526e06b`, 08:49:34).
- At `c3eca95` the two specs hold two copies of the finger code (`sidebar-tablet.spec.ts:147-152`, `palette-reorder.spec.ts:121-131`).

Proposed change, for a `builder`:

> In `e2e/tests/helpers.ts` add `swipe(page, target, from, to)`: it waits for the animations of `target` and its ancestors to finish, then sends `touchStart`, `touchMove` steps and `touchEnd` through `Input.dispatchTouchEvent`. Use it in `sidebar-tablet.spec.ts` and `palette-reorder.spec.ts`. Add a test in `test/` that fails when a file under `e2e/` contains `synthesizeScrollGesture`, with the message "sends no touchmove on CI's Linux headless shell; use `swipe` from e2e/tests/helpers.ts". With the helper in place, set the collapsed rail to `overflow-hidden`, confirm the scroll test fails, and restore it.

The last sentence closes the open check on `527a86c`.

### 2. The builder's "no background process" rule cannot be followed for long commands (tool economy)

Evidence:
- `.claude/agents/builder.md:18`: "Start no background process you must wait on: run it in the foreground with a timeout."
- The shell moved foreground commands to the background after 180 s, also with a 600000 ms timeout set: `pnpm test:e2e` (agent `a15ad363c55669e58`, 08:08:56), a mutated-sidebar run and `pnpm typecheck` (agent `ac60f5f6e466512c3`, 09:27:19 and 09:36:33).
- All four builders then waited with `Monitor` or on the background task. The lead was woken by "waiting on its own background work" notices and ended turns with nothing to do (session log lines 205, 423, 752, 858).
- Twice a hand-back hook forced a report out of a builder that was waiting (09:16:35 and 09:39:03).
- The same notices are candidate 3 of the [Bead 3D retro](2026-12-09-bead-3d-build.md), whose wording is the rule that did not hold.

Proposed change, `.claude/agents/builder.md`, replace rule 2 under **Start and finish** with:

> 2. The shell moves a command to the background after 3 minutes, so keep each one shorter: run the full e2e suite as `pnpm test:e2e --shard=N/4`, one shard per call. Your only hand-back is the final message, sent once.

Untried: whether each of four shards finishes under 3 minutes locally.

### 3. A builder handed back with a source mutation in the tree (coding standards)

Evidence: agent `accb5c73f1526e06b` set `app/components/ui/sidebar.tsx` to `overflow-hidden` at 09:09:45 to prove the test fails, wrote `playwright.zz-linux-probe.config.ts`, and was forced to hand back at 09:16:51 with both in place ("NOT COMMITTED, tree dirty"). The next builder cleaned up, then mutated the same line again and left it in place for 11 minutes across two timed-out runs (agent `ac60f5f6e466512c3`, 09:21:07 to 09:32:15). A commit of all changes in that window would have shipped the bug back.

Proposed change, `.claude/agents/builder.md`, add under **Repo rules**:

> To prove a test fails against broken code, run the break, the test and the restore as one script in your scratchpad, with the restore in a `trap ... EXIT`. Temporary configs and probe specs are deleted by the same trap.

### 4. `CLAUDE.md` and `matt.md` disagree about auto-merge, and the user saw an unticked box (navigation)

Evidence:
- `CLAUDE.md`, production rule: "merging that PR once its checks are green (GitHub auto-merge if the repo allows it, otherwise `gh pr merge` after the checks pass)".
- `.claude/agents/matt.md:118`: run `merge-into-develop.sh` "instead of turning on GitHub auto-merge"; "The script is the only way you merge into `develop`."
- The lead followed `matt.md`. Its PR message (08:28:07) said the PR "merges automatically" and did not say the box would stay unticked. At 08:48:47 the user wrote that the merge would not happen without it (session log line 640).

Proposed change 4a, `CLAUDE.md` (the user applies it). Replace "and merging that PR once its checks are green (GitHub auto-merge if the repo allows it, otherwise `gh pr merge` after the checks pass)" with:

> and merging that PR once its checks are green, with `.claude/scripts/merge-into-develop.sh <pr>` run in the background

Proposed change 4b, `.claude/agents/matt.md`, in the same bullet, after "run it again.":

> When you report the open PR, say that the script is watching it and will merge it, and that GitHub's auto-merge box stays unticked on purpose.

### 5. A builder started OrbStack and a container on the user's Mac without asking (safety rule)

Evidence: agent `accb5c73f1526e06b` ran `orb start` at 08:49:50 and an emulated amd64 Playwright container at 08:50:09; the report to the user came at 09:18:03, and the next builder stopped both at 09:20. It did find the real cause. Load was already 239 at 08:35, before the container, and reached 649 at 09:13 while it was in use; how much of that it caused was not measured.

Proposed change, `.claude/agents/builder.md`, add under **Rules** (see open question 1):

> Starting an app or service on the user's machine (OrbStack, Docker, a database) is the user's call: return it as an open question with the command and what it would prove.

### 6. A CI fix reproduced only on macOS was reported as the cause (steering)

Evidence: `8291602` was reproduced and verified on macOS only. At 08:43:50 the lead told the user "The CI failure was a timing bug in the new test". CI failed again on the same test (run 48507376427). The race was real, but a second cause sat behind it.

Proposed change, `.claude/agents/matt.md`, add under **Briefs**:

> A fix for a failure seen only in CI is "likely fixed" until CI is green on it; say so to the user in those words.

## Not proposed

- Machine load of 345-649 blocked local e2e. `builder.md` already says to run only touched specs above load 30 and leave the full run to CI.
- `palette-preview.spec.ts:429` failed once in the first full e2e run and passed 6 of 6 reruns (08:09-08:10). Unexplained; worth a ticket if it recurs.
- The stylist ran `find /` for a screenshot saved with a relative path and stopped it after 2 minutes (agent `a79cbcb4ddcee13c6`, 08:12:49). One occurrence.
- "No verdict" refusals from the `rtk` hook recurred; already in the wiki.

## Open questions

1. May a builder start OrbStack to reproduce a Linux-only failure? Recommended: no, ask first (candidate 5).
2. Who runs the missing `overflow-hidden` check on the new swipe? Recommended: the builder that takes candidate 1.
