# Lessons

Lessons the team has adopted, one row per rule, grouped by topic. Only the `improver` changes this file, after the user approves. Each rule lives in the file named under "Lives in", which is where agents get it; nobody needs to read this file to follow a rule. The chief and the planner read only the rows adopted after a plan's last revision, to re-check that plan.

- **Enforced by:** the hook, test or script that fails when the rule is broken. "prompt" means only the prompt holds it.
- **Review by:** for prompt-only rules. At that date the improver checks the retros since adoption: a rule no retro needed, or one a hook now enforces, is proposed for removal. A rule a retro needed gets a new date.
- The row-by-row history up to 2026-12-04 is in `docs/agents/lessons-log.md`. Sources there are R1–R13 (`docs/retro/`, oldest first).

| # | Adopted | Lesson | Lives in | Enforced by | Review by |
|---|---|---|---|---|---|
| **Safety** ||||||
| L1 | 12-04 | Secrets files are never named, searched, copied or tested; recursive copies exclude `.dev.vars*` and `.env*`; no cookies, passwords or home-folder paths in tool calls, output or the repo (SET ME blocks, login inside the browser, `testPassword()`) | `CLAUDE.md`, `tester.md`, `verifier.md`, `chief.md`, `deployer.md` | `guard-secrets.py`, settings `deny`; repo hygiene by the verifier; `leak_check.py` is the way to show nothing leaked | 2027-01-04 (prompt part) |
| L2 | 12-02 | A denial means stop and report; the chief never asks agents to check secrets files by name | `CLAUDE.md`, `chief.md` | prompt | 2027-01-04 |
| L3 | 12-02 | The user's constraints in a brief override an agent's checklist | `CLAUDE.md`, `chief.md`, `security-auditor.md` | prompt | 2027-01-04 |
| L4 | 12-04 | Production actions need a yes per action, asked by the preflight's fixed label; the agent that hears the yes (the chief) or the user runs the write; subagents prepare and record it, and plans name each write's runner | `CLAUDE.md` (runner part pending U1), `chief.md`, `deployer.md`, `chief-playbook.md`, `planner.md` | prompt (settings `ask` list: H1, open) | none: never removed |
| **Environment** ||||||
| L5 | 12-04 | One session changes `studio/`; the chief asks before the first pnpm step and stops on an unexpected store path; own installs run in `../cimelia-scratch/<slug>/`; nobody copies the app | `CLAUDE.md`, `chief.md`, `planner.md`, `tester.md` | prompt | 2027-01-04 |
| L6 | 12-04 | Each browser agent has its own port (5180 up) and labelled context, closes only its own, never uses :5173; measures first; at most 8 viewed images; under a password-manager overlay, work from refs | `browser-checks.md`, `chief.md` | prompt; new probes start from `designer-login.js` and pass `e2e-probe-guards.test.ts` | 2027-01-04 |
| L7 | 12-04 | The app is `studio/`; production is `studio.cimelia.pl` (inventory answers 308); repo `design4pro/studio.cimelia.pl`; Cloudflare names keep `cimelia-inventory` | `deployer.md` (`CLAUDE.md`: C3, open) | none (fact) | when the domain changes |
| **Planning** ||||||
| L8 | 12-04 | A bug fix in a risk area or across modules gets a plan; pipelines and tiers live only in `chief.md` | `chief.md` | prompt | 2027-01-04 |
| L9 | 12-04 | Runtime and tool behaviour a plan relies on is probed or `unverified`; tool claims sit in `docs/plans/probes.md`; a refuted claim or a shared fix gets a sweep (grep the old form, every hit fixed or kept; the verifier reruns it); live output is captured before code or bodies that branch on it; a probe claim names the inputs it covered; nothing is cleared without a probe | `CLAUDE.md`, `planner.md`, `chief.md`, `verifier.md`, `deployer.md`, `tester.md` | prompt | none: recurred 8 times |
| L10 | 12-03 | "At most one" rules have a unique index with matching case and NULL behaviour, a mapped error and a two-writes test; input schemas hold only user-settable fields; URLs are http(s) | `planner.md` | prompt | 2027-01-04 |
| L11 | 12-04 | Pasted values: allow-list and a match read before a write; production runbook commands get probe rows | `planner.md`, `security-auditor.md` | prompt | 2027-01-04 |
| L12 | 12-04 | Each criterion and new i18n key names its step; each hand-off and each brief names an output file inside the agents' prefixes | `planner.md`, `chief.md` | `restrict-paths.sh` blocks the write | 2027-01-04 |
| L13 | 12-04 | Plans over about 500 lines are split per sub-phase; briefs cite sections; plans written before newer lessons are re-checked before code | `planner.md`, `chief.md` | prompt | 2027-01-04 |
| L14 | 12-04 | Config that ships is tested from the committed file | `planner.md` | prompt | 2027-01-04 |
| L15 | 12-04 | Speed budgets state sample size and phases; misses on too few samples are re-measured | `planner.md`, `tester.md` | prompt | 2027-01-04 |
| **Building and testing** ||||||
| L16 | 12-04 | Parallel steps start from one finished plan; the implementer runs targeted tests; the chief's sync run is the full suite; nothing is "flaky"; "red first" never runs in parallel with its code; mutation checks are the implementer's, with the restore shown | `chief.md`, `implementer.md`, `planner.md`, `tester.md`, `verifier.md` | prompt | 2027-01-04 |
| L17 | 12-04 | The implementer changes only what is listed and reports every departure; the plan is updated before the verifier | `implementer.md`, `designer.md`, `chief.md` | prompt | 2027-01-04 |
| L18 | 12-04 | No verifier loop without a current coverage table at `studio/e2e/<slug>.coverage.md` mapping every case and criterion clause; the tester re-maps after each plan revision | `chief.md`, `tester.md`, `verifier.md` | `coverage.py check`; verifier-gate hook (`Plan:` line) | none: recurred 8 times |
| L19 | 12-04 | UI changes get a smoke run whose checklist is the run log; rows rerun unless "kept"; the chief reads the log | `chief-playbook.md`, `tester.md`, `planner.md` | prompt | 2027-01-04 |
| L20 | 12-04 | The probe guard test runs after the last probe write, before the verifier; probe self-tests use a local stub or space live calls and stop at a rate limit | `tester.md`, `chief.md` | `e2e-probe-guards.test.ts` | 2027-01-04 |
| L21 | 12-03 | Near misses for every match rule and for navigation effects; a remount row for every UI fix; a regression test for each verifier finding | `tester.md`, `chief.md` | prompt | 2027-01-04 |
| L22 | 12-02 | Changes that answer before the router get a browser check of each flow with the real `.data` URLs | `chief-playbook.md` | prompt | 2027-01-04 |
| L23 | 12-02 | JS-built Requests do not show network framing; parser fixtures are real shop pages | `tester.md` | prompt | 2027-01-04 |
| **UI and copy** ||||||
| L24 | 12-04 | Touch targets are measured at the hit area; size fixes go in the shared `ui/` component; disabled controls explain themselves on touch | `tester.md`, `designer.md` | prompt | 2027-01-04 |
| L25 | 12-03 | The copy pass covers `ui/` literals and page titles; a display fix lists every place the value is shown | `content-i18n.md`, `implementer.md` | `locales.test.ts` (keys only) | 2027-01-04 |
| L26 | 12-04 | The designer runs and quotes exactly `pnpm --dir studio typecheck` | `designer.md` | prompt | 2027-01-04 |
| **Deploy** ||||||
| L27 | 12-04 | After-deploy rows are marked in plans, listed in both deployer briefs, owned, and all recorded; the preflight checks production claims; event rows use a trigger, two reads and an identity check, for the chief's own reads too; a failure seen only on a deployed host gets read-only log evidence before a local repro | `planner.md`, `deployer.md`, `chief.md` | prompt | 2027-01-04 |
| L28 | 12-04 | Client steps give commands for every config scope and install, and say what the client will do; a full-replace body starts from the live read, with the diff in the preflight | `planner.md`, `deployer.md`, `chief-playbook.md` | prompt | 2027-01-04 |
| L29 | 12-04 | Log queries check retention, page by time slice and state the window | `deployer.md` | prompt | 2027-01-04 |
| **Team process** ||||||
| L30 | 12-04 | Returns stay within 40 lines and cite files; follow-ups resume the agent unless past about 150k tokens; big runs are split; effort is lowered only for Trivial and local config work; agents do not re-read `CLAUDE.md` | `chief.md`, `chief-playbook.md`, `verifier.md`, `tester.md`, `content-i18n.md`, `implementer.md`, `planner.md` | prompt | 2027-01-04 |
| L31 | 12-04 | The improver applies only quoted user approval of named items; `CLAUDE.md` items need the user directly; lessons adopted mid-run reach the steps still ahead; the improver runs when a retro names an unadopted recurring problem | `improver.md`, `chief.md` | prompt (Claude Code blocks relayed `CLAUDE.md` writes) | none: never removed |
| L32 | 12-04 | The retro writes memory with Edit or Write, and gets per-agent tokens, wall-clock and verifier returns from the chief | `retro.md`, `chief.md` | prompt | 2027-01-04 |
| L33 | 12-04 | Retro telemetry; `coverage.py` skeleton and check before every verifier loop; generated team map | `retro.md`, `chief.md`, `tester.md`, `improver.md` | scripts (`docs/agents/tools/coverage.py`, `team_map.py --check`) | 2027-01-04 |
| L34 | 12-04 | Subagents never call state-changing MCP tools: the 8 cimelia write tools for all 11, `cloudflare` `execute` for all but the deployer (load check with an unknown name pending, T13) | agent frontmatter | agent frontmatter (disallowedTools) | none |
| L35 | 12-04 | Scripts that hold a secret get a shell threat model in the plan with a test per leak path; user-run scripts print each step, end on a fixed line and are rerunnable | `planner.md`, `security-auditor.md` | prompt | 2027-01-04 |
