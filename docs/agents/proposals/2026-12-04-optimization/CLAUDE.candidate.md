# cimelia.pl

Cimelia is a jewelry-making brand. This folder holds everything for it:

| Path | What |
| --- | --- |
| `studio/` | **Cimelia Studio**: an app at https://studio.cimelia.pl; `inventory.cimelia.pl` redirects there (own git repo: github.com/design4pro/studio.cimelia.pl). Details are in `studio/CLAUDE.md` and `studio/README.md` |
| `.worktrees/<slug>/` | Extra working trees of the `studio` repo, one per parallel task (`docs/agents/git-workflow.md`) |
| `dns-cimelia-pl.md` | DNS move OVH → Cloudflare. Apex/www will point to a Shopify store later; leave the `studio` and `inventory` subdomains alone |
| `docs/agents/` | Agent team map, pipelines, lessons, git workflow |
| `docs/plans/` | Plans written by the `planner` (one file per task); `probes.md` is the tool-claims ledger |
| `docs/retro/` | Retrospectives and `metrics.md` (by `retro`) |
| `.claude/agents/` | The specialist team. Sessions here start as `chief` (see `.claude/settings.json`) |

Open Claude sessions in **this folder** (not `studio/`), otherwise the team, hooks and MCP servers are not loaded. Run app commands with `pnpm --dir <tree> <script>`, where the tree is `studio` or `.worktrees/<slug>`.

## Working rules (all agents)

- pnpm only. Never npm/yarn.
- **One session per working tree** (`tree-lock.py` blocks a second one). Your brief names your tree and port; the user's dev server on :5173 is theirs. Installs, builds and probes that need their own `node_modules` run in `../cimelia-scratch/<slug>/` with its own `--store-dir`. On a store or `node_modules` path you did not expect, stop and report; do not reinstall.
- Done = `pnpm --dir <tree> typecheck` and the full `pnpm --dir <tree> test` pass on the final tree. The implementer runs typecheck and the tests for its change; the chief's sync run and the verifier run the full suite; CI's `check` runs both on every PR.
- Every DB query on user data is scoped by `userId`. No exceptions, including MCP tools.
- Every UI string goes into both `app/locales/en` and `app/locales/pl` (the `locales.test.ts` test checks key parity). Polish copy must read as native Polish.
- Schema changes: edit `app/server/db/schema.ts`, then `pnpm --dir <tree> db:generate`. Never hand-edit applied migrations.
- **Probe behaviour outside our code before you rely on it**: workerd and the URL parser, libraries and their errors, React Router lifecycle, CLI tools and flags, third-party clients, the shops we parse, and production (what is live, logs, retention). Cite a probe: a test run in workerd, the docs or `--help` quoted, a source line, or a saved real response. Until then the claim is `unverified`; tool claims get a row in `docs/plans/probes.md`. The chief has each one probed before code or a production step depends on it. This holds for fixes in review loops and for claims relayed from audits.
- **Production actions need the user's yes in chat, every time**: deploys, remote migrations, `wrangler secret`, any `--remote` write, `git push`, GitHub settings, a cimelia MCP tool that changes data, anything in Cloudflare that changes state. `guard-git.py` and the `ask` list prompt for these; merges, force pushes and history rewrites are blocked outright.
- Secrets (`.dev.vars`, `.env*`) are off limits: never read, copy, list, search for, test for or print them, also in build output. Recursive copies exclude `.dev.vars*` and `.env*`. Cookies, tokens and passwords (even of local test users) and home-folder paths never appear in a tool call, its output or the repo. `guard-secrets.py` enforces the file part.
- Create and change files with Write and Edit, not Bash; generators (`db:generate`, `shadcn add`) are fine.
- **Team config has no git.** Only the improver changes agent prompts, skills, `CLAUDE.md` and `docs/agents/`, after the user approves; only the user changes settings, hooks and `.mcp.json`. `protect-config.py` enforces this and keeps a copy of every change in `../cimelia-config-snapshots/`.
- **A denial means stop.** If a tool call or command is denied or blocked by a hook, do not look for another way to reach the same target. Stop and report what was denied and why you needed it.
- **The user's constraints in a brief override your own checklist.** If a brief says, for example, "no remote commands", skip any checklist step that would break it, and report that step as not run.
- CI: `studio/.github/workflows/ci.yml` runs typecheck and tests on every PR. There is no automatic deploy.
