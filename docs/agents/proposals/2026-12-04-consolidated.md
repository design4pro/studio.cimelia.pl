# Proposal 2026-12-04: one list of every open team change

Status: **A1–A18 applied 2026-12-04** (user: "Apply all A items"). Every before-text matched; none skipped. A9 used the path `studio/e2e/<slug>.coverage.md` in all five diffs. `lessons.md` has the rows. **Open:** H1–H3 (the user applies them), C1–C6 (need the user directly).

| Item | Status |
|---|---|
| A1–A9, A12 | applied, diffs below |
| A10, A11, A13–A17 | applied, diffs of old items 3, 4, 7–11 in `2026-12-03-consolidated.md` |
| A18 | applied (`lessons.md` L8) |
| H1–H3 | open, for the user |
| C1–C6 | open, need the user directly |

Original status: proposed. This replaces `2026-12-03-consolidated.md` in full (see "Superseded" at the end). It adds the lesson candidates of R9 `docs/retro/2026-12-04-oauth-revoke.md` and R10 `docs/retro/2026-12-04-studio-deploy-b.md`. Every before-text below was checked against today's files.

**Approve by label**, for example "apply A1–A9 of 2026-12-04-consolidated". Labels are stable: a later revision keeps them and never renumbers.
- **A1–A18:** I apply these when the chief quotes your words.
- **H1–H3 (settings and hooks):** you apply them. I never change `.claude/settings.json` or `.claude/hooks/*`.
- **C1–C6 (`CLAUDE.md`):** you paste them in, or tell me in your own message. A yes passed on by the chief does not cover `CLAUDE.md`.

Not in this list: the auto-deploy bundle (`2026-12-03-auto-deploy-rules.md`, waits for that PR) and the deploy-flow change for the staging pipeline (waits for the staging plan's rev 3; the chief sends it as a follow-up).

**Why one list again:** R9 and R10 both name the backlog itself. The wider probe rule (now C1) is unapplied for the 2nd retro in a row, and the hook fix (now H2) has been written since 12-03. Approving the high items first stops most of the recurrences below.

## Summary

| Label | Pri | Change | File(s) | Evidence | Was |
|---|---|---|---|---|---|
| A1 | high | A brief names its output file, inside the agent's write prefixes | `chief.md`, `docs/agents/README.md` | R6, R8, R10: **3 times** | old 2 |
| A2 | high | Third-party client steps: exact commands per config scope and install; what the client will do | `planner.md`, `deployer.md`, `chief.md` | R9 §5.6, R10 §5.2, §5.4: 2 times | new |
| A3 | high | After-deploy rows: owner, full record, production claims; event rows use a trigger, a lag allowance and an identity check | `planner.md`, `deployer.md`, `chief.md` | R7, R8, R10 §5.3 | old 5 + new |
| A4 | med | Log queries check retention and page by time slice | `deployer.md` | R10 §5.5 | new |
| A5 | high | Tool claims: a refuted behaviour is fixed everywhere; nothing is cleared without a probe; relayed audit claims are `unverified` | `chief.md` | R9 §5.1, R10 §5.6 | new |
| A6 | med | Each production runbook command gets a probe row; a no-op step that settles a probe is offered | `planner.md`, `chief.md` | R9 §5.3, §5.5 | new |
| A7 | med | Values pasted into SQL or shell: allow-list and match read | `planner.md`, `security-auditor.md` | R9 §5.2 | new |
| A8 | low | Yes labels are fixed by the preflight | `deployer.md`, `chief.md` | R9 §5.4 (R10 §4.1: held unwritten) | new |
| A9 | high | Coverage gate before every verifier loop, table committed at `studio/e2e/<slug>.coverage.md` | `chief.md`, `tester.md`, `verifier.md`, `planner.md` | R1, R3–R8; R9 §4.2 | old 1, path changed |
| A10 | med | Report every departure from the plan | `implementer.md`, `designer.md`, `chief.md` | R6, R8 | old 3, unchanged |
| A11 | med | Mutation checks: the implementer, in `studio/` | `chief.md`, `implementer.md` | R8 §5.4b | old 4, unchanged |
| A12 | med | Deployer: production is now `studio.cimelia.pl`; repo name; HTTP/3 curl | `deployer.md`, `lessons.md` | R7 §5.4, R8 §5.7, R10 §4.3 | old 6, rewritten |
| A13 | med | Config that ships is tested from the real file | `planner.md` | R8 §5.2; R10 §4.6 | old 7, unchanged |
| A14 | med | Test passwords come from a helper | `tester.md` | R8 §5.6 | old 8, unchanged |
| A15 | med | Label your browser context and close only it | `browser-checks.md`, `chief.md`, `tester.md` | R5, R6 | old 9, unchanged |
| A16 | low | Smoke rows measured before a code change run again | `chief.md`, `tester.md` | R6 §5.4 | old 10, unchanged |
| A17 | low | Disabled controls say why on touch | `designer.md` | R6 §5.6 | old 11, unchanged |
| A18 | low | Fix a stale "Lives in" cell | `lessons.md` | R6 | old 12, unchanged |
| H1 | high | Add the narrowed `ask` list (none exists today) | `.claude/settings.json` | R6 §5.9 | old 13, unchanged |
| H2 | high | Secrets hook: catch search terms, stop false alarms | `.claude/hooks/guard-secrets.py` | 5 incidents; R9 §5.7 | old 14, unchanged |
| H3 | low | Allow `dev --port` without a prompt | `.claude/settings.json` | R5 | old 15, unchanged |
| C1 | high | Widen the probe rule: CLI tools, third-party clients, production and its logs | `CLAUDE.md` L22 | R1–R4, R7, R9, R10: **7 times** | old 16, widened |
| C2 | high | Secrets as search terms; no cookies, passwords or home paths | `CLAUDE.md` L24 | R1, R5, R6, R8 | old 17, unchanged |
| C3 | med | Live URL is studio; repo name | `CLAUDE.md` L7–L8 | R8 §5.7, R10 §1 | old 18 + new |
| C4 | med | Write files with Write and Edit, not Bash | `CLAUDE.md` | R2, R5 | old 19, unchanged |
| C5 | med | One dev environment per agent | `CLAUDE.md` | R5 | old 20, unchanged |
| C6 | low | "Done" names who runs the full suite | `CLAUDE.md` L18 | token-usage item 10 | old 21, unchanged |

"Unchanged" means: the diff is the one written under that number in `2026-12-03-consolidated.md`, and its before-text still matches today's file. Approving the label here approves that diff. It is not copied, so there is one source.

**Apply order** where items touch the same place: in `chief.md` apply A1, A3, A5, A6, A8, A9 in that order; in `deployer.md` apply A12, A3, A2, A4, A8. A new numbered step goes after the last existing step, whatever its number.

---

## Items I apply after your approval

### A1. A brief names its output file, inside the agent's write prefixes (high, 3rd time)

**Evidence:** R10 §5.1: the deployer wrote the PR body to the session scratchpad, `restrict-paths.sh` blocked it, and the chief redirected it to `docs/deploy/`. R8 §5.4: the tester was briefed into a scratchpad worktree and blocked. R6 §5.11: a path written from memory. Old item 2 was written for this and never applied, so R10 repeated it.

`chief.md` L50:
```diff
-- **Scope:** what to touch and what not to touch.
+- **Scope:** what to touch and what not to touch. Every path you name, output files included, sits under a prefix on the `restrict-paths.sh` line in the agent's frontmatter, and every task fits its job. When you want a file back, name the file (for example `docs/deploy/<date>-<slug>-pr-body.md`), never the session scratchpad or a temp worktree. Work outside its prefixes goes to an agent whose prefixes cover it, or to the user.
```
`docs/agents/README.md`, the table is a copy of the frontmatter and two cells are wrong today. L18 and L20:
```diff
-| deployer | sonnet | `.github/`, `wrangler.jsonc`, `docs/deploy/` | ...
+| deployer | sonnet | `studio/.github/`, `studio/wrangler.jsonc`, `docs/deploy/` | ...
-| improver | opus | `.claude/agents/`, `.claude/skills/`, `CLAUDE.md`, `docs/agents/` (+ memory) | ...
+| improver | opus | `.claude/agents/`, `.claude/skills/`, `CLAUDE.md`, `studio/CLAUDE.md`, `docs/agents/` (+ memory) | ...
```
`docs/agents/README.md` L22, first sentence:
```diff
-Write paths are enforced by `.claude/hooks/restrict-paths.sh` (a PreToolUse hook in each agent's frontmatter).
+Write paths are enforced by `.claude/hooks/restrict-paths.sh` (a PreToolUse hook in each agent's frontmatter). That frontmatter line is the source; this table copies it.
```
**Effect:** no blocked run from a brief's path. **Risk:** none.

### A2. Third-party client steps (high, 2nd time)

**Evidence:**
- R10 §5.2: plan, preflight and README gave `claude mcp remove cimelia` with no `-s`. The user's entry was in local scope and still pointed at inventory; it took `claude mcp remove cimelia -s local` to clear it.
- R10 §5.4: a second install (claude-desktop) still called inventory at 09:15Z. The plan assumed one install (Q4).
- R9 §5.6: after the 401, the client re-registered on inventory within 16 s and the user approved it, after choosing "wait for B". Nobody had told the user that prompt would come.

**Probe (docs quoted, 2026-12-04, `claude mcp remove --help`):** `-s, --scope <scope>  Configuration scope (local, user, or project); if not set, removes it from whichever scope has it`. `claude mcp add --help`: `--scope ... (default: "local")`. `unverified`: that a local-scope entry belongs to the folder it was added in, so a remove run from another folder does not see it. That would explain §5.2. The rule below does not depend on it: it lists every folder.

`planner.md` L34 (Risks), append:
```diff
+   When a step has the user change a third-party client (an MCP connector, another install), the plan gives the exact commands for every place that client keeps config, and what the client will do on its own (a sign-in prompt or new registration after a 401, the host it reconnects to), marked `unverified` until probed. For Claude Code: `claude mcp list` and `claude mcp get <name>` in each folder the user starts it from, then `claude mcp remove <name> -s <scope>` for each scope that holds it, then `add` with an explicit `-s`. The plan lists the user's other installs (Claude Desktop, other machines) and has an after-deploy log row: any request from that client to the old host means an install was missed.
```
`deployer.md` Phase `preflight`, new step after the last one:
```diff
+7. Client steps: for each step the user runs on a client, check that the plan gives a command for every config scope and every install, and that the logs since the last deploy show no client of that kind still on an old host. Report what is missing.
```
`chief.md` Reporting, L82, append:
```diff
+Before the user changes a third-party client, or chooses to wait, tell them what the client will do next (a sign-in prompt, a reconnect to which host) and what to do with it ("dismiss it: approving reconnects to inventory").
```
**Effect:** the reconnect works the first time, and no install is left on the old host. **Risk:** a longer client section in deploy plans.
**Follow-up for the chief (app work, not a team change):** `studio/README.md` L51–L55 still says `claude mcp remove cimelia` with no scope. Have the implementer give the scope commands there.

### A3. After-deploy rows: owner, record, production claims, event rows (high)

Old item 5 plus R10 candidate 3. **Evidence:** R7 §5.6 (rows needing a signed-in user had no owner), R8 §1 (a result reached the record only through the retro), R7 §5.3–5.4 (claims about what is live were wrong). R10 §5.3: DB18 used a timer ("about 1 h after DB14"), but a refresh happens only when the client is used. Two reads found nothing, the chief's trigger call at 10:44Z left no trace, and its `{"items":[]}` result was never checked against real data.

`planner.md` L32:
```diff
-5. **Acceptance criteria:** checkable statements the verifier will test against. Mark any that only production can show as `after deploy`.
+5. **Acceptance criteria:** checkable statements the verifier will test against. Mark any that only production can show as `after deploy`. If one needs a signed-in user, name its owner: the user, or the chief with the user. The deployer cannot sign in. If one waits for a client event (a token refresh, a first call), it names the trigger that causes the event ("after 1 h, the user runs one cimelia tool from the re-added connector"), never a timer alone; it reads the logs about 5 and 15 min after the trigger before calling the event "not seen"; and it shows the event came from the client under test (user agent and time match, and the tool's result checked against known data: an empty list is suspect).
```
`deployer.md` Phase `preflight`, new step after the last one:
```diff
+6. Production claims: for each statement in the plan about what is live (a check that "already passes", an expected URL or status), check it with a read-only request and report any that are wrong.
```
`deployer.md` L33, after "Report each check as pass, fail or not run.":
```diff
+The deploy record lists every after-deploy row with its owner. When the chief sends you a result from the user or the chief, add it to the record with the time and who ran it. The record ends with no row left without a result.
```
`chief.md` L37 (pipeline 6):
```diff
-... → `deployer` in phase `execute` with the user's exact words quoted → `retro`.
+... → `deployer` in phase `execute` with the user's exact words quoted → once the rows owned by the user or you have results, resume `deployer` to add them to the deploy record → `retro`.
```
**Effect:** an event row closes in one read, with proof of which client caused it. **Risk:** one short extra deployer turn per deploy.

### A4. Log queries check retention and page by time slice (medium)

**Evidence:** R10 §5.5: a 7-day Workers Logs query returned 426 of 4,238 events with no clear error. Only about 38.5 h is kept. The deployer had to page in 3-hour slices.

`deployer.md`, new section before `## CI`:
```diff
+## Logs
+Before a log query that spans more than a few hours, read the oldest event the source still keeps. Query in time slices small enough to come back whole (3 hours was enough on 2026-12-04), and state in the record the window really covered. Logs arrive minutes late: a "not seen" needs a second read about 10 minutes after the first.
```
**Effect:** honest windows and complete counts. **Risk:** none.

### A5. Tool claims in the chief's gate (high)

**Evidence:** R9 §5.1: audit finding 1 showed `--file` behaves differently and was fixed for `check.sql` only. The chief called the same flag "fine" for `sweep.sql`, and verifier loop 1 failed on it (major, `e2d189a`). R10 §5.6: the auditor's guess "userinfo does not check the audience" went into a test comment before the U20 probe refuted it.

`chief.md` Gates, new bullet after L72 (the FAIL bullet):
```diff
+- **Tool claims.** When a finding shows that a tool, flag or API behaves differently than assumed, grep the plan, scripts and briefs for every other use of it, and put them all in the same fix brief. Never clear a claim about how a tool or library behaves yourself ("that's fine"): mark it `unverified` and have it probed. A claim you relay from an audit or a review into a brief is `unverified` until probed.
```
**Effect:** one fix loop per refuted behaviour, not one per file. **Risk:** none.

### A6. Probe rows for production runbook commands (medium)

**Evidence:** R9 §5.3: three plan revisions in 15 minutes (3.1 → 3.3), each gate finding the next wrangler detail. R9 §5.5: the sweep was skipped as a no-op, so R25(b) (`meta.changes` on a remote DELETE) is still `unverified` and the next DELETE inherits it.

`planner.md` L34 (Risks), append (after A2's sentence if both are taken):
```diff
+   For each production command in a runbook, list the outputs its stop rules depend on (rows shown, `meta.changes`, a prompt, blocking, log retention), each with a probe or `unverified`. When only production can probe one, name the safest form under its own yes: a read, or a write that changes no row (`... WHERE 0`).
```
`chief.md` Gates, after L73 (the production bullet):
```diff
+- When a planned production step would change nothing but would settle an `unverified` claim, offer it to the user as its own yes and say what it proves. If it is skipped, the deploy record keeps the claim open.
```
**Risk:** an extra yes now and then.

### A7. Values pasted into SQL or shell (medium)

**Evidence:** R9 §5.2: the id check started as a deny-list that missed `!`, with no match check (re-audit, fixed in `7140f0c`).

`planner.md` L30, new bullet after it:
```diff
+   - For each value a person pastes into SQL or a shell command (ids in a runbook), name the allowed characters (an allow-list) and a read that shows the value matches a real row before any write.
```
`security-auditor.md` L24 (checklist 6), append:
```diff
+   Values pasted into SQL or shell: a deny-list, or no read that matches them to a real row before a write, is a finding.
```

### A8. Yes labels are fixed by the preflight (low)

**Evidence:** R9 §5.4: the preflight had yes 1–8, chat had yes 1–5, and the deploy record needed a mapping paragraph. R10 §4.1: labels B1–B7 held, but no rule says so.

`deployer.md` L27:
```diff
-Return a **Release report**: commit, checks, pending migrations and risk, config changes, rollback plan, and the exact commands phase `execute` will run. End with: "Waiting for the user's yes."
+Return a **Release report**: commit, checks, pending migrations and risk, config changes, rollback plan, and the exact commands phase `execute` will run, each step under a yes label (B1, B2, …). Labels are fixed from here on: a step that falls away is "skipped", never renumbered. End with: "Waiting for the user's yes."
```
`chief.md` L73, append:
```diff
+Ask for each yes by its preflight label.
```

### A9. Coverage gate, with the committed table path (high)

Old item 1, with one change. **Evidence:** as old item 1 (R1, R3–R8). R9 §4.2: the coverage table held and no verifier finding was a missing test, but it was committed as `studio/e2e/oauth-revoke.coverage.md`, not git-ignored in `e2e/evidence/` as `tester.md` says. A committed table is better: verifier and retro read it from the diff.

Apply old item 1's five diffs (`chief.md` L66 and Gates, `tester.md` L41, `verifier.md` L13, `planner.md` L33) with one replacement in all of them: `e2e/evidence/<slug>-coverage.md` and `studio/e2e/evidence/<slug>-coverage.md` become `studio/e2e/<slug>.coverage.md` (committed, not evidence). In the Gates bullet, "open `studio/e2e/<slug>.coverage.md`".

---

## Item rewritten from the old list

### A12. Deployer: production is studio; repo name; HTTP/3 curl (medium)

Old item 6 is stale: since Deploy B, `studio.cimelia.pl` is live and inventory answers 308. **Evidence:** the deploy record `docs/deploy/2026-12-04-studio-deploy-b.md` rows DB1, DB2, DB4, DB5, DB10 (read on production 08:26Z); `git -C studio remote -v` = `design4pro/studio.cimelia.pl`.

`deployer.md` L3 (description):
```diff
-... smoke checks on inventory.cimelia.pl, ...
+... smoke checks on studio.cimelia.pl, ...
```
`deployer.md` L18:
```diff
-Production is `cimelia-inventory` on Cloudflare Workers (custom domain `inventory.cimelia.pl`, D1 ...
+Production is `cimelia-inventory` on Cloudflare Workers (custom domain `studio.cimelia.pl`; `inventory.cimelia.pl` and the workers.dev host answer with a 308 to it; D1 ...
```
`deployer.md` L21:
```diff
-... (`gh run list -R design4pro/inventory.cimelia.pl`).
+... (`gh run list -R design4pro/studio.cimelia.pl`).
```
`deployer.md` L32:
```diff
-3. Smoke check: `https://inventory.cimelia.pl` returns 200; the login page renders; `/.well-known/oauth-authorization-server` is valid JSON; `/mcp` without a token returns 401 with a `WWW-Authenticate` header.
+3. Smoke check: `https://studio.cimelia.pl/` returns 302 to `/login`, which renders; `/.well-known/oauth-authorization-server/api/auth` is JSON with `issuer` = `https://studio.cimelia.pl/api/auth`; POST `/mcp` without a token returns 401 with a `WWW-Authenticate` header; `https://inventory.cimelia.pl/x?a=1` returns 308 to the same path and query on studio.
```
`deployer.md` L33:
```diff
-... The macOS system curl has no HTTP/3; if it rejects `--http3`, report HTTP/3 as "not run". ...
+... The macOS system curl has no HTTP/3: use `/opt/homebrew/opt/curl/bin/curl --http3-only`, and if that is missing, report HTTP/3 as "not run". ...
```
`lessons.md`: a new row corrects the 2026-12-02 rename row (see the rows table below).

---

## Items you apply (settings and hooks)

- **H1** = old 13, unchanged. Still true today: `.claude/settings.json` has no `ask` list, so no production command prompts, and `docs/agents/README.md` L22 says the rules exist. If you decline H1, tell me and I will propose fixing that README sentence.
- **H2** = old 14, unchanged. `.claude/hooks/guard-secrets.py` is still the 12-02 version (2.1K). The candidate is `docs/agents/proposals/2026-12-03-consolidated/guard-secrets.candidate.py`, check command as written there (41/41). R9 §5.7 counts a 4th false alarm.
- **H3** = old 15, unchanged.

## Items that need you directly (`CLAUDE.md`)

Order if you take several: C3, C1, C2, C4, C5, C6 (C2, C4 and C5 touch the area around L24).

### C1. Widen the probe rule (high, 7th time)

**Evidence:** runtime or tool behaviour assumed in R1, R2, R3, R4, R7, R9, R10. The current rule held for a library claim (R10 §4.2, U20). It missed a CLI flag (R9 §5.1, wrangler `--file`), a third-party client (R9 §5.6, R10 §5.2), and production observability (R10 §5.3 log lag, §5.5 retention). Old item 16 covered tools and production but not clients or logs.
```diff
-- **Probe runtime behaviour before you rely on it.** A spec, plan, brief or test that depends on how workerd, the URL parser or a library behaves (URL normalisation, request framing such as Content-Length, header handling, error types) cites a probe: a test run in workerd, or the docs, quoted. Until then, mark the claim `unverified`. The chief gets each `unverified` claim probed (usually by `tester`) before code that depends on it is written.
+- **Probe runtime behaviour before you rely on it.** A spec, plan, brief, test, runbook or fix that depends on how something outside our code behaves cites a probe: a test run in workerd, the docs or `--help` quoted, a source line, or a saved real response. That covers workerd and the URL parser (URL normalisation, request framing such as Content-Length, headers), libraries and their error types, React and React Router lifecycle, CLI tools and their flags (wrangler, `claude mcp`), third-party clients (what an MCP client does after a 401, where it keeps its config), the shops we parse, and production (what is live, an expected URL or status, log retention and lag). Until then, mark the claim `unverified`. The chief gets each `unverified` claim probed (usually by `tester`) before code or a production step that depends on it. A fix in a review loop, and a claim relayed from an audit, follow this rule too.
```

### C3. Live URL is studio; repo name (medium)

Old item 18 plus the domain switch. **Evidence:** R10 §1 (`BETTER_AUTH_URL` is studio, inventory answers 308), `git -C studio remote -v`.
```diff
-| `studio/` | **Cimelia Studio** (formerly Cimelia Inventory): an app at https://inventory.cimelia.pl (own git repo: github.com/design4pro/inventory.cimelia.pl). Details are in `studio/CLAUDE.md` and `studio/README.md` |
-| `dns-cimelia-pl.md` | DNS move OVH → Cloudflare. Apex/www will point to a Shopify store later; leave the `inventory` subdomain (Studio) alone |
+| `studio/` | **Cimelia Studio** (formerly Cimelia Inventory): an app at https://studio.cimelia.pl; `inventory.cimelia.pl` redirects there (own git repo: github.com/design4pro/studio.cimelia.pl). Details are in `studio/CLAUDE.md` and `studio/README.md` |
+| `dns-cimelia-pl.md` | DNS move OVH → Cloudflare. Apex/www will point to a Shopify store later; leave the `studio` and `inventory` subdomains (Studio and its redirect) alone |
```

### C2, C4, C5, C6

The diffs of old items 17, 19, 20 and 21, unchanged. Their before-text still matches `CLAUDE.md` L24 and L18.

---

## `lessons.md` rows to add on apply

| Label | Lesson | Lives in |
|---|---|---|
| A1 | Briefs name the output file, inside the agent's `restrict-paths.sh` prefixes; never the scratchpad or a temp worktree | `chief.md`, `docs/agents/README.md` |
| A2 | Client steps give commands for every config scope and install and say what the client will do; the chief tells the user before they act or wait | `planner.md`, `deployer.md`, `chief.md` |
| A3 | Signed-in after-deploy rows have an owner; the record holds every result; the preflight checks production claims; event rows use a trigger, two reads and an identity check | `planner.md`, `deployer.md`, `chief.md` |
| A4 | Log queries check retention, page by time slice and state the window | `deployer.md` |
| A5 | A refuted tool behaviour is fixed at every use; the chief clears no tool claim without a probe; relayed audit claims are `unverified` | `chief.md` |
| A6 | Production runbook commands get probe rows; a no-op step that settles a probe is offered as its own yes | `planner.md`, `chief.md` |
| A7 | Pasted values: allow-list and a match read before a write | `planner.md`, `security-auditor.md` |
| A8 | Yes labels are fixed by the preflight | `deployer.md`, `chief.md` |
| A9–A11, A13–A17 | As old items 1, 3, 4, 7–11 (rows in `2026-12-03-consolidated.md`); the coverage table path is `studio/e2e/<slug>.coverage.md` | as there |
| A12 | Correction to the 2026-12-02 rename row: the repo is `design4pro/studio.cimelia.pl`, and production is `studio.cimelia.pl` (inventory answers 308); Cloudflare names are unchanged | `deployer.md` (+ `CLAUDE.md` with C3) |

H and C items get a row (or widen an existing one) when you tell me they are in.

## Considered and not proposed

- **A hook for brief paths.** `restrict-paths.sh` already blocks the write, and the agent stops. The cost is one wasted turn, so a prompt rule (A1) is enough.
- **R9 candidate 8 as its own item.** Folded into A9.
- **Removing rules (bloat check).** No rule went unused by R1–R10. A9 moves a `chief.md` sentence instead of adding one; A12 and C3 replace stale lines.
- **Follow-ups, not team changes (for the chief):** close DB18 with a user-made trigger and one more read under its own yes; check the `list_locations` result against real data; the user fixes the claude-desktop install; decide Q6/B7; `studio/README.md` reconnect commands (A2).

## Superseded

| Old | Now |
|---|---|
| `2026-12-03-consolidated.md` items 1–12 | 1 → A9 (path changed), 2 → A1 (widened), 3 → A10, 4 → A11, 5 → A3 (widened), 6 → A12 (rewritten), 7 → A13, 8 → A14, 9 → A15, 10 → A16, 11 → A17, 12 → A18 |
| items 13–15 | H1, H2, H3 |
| items 16–21 | 16 → C1 (widened), 17 → C2, 18 → C3 (widened), 19 → C4, 20 → C5, 21 → C6 |
| item 22 | stays in `2026-12-03-auto-deploy-rules.md`, out of this list |
| R9 candidates 1–8 | 1 → A5, 2 → this proposal, 3 → A6, 4 → A6, 5 → A7, 6 → A8, 7 → A2, 8 → A9 |
| R10 candidates 1–5 | 1 → A1, 2 → A2, 3 → A3, 4 → A4, 5 → A5 |

After this file is approved or declined, `2026-12-03-consolidated.md` is closed. Its diffs stay the source for the "unchanged" items until they are applied.
