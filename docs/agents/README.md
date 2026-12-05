# cimelia.pl agent team

Sessions in this repo start as **chief** (`.claude/settings.json` → `"agent": "chief"`). The chief triages, delegates and reports; it does not edit files. To work with one agent directly: `claude --agent <name>`.

| Agent | Job |
|---|---|
| chief | Triage, delegate, report |
| implementer | App code |
| tester | Unit and e2e tests |
| verifier | One review per change: PASS or FAIL |
| designer | UI and visual design, `DESIGN.md` |
| content-i18n | en/pl strings and copy |
| researcher | Docs and options (read-only) |
| deployer | CI and releases (reads only) |
| planner | Optional: plans for large features |
| security-auditor | Optional: security review on request (read-only) |

Pipelines and "done" are in `.claude/agents/chief.md`. Agents never read secrets files (`.dev.vars`, `.env*`). Production actions need the user's yes (`CLAUDE.md`).

MCP servers: `shadcn`, `cloudflare` (only the deployer reads through it), `playwright`, and `cimelia` / `cimelia-preview` (the app's own MCP; no agent may call its write tools).

The old process (retros, lessons, proposals, team tools) is in git history up to commit 522aacc.
