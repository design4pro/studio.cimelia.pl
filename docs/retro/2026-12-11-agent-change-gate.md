# Retro: agent change gate (2026-12-11)

Session `3d5107a4`, spec #231, PR #237, merged into `develop` as `41ab63c`. Log references name the agent run and a line of its `.jsonl`; "lead" is Matt's own log. File and line references are at `41ab63c`.

## What happened

- The user asked what we could use from microsoft/FreeHand and microsoft/SkillOpt, then "design it": glossarist prep, claude-code-guide, spec-writer (#231). One question reached the user (the run budget). Then "Yes, build it": builder, standards and spec reviewers, warden, a fix builder, PR.
- The spec had two wrong commit facts. The builder found the first, the spec reviewer corrected its replacement and found the second.
- The isolation in the design was a list of denied command texts. The builder said it was not a sandbox; warden rated it high risk. The fix builder moved replays into the OS sandbox. Nothing was exposed: the gate had not run on real cases.
- CI passed on all checks. The sandbox is still unverified, and no real gate has run.

Agent runs by tokens (from Matt's brief): fix builder 166k (30 min), builder 159k (62 min), warden 110k, claude-code-guide 107k, spec reviewer 97k, glossarist 92k, standards reviewer 66k, spec-writer 55k.

## Candidates, by severity

### 1. A security design was accepted automatically, and security review came after the build

Category: process (`.claude/agents/matt.md`) and coding standard (judgement).

Evidence: the glossarist tagged its isolation question `[SECURITY]` and recommended an allowlist (glossarist log line 128, Q6). Matt asked the user only about the budget; that question stated "push, GitHub and Cloudflare commands blocked" as settled (lead line 258). #231 decision 5 was accepted automatically with "runs cannot reach GitHub, Cloudflare or secrets", although `matt.md:84` lists "security or auth design" as a one-way door. `matt.md:71` places warden after the reviewers. Warden then showed that `git -c alias.x='!...'` and `pnpm exec gh` pass the list, with the user's credentials in reach (lead line 800). The rework was most of a 166k fix run.

Proposed change, `.claude/agents/matt.md`, append to the "Side stages" paragraph:

> When a design says that something is contained (an agent or script cannot push, spend, read secrets or reach a service), brief `warden` on the design before `spec-writer` publishes, and ask the user that question: it is security design, a one-way door.

Proposed change, `CODING_STANDARDS.md`, Data and security:

> - A claim that something is contained names what enforces it below the model: the OS sandbox, a server-side permission or a missing credential. An allow or deny list that matches command text steers an agent and contains nothing: `git -C . push` gets past `Bash(git push *)`.

### 2. The security fix went to the PR without a second look (second session running)

Category: process (`.claude/agents/matt.md`).

Evidence: the fix builder handed back at lead line 959 with new sandbox settings, a new checkout method and front matter checks, stating "enforcement UNVERIFIED". Matt pushed at lead line 995. Warden and both reviewers last saw `397837d`. The same gap is candidate 4 of the [signup limits retro](2026-12-11-signup-limits.md); its proposed line is not in `matt.md`, and its list does not name sandboxes.

Proposed change, `.claude/agents/matt.md`, append to Close-out step 4 (replaces the line offered in the signup limits retro):

> When the fix changes auth, rate limits, a deploy check, a query on user data, a sandbox or a permission list, resume `warden` with the tip it last saw as the fixed point before the PR.

### 3. Matt's own instructions never mention the gate

Category: navigation pointer.

Evidence: `matt.md:107` says an approved instruction change goes to a fresh `builder`, with no step between. The gate step is only in `docs/agents/README.md` (section "Agent change gate"). The builder proposed the line (lead line 626); #231 asked for the README only.

Proposed change, `.claude/agents/matt.md`, append to Close-out step 7:

> Before a change to `.claude/agents/`, `CLAUDE.md` or `CODING_STANDARDS.md` merges, offer the user the agent change gate (`docs/agents/README.md`, "Agent change gate"). It spends money, so it needs their yes. Until the sandbox probe in that section has passed, offer the probe instead.

### 4. The script tests never run in CI

Category: automated check that exists but is unwired. List L, so the user merges.

Evidence: `.github/workflows/ci.yml` runs no file under `.claude/scripts/`. Three test scripts are there (`test-agent-change-gate.sh`, `test-merge-into-develop.sh`, `test-watch-release.sh`); the first reported "all 252 checks passed" locally only (lead line 959). `merge-into-develop.sh` decides what agents may merge, and `.claude/**` is not in List L.

Proposed change, `.github/workflows/ci.yml`, job `test`: add `fetch-depth: 0` under the checkout step's `with:` (the gate test reads old commits by sha), and after the "Test" step:

```yaml
      # Tests of the agent team's scripts. They use fake CLIs and spend nothing.
      - name: Agent script tests
        run: for t in .claude/scripts/test-*.sh; do bash "$t" || exit 1; done
```

Unverified: that the three scripts pass on the Linux runner (they have run on macOS only), and that `test/deploy-workflow.test.ts` accepts the new step.

### 5. Cached "before" runs survive a change to the gate script

Category: automated check (a bug in the gate). Fix before the first real gate.

Evidence: `cache_key` (`.claude/scripts/agent-change-gate.sh:443-450`) hashes the base instruction files, the case file, the fetched inputs and the Claude Code version, not the script. A changed sandbox setting, allow list or deny list would compare old "before" runs with new "after" runs. Named by the fix builder, confirmed by reading the function.

Proposed change, `.claude/scripts/agent-change-gate.sh`, in `cache_key`, after `cat "$1"`, with a test that an edited script misses the cache:

```bash
    shasum -a 256 < "$HERE/agent-change-gate.sh"
```

### 6. A wrong commit range passed the spec-writer's check

Category: judgement rule (`.claude/agents/spec-writer.md`).

Evidence: the glossarist took `3c23fe1`, the tip named in the Phase 6a retro, as the diff that holds the bug (glossarist line 128); Matt's brief passed it on. `3c23fe1` contains the fix `27ed59a` (`git merge-base --is-ancestor 27ed59a 3c23fe1` exits 0). The spec-writer ran `git log --oneline -1` on six commits and reported "all six exist, and the case evidence matches" (spec-writer lines 40 and 120). It also passed "both fixed in `4874f8f`", where the coarser mesh came in `e7e60c0`. The gate's own test now asserts the order for cases A and B (`test-agent-change-gate.sh:769-773`), which candidate 4 would run.

Proposed change, `.claude/agents/spec-writer.md`, append to the first paragraph of "Job":

> A commit the spec says holds a bug, or fixes one, is checked by content: `git merge-base --is-ancestor <fix> <commit>` exits 1 for a commit that still has the bug, and `git show <fix> --stat` shows the files the claim names. That a commit exists proves neither.

### 7. One `pnpm test` run still overloads the machine

Category: config. Repeat of candidate 1 of the [signup limits retro](2026-12-11-signup-limits.md), not applied at `41ab63c` (`vitest.config.ts` sets no worker limit).

Evidence: builder line 875 started `pnpm test` shortly after a load of 22 (line 871); at its end the load was 225 and 5 files had failed on timeouts (line 889). e2e was then not run. The fix builder's later run passed at normal load (5349 passed, lead line 959).

Proposed change: the one already offered there (`maxWorkers` in `vitest.config.ts`, List L).

### 8. The rtk hook still gets Bash calls refused

Category: tool economy. Repeat of candidate 2 of the [signup limits retro](2026-12-11-signup-limits.md).

Evidence: 8 "gave no verdict" refusals: lead 2 (lines 78, 115), builder 2 (lines 94, 501), fix builder 2 (lines 131, 133), spec reviewer 1 (line 80), standards reviewer 1 (line 36). The builder, fix builder and spec reviewer hand-backs do not mention them. This retro run hit 3 more.

Proposed change: the one already offered there (the user removes the rtk `PreToolUse` hook on Bash, or runs this repo outside auto mode).

### 9. #231 is open, built, and still labelled `ready-for-agent`

Category: tracker hygiene. Low.

Evidence: at the time of this retro #231 is open with `ready-for-agent`; its two open boxes both need the user's yes for a paid run. `CLAUDE.md` has Matt pick the next task from `gh issue list --label ready-for-agent`. The body still holds both wrong commit facts; only the comment corrects them.

Proposed change, a tracker write by Matt:

> `gh issue edit 231 --remove-label ready-for-agent --add-label ready-for-human`

## Noted, no change proposed

- `@` imports in a candidate `CLAUDE.md` are not checked (fix builder, unverified as a risk). Warden read in the docs that imports from outside the checkout do not load in a new `-p` folder.
- The reviews earned their cost: the spec reviewer and warden each found what the build's 177 passing checks did not.
- The Context7 monthly quota was exhausted again (builder line 104); the signup limits retro already offers a fix.

## Open questions

1. Run the sandbox probe (one real run, $0.50 cap)? Recommended: yes, before any gate. Without it the containment claim is read from docs only.
2. Run a first real gate (up to $25) after the probe passes? Recommended: only with candidate 5 fixed, and with an instruction change the user actually wants, such as a denied-command rule in `builder.md` with target C.
