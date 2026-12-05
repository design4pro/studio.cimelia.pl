# Proposal 2026-12-04 (after staging): lessons from R13

Status: **proposed, nothing applied.** Source: R13 `docs/retro/2026-12-04-studio-staging.md` (§5 rework, §6 candidates 1–12, §7 Recurring), with R1–R12 and `docs/agents/lessons.md` (L1–L34). Every before-text below was read from today's files.

**Approve by number**, for example "apply 1–10 of 2026-12-04-after-staging". Numbers are stable.
- **1–10:** I apply these when the chief quotes your words.
- **U1, U2 (`CLAUDE.md`):** need you directly (paste them in, or tell me in your own message).
- **H-notes:** settings and hooks, for you to apply. I never change them.

## Summary

| # | Pri | Change | Target(s) | Evidence | R13 cand. |
|---|---|---|---|---|---|
| 1 | high | The agent the user talks to runs production writes; the deployer prepares, reads and records | `deployer.md`, `chief.md`, `chief-playbook.md`, `planner.md`, `README.md` | §5.1 (Y6, Y14, Y9, Y8, Y10b re-routed) | 1 |
| 2 | high | **Sweep**: a method for "a refuted claim is fixed at every use" | `chief.md`, `planner.md`, `verifier.md`, `deployer.md` | §5.8 L58; §7.2 (3rd: R4, R9, R13) | 4 |
| 3 | high | A full-replace body starts from the live read | `deployer.md` | §5.9 Y10b v1 | 3 |
| 4 | high | Chief reads event state only after the trigger; host-only failures get read-only evidence before a local repro | `chief.md` | §5.10 Y11; §7.3 (L27 broken) | 5 |
| 5 | med | A provided leak check, so nobody writes a grep that names secrets files | new `docs/agents/tools/leak_check.py`; `chief.md`, `deployer.md`, `tester.md` | §5.11; §7.4 (4th: R1, R6, R2, R13) | §7.4 |
| 6 | med | Capture live output before code or bodies that depend on it (account plan, error text) | `planner.md` | §5.3 (422), §5.5 (P30-live 403) | 2, 10 |
| 7 | med | A probe claim names the inputs it covered; self-tests stub or space live calls | `tester.md` | §5.4 P48d; §5.7 10429; §7.6 (2nd) | 8, 9 |
| 8 | med | Scripts that hold a secret get a shell threat model in the plan | `planner.md`, `security-auditor.md` | §5.2 (3 loops); §7.5 | 7 |
| 9 | low | User-run scripts are loud and rerunnable | `planner.md` | §5.10 Y11 runs 1, 2 | 6 |
| 10 | low | Password-manager overlays block extension screenshots | `browser-checks.md` | §5.6 Y8 | 11 |
| U1 | high | Production actions: the agent that hears the yes runs them | `CLAUDE.md` (you directly) | as 1 | 1 |
| U2 | med | CI line is stale: `deploy.yml` deploys on merge | `CLAUDE.md` (you directly) | §1 run 47430726199 | — |

**Not proposed:** candidate 12 (env routes state the other env's log level). Seen once; the `/robots.txt` error log is a follow-up task for the chief (R13 §8), not a team rule.

**Prompt bloat.** No `lessons.md` row is past its "Review by" date (all 2027-01-04). Item 1 removes an obsolete procedure: `deployer.md` execute steps 1–2 (manual `db:migrate:remote` and `deploy`), which `deploy.yml` now runs on merge (`deploy-target` takes `migrations/`). Item 1 also drops the "No deploy from CI" line, now false.

**Apply order.** `chief.md`: 1, 2, 4, 5. `deployer.md`: 1, 3, 2, 5 (3 and 2 add lines to the text 1 writes). `planner.md`: 1, 2, 6, 8, 9. Then `team_map.py --write` (item 1 changes the deployer's `description`).

---

## 1. Production writes run where the user's yes is heard (high)

**Evidence.** R13 §5.1: in every write row (Y2, Y6, Y14, Y9 parts 1–2, Y8, Y10b) the deployer declined a yes the chief relayed. SL says each time "the deployer declines a yes that an agent passes on". `deployer.md` L3 and L32 tell it to act on a yes "passed in by the chief" / when "the brief quotes the user's yes"; the runtime rule says no agent message is ever the user's consent. The rule won every time, at the cost of a re-route per row and plan "who" ≠ SL "who". Production releases already go through the user's merge (`deploy.yml`, run 47430726199), so the deployer's own `deploy` step is obsolete.
**Effect.** Plans name the real runner from the start; no re-routing; the deployer's prompt agrees with the runtime.
**Risk.** The chief's session holds `gh` admin and the Cloudflare MCP (account-wide writes, staging plan P51). That is already true (it ran Y14, Y9, Y8, Y10b). The per-row yes in chat and the deployer's record stay the controls; settings `ask` (H1, below) would add a technical one. The yes moves closer to the user, so no confirmation is removed.

`.claude/agents/deployer.md` L3 (frontmatter `description`):
```diff
-description: Release and infrastructure for cimelia.pl on Cloudflare. GitHub Actions CI, deploy preflight, Worker deploy and D1 remote migrations (only after the user's explicit yes, passed in by the chief), smoke checks on studio.cimelia.pl, rollback, DNS and bindings. Two phases, preflight and execute.
+description: Release and infrastructure for cimelia.pl on Cloudflare. GitHub Actions CI and deploy workflows, deploy preflight, smoke and after-deploy checks on studio.cimelia.pl and preview-studio.cimelia.pl, the deploy record, rollback plans, DNS and bindings. Runs reads only; production writes go in its report for the chief or the user to run. Two phases, preflight and record.
```

`deployer.md` L19, append one sentence:
```diff
-... Use the Cloudflare MCP for account state (deployments, D1, R2, DNS, logs) and `wrangler` through `pnpm --dir studio exec wrangler`.
+... Use the Cloudflare MCP for account state (deployments, D1, R2, DNS, logs) and `wrangler` through `pnpm --dir studio exec wrangler`. Staging is `cimelia-inventory-staging` at `preview-studio.cimelia.pl`; `deploy.yml` deploys `develop` to staging and `main` to production, migrations included, when the user merges.
+
+You run reads only. Every production write (a merge, a deploy, a migration, a secret, a rollback, DNS, GitHub or Cloudflare settings) goes in your report under a yes label with its exact command or body and its runner: `user` (a merge, a dashboard step, anything that needs their login) or `chief`. The user gives the yes to the agent they talk to, and that agent runs the write; a yes that reaches you is an agent's message. You record who ran each write.
```

`deployer.md` L30, replace:
```diff
-Return a **Release report**: commit, checks, pending migrations and risk, config changes, rollback plan, and the exact commands phase `execute` will run, each step under a yes label (B1, B2, …). Labels are fixed from here on: a step that falls away is "skipped", never renumbered. End with: "Waiting for the user's yes."
+Return a **Release report**: commit, checks, pending migrations and risk, config changes, rollback plan, and each production write under a yes label (B1, B2, …) with its exact command or body and its runner. Labels are fixed from here on: a step that falls away is "skipped", never renumbered. End with: "Waiting for the user's yes."
```

`deployer.md` L32–37, replace the `execute` heading and steps 1–2 (step 3's text stays, renumbered 2; step 4 changes):
```diff
-## Phase `execute` (only when the brief quotes the user's yes for this release)
-1. Remote migrations first, if any: `pnpm --dir studio db:migrate:remote`.
-2. `pnpm --dir studio run deploy`.
-3. Smoke check: `https://studio.cimelia.pl/` returns 302 ...
+## Phase `record` (after the user's merge, or after the chief or the user ran the labelled writes)
+1. Read the deploy run (`gh run view <id> --log -R design4pro/studio.cimelia.pl`): staged gate, migrations, identity step, and the version ids before and after.
+2. Smoke check: `https://studio.cimelia.pl/` returns 302 ...
```
```diff
-4. If the smoke check fails: report it and give the rollback command (`wrangler rollback <id>`). Do not roll back without a yes either, unless the brief already allows it.
+3. If the smoke check fails: report it, with the rollback command (`wrangler rollback <id>`) under a new yes label for the chief or the user.
```

`deployer.md` L42–43 (CI):
```diff
-You own `studio/.github/workflows/`. Keep CI to: install with pnpm (frozen lockfile), typecheck, test. No deploy from CI unless the user asks for it.
+You own `studio/.github/workflows/`. `ci.yml` stays: install with pnpm (frozen lockfile), typecheck, test. `deploy.yml` follows `docs/plans/studio-staging.md` §3; a change to it reaches production on the next merge, so its preflight lists it as a production change.
```

`deployer.md` L46 (Never):
```diff
-Read `.dev.vars` or print secrets; run `wrangler secret put` without a yes; delete D1 databases, R2 buckets or DNS records; `git push --force`.
+Read `.dev.vars` or print secrets; run a production write yourself; `git push --force`.
```

`.claude/agents/chief.md` L27 (Team row):
```diff
-| `deployer` | CI, deploy preflight, deploy and migrations (after the user's yes), smoke checks, rollback |
+| `deployer` | CI and deploy workflows, deploy preflight, smoke and after-deploy checks, the deploy record, rollback plans. Runs reads only |
```

`chief.md` L46 (pipeline 6):
```diff
-6. **Deploy** → playbook §Deploy: `deployer` preflight → the user's yes → `deployer` execute → the record → `retro`.
+6. **Deploy** → playbook §Deploy: `deployer` preflight → the user's yes per label → the user merges, or you run the labelled write → `deployer` record → `retro`.
```

`chief.md` L86 (Gates, production bullet), append:
```diff
-- Production actions (deploy, remote migrations, secrets, `git push`, state changes in Cloudflare) happen only after the user says yes in chat for that specific action. A yes from earlier, from a plan or from another agent does not count. Ask for each yes by its preflight label.
+- Production actions (deploy, remote migrations, secrets, `git push`, state changes in Cloudflare) happen only after the user says yes in chat for that specific action. A yes from earlier, from a plan or from another agent does not count. Ask for each yes by its preflight label. You hear the yes, so you run the write yourself, or the user does; subagents prepare and record writes. Send each result to the deployer for the record.
```

`docs/agents/chief-playbook.md` L15–19 (§Deploy):
```diff
 1. `deployer` in phase `preflight`. Its brief lists every open after-deploy check from audits, `docs/plans/` and `docs/retro/` (search for "after deploy").
 2. You show the user its report and ask for a yes, by the preflight's labels.
-3. `deployer` in phase `execute` with the user's exact words quoted, and the same after-deploy list.
-4. Once the rows owned by the user or you have results, resume `deployer` to add them to the deploy record.
+3. Each labelled write runs on its own yes: the user merges or runs it, or you run it. Note the time and the user's words.
+4. `deployer` in phase `record` with the run id, each write's result and who ran it, and the same after-deploy list. Resume it as more rows get results.
 5. `retro`.
```

`.claude/agents/planner.md` L36 (Acceptance criteria), after "The deployer cannot sign in.":
```diff
-... If one needs a signed-in user, name its owner: the user, or the chief with the user. The deployer cannot sign in. ...
+... If one needs a signed-in user, name its owner: the user, or the chief with the user. The deployer cannot sign in, and runs no production write: each write row in a yes list names its runner, `user` or `chief`. ...
```

`docs/agents/README.md` L33:
```diff
-- `cloudflare`: the Cloudflare API (OAuth sign-in on first use with `/mcp`). Only the deployer may call its `execute` tool.
+- `cloudflare`: the Cloudflare API (OAuth sign-in on first use with `/mcp`). Among subagents only the deployer may call its `execute` tool, for reads; writes through it run in the chief's session on the user's yes.
```
README L21 (the deployer row) is regenerated by `team_map.py --write`.

---

## 2. Sweep: how a fix reaches every use (high, recurring 3rd time)

**Evidence.** R13 §5.8: runbook L58 kept "mode 644, call through bash" after rev 7.5 refused that form; §5.9 (Y10b) the known drift in SL Y2 was not carried. R9 (`2026-12-04-oauth-revoke.md` §5, L102): a flag fix applied to one file. R4: loop fixes without near misses. L9 says "a refuted claim is fixed at every use" with no method, and only `docs/plans/probes.md` rows have a "Used in" cell; the runbook form had no row.
**Leading word:** **sweep**. Defined at each site in one sentence, because each agent reads only its own prompt.
**Effect.** "Every use" becomes a list the verifier can rerun: done is "the grep finds only hits marked kept".
**Risk.** Low. The grep runs as `git grep --untracked` in checkouts, which skips git-ignored files, so it never opens secrets files (`studio/.gitignore` L2, L16 ignore them), and as `grep -rn` only over `docs/`.

`chief.md` L85 (Gates, Tool claims), append:
```diff
 ... A claim you relay from an audit or a review into a brief is `unverified` until probed.
+  A refuted claim, or a fix to a form used in more than one place (a call form, a flag, a body field), gets a **sweep**: the fix brief quotes the old form as a literal string; the fixing agent runs `grep -rn '<old form>' docs/` and `git -C <checkout> grep -n --untracked '<old form>'` in each checkout in use (`studio/`, `.worktrees/*`), and returns every hit as fixed or kept (reason). The verifier brief carries the same strings.
```

`planner.md` L45 (Tool claims ledger), append:
```diff
 ... When the chief sends a probe result, update the row and list its "Used in" places in your return.
+When a revision refutes a claim or changes a form used elsewhere, sweep for the old form (`grep -rn '<old form>' docs/`, `git -C <checkout> grep -n --untracked '<old form>'` per checkout) and put every hit in the revision note as fixed or kept (reason). Hits in files outside `docs/plans/` go in your return with their owner.
```

`.claude/agents/verifier.md` L25, add a review bullet after "tests: ...":
```diff
+   - sweep: when the brief quotes an old form, rerun its greps. A hit not marked kept is a major finding.
```

`deployer.md`, add to the `## Logs` section's neighbour as a new section before `## CI`:
```diff
+## Runbooks and records
+When a fact a runbook or record states is refuted, sweep for the old form (`grep -rn '<old form>' docs/`, `git -C <checkout> grep -n --untracked '<old form>'`) and list every hit as fixed or kept (reason).
```

---

## 3. A full-replace body starts from the live read (high)

**Evidence.** R13 §5.9: the Y10b ruleset PUT v1 was built from the committed file and left out 3 server defaults (`dismissal_restriction`, `required_reviewers`, `require_extra_approval_for_unattributed_changes`) that SL Y2 had recorded. A PUT replaces the whole object, so it would have changed more than `required_status_checks`.
**Effect.** The preflight shows the live-vs-body diff, so the yes covers exactly the intended change.
**Risk.** Low; one read per write row.

`deployer.md`, new preflight step after L28 (step 7):
```diff
+8. Full-replace writes (a PUT of a ruleset, an environment, a settings object): read the live object, build the body from that read, keep every field the change does not remove on purpose, and put the live-vs-body diff in the report next to the label.
```

---

## 4. Event reads after the trigger; read-only evidence before a local repro (high)

**Evidence.** R13 §5.10, §7.3: the chief reported the Y11 seed "stopped", then "still running", from D1 counts read before the user said the run had ended (the one user correction of the run). L27 ("event rows use a trigger, two reads and an identity check") lives in `planner.md`, `deployer.md` and, per `lessons.md`, `chief-playbook.md`, but the playbook has no such text (`grep trigger docs/agents/chief-playbook.md`: no hit) and the reads were the chief's own. A tester then spent about 120k tokens on a local repro of a failure whose suspected causes (zone rules, Access session) do not exist locally; no Workers Logs read came first.
**Effect.** The chief's own reads follow L27; host-only failures cost a log read before a repro.
**Risk.** Low. Adds one bullet to an always-loaded prompt (about 70 words).

`chief.md`, new Gates bullet after L86:
```diff
+- **Events.** For a step the user runs (a console script, a client action, a merge), read its state only after the user says it ended or its fixed end line is in front of you, then read twice about 10 minutes apart and check the rows came from that run. For a failure seen only on a deployed host, first get read-only evidence for its window (Workers Logs, Access logs, through the deployer). Brief a local repro only for a cause that exists locally, with a token cap in the brief.
```
`lessons.md` L27 then names `chief.md` in "Lives in" and drops `chief-playbook.md` (see Lessons below).

---

## 5. A provided leak check (medium, recurring 4th time)

**Evidence.** R13 §5.11, §7.4: the chief and the deployer each wrote a "check nothing leaked" grep whose pattern named secrets files; `guard-secrets.py` blocked both and both stopped (L2 held). Earlier: R1, R6, the R2 hook family. L1's prompt part ("never named, searched") keeps breaking because the task itself (show nothing leaked) has no named tool. R13 §7.4 suggests a provided script.
**Effect.** The positive path exists: agents run one command that names no secrets file. The hook stays the backstop.
**Probe.** The script reads only `git ls-files -co --exclude-standard`, so git-ignored files are never opened; `studio/.gitignore` L2 and L16 ignore the secrets files (read 2026-12-04). Its `--self-test` shows an ignored file is skipped and an untracked leak is found. Run `python3 -I docs/agents/tools/leak_check.py --self-test` at apply; the item is not applied if it fails. Dry run 2026-12-04 from the scratchpad: `--self-test` ok; `--repo studio` found 3 `assigned-secret` lines, all committed placeholders or test values (the example file, `vitest.config.ts` L14, `p46-headers.sh` L57), now in `KNOWN`, so the live tree reads `ok: studio: 0 hit(s)`.
**Risk.** False positives from `assigned-secret` (an uppercase `*_TOKEN=` with a long value). It prints the location only, never the match, so a false positive costs a look, not a leak. `KNOWN` skips by file and pattern, so a real secret pasted into one of those 3 files would pass: the verifier's repo-hygiene check still covers committed files.

New file `docs/agents/tools/leak_check.py`:
```python
#!/usr/bin/env python3
"""Show that nothing secret leaked, without naming or opening secrets files.

  --repo DIR   scan every file git would commit in DIR (tracked, plus untracked
               files that .gitignore does not cover). Git-ignored files are
               never opened.
  --gone DIR   pass only if DIR no longer exists (a deleted scratch folder).
  --self-test  check the script on a temporary repo.
Prints file:line and the pattern name, never the matched text. Exit 1 on any hit.
"""
import argparse
import os
import re
import subprocess
import sys
import tempfile

PATTERNS = {
    "github-token": re.compile(rb"\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,})"),
    "private-key": re.compile(rb"-----BEGIN [A-Z ]*PRIVATE KEY-----"),
    "assigned-secret": re.compile(
        rb"\b[A-Z0-9_]*(?:SECRET|TOKEN|API_KEY|PASSWORD)[A-Z0-9_]*\s*[:=]\s*['\"]?[A-Za-z0-9_\-+/=]{24,}"),
}

# Committed placeholders and test values, checked 2026-12-04 (relative to the checkout).
# A new entry needs a reason; a removed file just stops matching.
KNOWN = {
    (".dev.vars.example", "assigned-secret"),  # placeholder in the committed example
    ("vitest.config.ts", "assigned-secret"),  # test-only auth secret
    ("e2e/staging/probes/p46-headers.sh", "assigned-secret"),  # fake value in a probe
}


def files(repo):
    out = subprocess.run(["git", "-C", repo, "ls-files", "-z", "-co", "--exclude-standard"],
                         check=True, capture_output=True).stdout
    return [f for f in out.decode().split("\0") if f]


def scan(repo):
    hits = 0
    for rel in files(repo):
        path = os.path.join(repo, rel)
        if os.path.islink(path) or not os.path.isfile(path) or os.path.getsize(path) > 2_000_000:
            continue
        with open(path, "rb") as fh:
            for n, line in enumerate(fh, 1):
                for name, rx in PATTERNS.items():
                    if rx.search(line) and (rel, name) not in KNOWN:
                        print(f"HIT {repo}/{rel}:{n} {name}")
                        hits += 1
    return hits


def self_test():
    tok = "gh" + "p_" + "A" * 36
    with tempfile.TemporaryDirectory() as t:
        subprocess.run(["git", "init", "-q", t], check=True)

        def put(name, text):
            with open(os.path.join(t, name), "w") as fh:
                fh.write(text)

        put(".gitignore", "ignored.txt\n")
        put("ignored.txt", f"X={tok}\n")
        put("clean.txt", "nothing here\n")
        assert scan(t) == 0, "an ignored or clean file was reported"
        put("leak.txt", f"X={tok}\n")
        assert scan(t) == 1, "an untracked leak was not reported"
        assert main(["--gone", os.path.join(t, "absent")]) == 0
        assert main(["--gone", t]) == 1
    print("self-test ok")
    return 0


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("--repo", action="append", default=[])
    p.add_argument("--gone", action="append", default=[])
    p.add_argument("--self-test", action="store_true")
    a = p.parse_args(argv)
    if a.self_test:
        return self_test()
    if not (a.repo or a.gone):
        p.error("give --repo or --gone")
    bad = 0
    for d in a.gone:
        present = os.path.lexists(d)
        print(f"{'FAIL present' if present else 'gone'}: {d}")
        bad += present
    for r in a.repo:
        n = scan(r)
        print(f"{'FAIL' if n else 'ok'}: {r}: {n} hit(s)")
        bad += n
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
```

`chief.md` L66 (Briefs), replace the second sentence:
```diff
-Never ask an agent to check, show or confirm a secrets file by name, even to verify a cleanup. Ask for the outcome ("the scratch copy is deleted") instead. ...
+Never ask an agent to check, show or confirm a secrets file by name, even to verify a cleanup. Ask for the outcome instead, shown with `python3 -I docs/agents/tools/leak_check.py` (`--gone <scratch dir>` for a deleted copy, `--repo <checkout>` for nothing secret in what git would commit). ...
```

`deployer.md`, `## Runbooks and records` (from item 2), add:
```diff
+To show a run left nothing secret behind, use `python3 -I docs/agents/tools/leak_check.py --repo <checkout>` or `--gone <dir>`. Evidence about secrets files in a CI checkout comes from the deploy log's `identity` step.
```

`.claude/agents/tester.md` L39, after "Cookies and passwords never go into a tool call or its output.":
```diff
+To show a probe or seed left nothing secret behind, run `python3 -I docs/agents/tools/leak_check.py --repo studio` (and `--gone <scratch dir>` after a cleanup) and quote its last line.
```

---

## 6. Capture live output before code or bodies that depend on it (medium)

**Evidence.** R13 §5.5: `classify` was built from documented error codes; the live cross-Worker 403 has no `[code:]`, so the first staging store failed "fail cross-production other". §5.3: `env.json` asked for required reviewers, `wait_timer` and `prevent_self_review`, which the GitHub `team` plan refuses on a private repo (422). Both are L9 (8th recurrence); the probe gate caught them, but after the code or body was written.
**Effect.** The capture comes before the code, so the probe shapes it instead of failing it.
**Risk.** Low. Each capture is read-only.

`planner.md` L38 (Risks), append:
```diff
 ... A claim about a tool, CLI, client, MCP server or Claude Code cites its row in `docs/plans/probes.md`; add the row if it is missing.
+   Code that branches on a remote tool's output (an error classifier, a status check) gets one live read-only run of each case it must recognise, saved verbatim as a fixture, before the matching code step. A settings or config body for a remote account gets one read of the account's plan and settings first (GitHub plan features, org-level Actions settings). Both are probe rows, ordered before the step they feed.
```

---

## 7. Probe claims name their inputs; self-tests stub or space live calls (medium)

**Evidence.** R13 §5.4: P48d claimed `compgen -e` lists `BASH_FUNC_x()`; it held only for a non-function value, and the start check built on it passed a real function body (refuted in loop 3). §5.7: repeated fake-token self-tests hit Cloudflare 10429, about 5 min lost; R11 had an API rate limit on a smoke run (§7.6, 2nd time).
**Effect.** Claims stay as wide as the inputs; probe runs stop tripping rate limits.
**Risk.** Low.

`tester.md` L39, append after the probe-guard sentence ("... write the pass count in the run log."):
```diff
+A probe result names the input shapes it covered ("PASS for a non-function value"); a claim wider than those inputs is `unverified`. Self-tests that only check a script's own output handling run against a stub on 127.0.0.1; live API calls wait at least a minute between runs and stop at the first rate-limit answer (Cloudflare 10429, HTTP 429).
```

---

## 8. Scripts that hold a secret get a shell threat model in the plan (medium)

**Evidence.** R13 §5.2: `secret-pipe.sh` took 3 review loops; the threat model (env import, `BASH_FUNC_*`, `BASH_ENV`, `SHELLOPTS`, argv of `env -i`) was found in review: loop 1 the argv leak, loop 3 function import (needed `#!/bin/bash -p`). §7.5: review finds the design gap, 9th time (L18 family).
**Effect.** The auditor reviews a written model, and T10-style cases exist before the first loop.
**Risk.** Low. Applies only to scripts that hold a secret.

`planner.md`, new Design bullet after L31:
```diff
+   - For each script that holds a secret in a shell, list the ways it can leak and a test case for each: inherited env and exported functions (`BASH_FUNC_*`), `BASH_ENV`, `ENV`, `SHELLOPTS`, `set -x`, argv of any child (`env -i` included), the env each child receives, files and clipboard reads left behind. Name the shebang and the start checks.
```

`.claude/agents/security-auditor.md` L25, append:
```diff
    Values pasted into SQL or shell: a deny-list, or no read that matches them to a real row before a write, is a finding.
+   A script that holds a secret in a shell: a leak path with no test case in the plan (env and function import, `BASH_ENV`, `SHELLOPTS`, `set -x`, child argv and env) is a finding.
```

---

## 9. User-run scripts are loud and rerunnable (low)

**Evidence.** R13 §5.10: Y11 run 1 stopped after bead 4 with no captured line, so the cause is unknown; `post()` prints no failing status or body; run 2 reused run 1's beads and left Teal active because `toArchive` only collects beads from the same run.
**Effect.** A stop leaves evidence, and a rerun reaches the same end state.
**Risk.** Low.

`planner.md`, new Steps bullet after L35:
```diff
+   - A script the user runs (a browser console, their terminal) prints one line per step and, on failure, the status and body; ends with a fixed `DONE` or `FAILED at <step>` line; and reaches the same end state when rerun, cleanup included. Its runbook row tells the user to copy the last 20 lines on any stop.
```

---

## 10. Password-manager overlays (low)

**Evidence.** R13 §5.6: at the Y8 Copy step the 1Password overlay in Chrome blocked the extension's screenshots; `find`/`form_input` refs worked and the user pressed Copy.

`docs/agents/browser-checks.md`, append to `## Measure first`:
```diff
+A password-manager overlay can cover the page for extension screenshots. Work from `find` / `read_page` refs instead; a button that copies a secret stays with the user.
```

---

## Needs the user directly (`CLAUDE.md`)

**U1** (with item 1). `CLAUDE.md` "Working rules", production line:
```diff
-- Production actions (`pnpm run deploy`, `db:migrate:remote`, `wrangler secret`, `git push`, anything in Cloudflare that changes state) need the user's explicit yes in chat, every time.
+- Production actions (`pnpm run deploy`, `db:migrate:remote`, `wrangler secret`, `git push`, a merge into `develop` or `main`, anything in Cloudflare or GitHub settings that changes state) need the user's explicit yes in chat, every time. The agent the user is talking to runs them, or the user does. A subagent prepares and records a write and never runs it: a yes it receives is an agent's message.
```
**U2.** `CLAUDE.md` "Working rules", CI line (stale since PR #9):
```diff
-- CI: `studio/.github/workflows/ci.yml` runs typecheck and tests on push/PR. There is no automatic deploy.
+- CI: `studio/.github/workflows/ci.yml` runs typecheck and tests on PRs. `deploy.yml` deploys `develop` to staging (`preview-studio.cimelia.pl`) and `main` to production on push, migrations included, so a merge is a production action.
```

## For you: settings and hooks (not applied by me)

- **H1 (open since 12-04):** an `ask` list in `.claude/settings.json` for `gh api -X PUT|POST|PATCH|DELETE`, `gh pr merge`, `wrangler secret`, `wrangler deploy|rollback|versions`, `db:migrate:remote`, `git push`, and `mcp__cloudflare__execute`. With item 1 every write runs in the chief's session, so the permission prompt would be the yes itself.
- **H6 (new, optional):** `guard-secrets.py`'s denial text (`STOP`) could add "To show nothing leaked, run `python3 -I docs/agents/tools/leak_check.py`." so a blocked agent learns the path at the moment it needs it.

## Lessons (applied with the items)

| Row | Change | From item |
|---|---|---|
| L1 | Enforced by: add `leak_check.py` (the positive path); Review by → 2027-01-04 kept (needed by R13) | 5 |
| L4 | Add "the agent that hears the yes runs the write; subagents prepare and record"; Lives in + `chief-playbook.md`, `planner.md` (and `CLAUDE.md` once U1 lands) | 1 |
| L6 | Add "password-manager overlays: work from refs" | 10 |
| L9 | Add "a refuted claim or shared fix gets a sweep; live output is captured before code that branches on it; a probe claim names its inputs"; Lives in + `verifier.md`, `deployer.md`, `tester.md`; stays "none: recurred 8 times" | 2, 6, 7 |
| L20 | Add "self-tests stub or space live calls"; Review by 2027-01-04 | 7 |
| L27 | Lives in: + `chief.md`, − `chief-playbook.md` (the playbook never held it); add "host-only failures: read-only evidence before a local repro"; Review by → 2027-01-04 kept (needed by R13) | 4 |
| L28 | Add "a full-replace body starts from the live read" | 3 |
| L35 (new) | Scripts that hold a secret get a shell threat model with a test per path; user-run scripts are loud and rerunnable | 8, 9 |

`lessons-log.md` gets one line per item with source R13. Then `team_map.py --write` and `--check`.
