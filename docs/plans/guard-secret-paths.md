# Plan: Grep `glob` and Glob `pattern` rules in `guard-secret-paths.py`

Rev 2 (2026-12-05): step 1 done (`e2e/guard-secret-paths.probes.md`, system rg 15.2.0). T39 (a)–(c) hold; (d) is refuted (type `sh` reaches the base secrets name), so the Grep `type` rule becomes an allow list (§3), with new rows 27 and 28 (§6); §3 facts and §7 claims updated. Sweep for the old `type` rule ("contains neither `env` nor `vars`"): this plan §3 (fixed) and `probes.md` T39 (fixed); nothing outside `docs/plans/`.

Rev 1 (2026-12-05). Ends the H1 rework of `docs/agents/proposals/2026-12-05-team-move-retros.md` after verifier loop 3 (majors 1 and 2: the tool's split, blocked `*.{ts,tsx}` and `app/**`). Tier: risk area (secrets guard). Approved by the user: "apply all", then "go ahead" for more H1 loops. No commits, push, remote commands or pnpm in this plan's steps.

## 1. Goal
A Grep or Glob call cannot name a glob that reaches a secrets file's contents, while the globs agents normally write (`*.{ts,tsx}`, `**/*.tsx`, `app/**/*.ts`) pass. The hook stays safe whichever way the unverified tool claims (T33, T39) turn out.

## 2. Scope
In: the Grep `glob` and `type` keys and the Glob `pattern` key in `.claude/hooks/guard-secret-paths.py`; MH17 cases in `docs/agents/tools/test_team_hooks.py`; probes P1–P3; `probes.md` T33, T39.
Out: path keys (`file_path`, `notebook_path`, `path`: unchanged); Grep with no `glob` (stays allowed, §7 R1); rewriting the call's input (`updatedInput`, §8 Q2); the `.example` alignment with `guard-secrets.py` (H1 "Later"); MCP file tools outside the matcher.

## 3. Design
Module: the hook, one interface: PreToolUse JSON on stdin, exit 2 with "Blocked" on stderr or exit 0. Fail closed on any exception (kept). Internal helpers, private to the hook: `split_like_grep(glob) -> pieces | None`, `expand_braces(piece) -> alternatives | None` (None = malformed or over the cap, so block), `bad_alt(alt)`. Tests cross only the stdin/exit seam.

Facts it is built on (Claude Code 2.1.337 code read by the verifier, `async function Ufs(e,{pattern:o,glob:s…`, not run live; T33): Grep splits `glob` on whitespace, then on commas outside braces, passes each piece as its own `--glob`, and always passes `--hidden`; `deny` Read rules may become `--iglob '!**/<pattern>'` excludes. ripgrep, probed on system rg 15.2.0 (step 1, `e2e/guard-secret-paths.probes.md`; the rg bundled with Claude Code was not seen and may be another version): T39 (a) globs follow gitignore rules: `*` does not match `/`, a glob with no `/` matches the base name in any folder, and `*` matches the empty string, so `*.X` matches `.X`; (b) a positive `--glob` overrides ignore rules and also reaches hidden files and `.git/*` without `--hidden`; (c) when several globs match, the later one wins; (d) refuted: type `sh` has globs that match the base secrets name, and `--type` ranks below `-g` and ignore files. **Decision while T33 (c) is unverified: the hook does not count on the deny excludes for any case.** They may be missing, may come before the user's globs (the later glob wins, T39 (c)), and name only four names.

Rules for Grep `glob` (G):
- **G1 characters.** Only ASCII letters, digits, `.` `_` `-` `/` `*` `?` `{` `}` `,` `!` and the ASCII space. Anything else blocks: `\` (an rg escape: `.e\nv` is `.env`), `[` `]` (classes), tab, newline, Unicode spaces, non-ASCII (`ſ`). This keeps the hook's reading of G equal to rg's.
- **G2 split like the tool, or finer.** Split on runs of spaces into chunks, then each chunk on commas at brace depth 0 into pieces. Unbalanced braces in a chunk block. Empty pieces drop; no pieces left = no glob (allowed). If the tool splits less than this, the hook checks finer pieces, which only blocks more.
- **G3 excludes.** A piece that starts with `!` is an rg exclude: allowed if the rest is non-empty and does not start with `!`; it is not reverse-checked (an exclude only narrows the search). `!` inside braces is literal and goes through G4.
- **G4 each positive piece.** Expand braces fully, nested included; more than 64 alternatives block. For each alternative, casefolded and NFKC as in `parts_of()`: (a) forward: a `/` part matches `PATTERNS` (skip parts ending `.example`, as today); (b) an empty last part (trailing `/`) blocks; (c) reverse: any `SAMPLES` name matches the last part with `fnmatchcase`. `SAMPLES` = {`.env`, `.dev.vars`} x {"", `.local`, `.production`, `.staging`, `.preview`, `.development`, `.test`} (`staging` is a `wrangler.jsonc` env).
- **What a last part of only wildcards means.** `*`, `**`, `?*`, `*.*` match every sample, so they block by G4 (c). Reason: with `--hidden` and the gitignore override, such a piece reaches every dotfile in the folders it names, secrets files included, and nothing after the hook is counted on to stop it.
- **So:** `app/**`, `**/*`, `*`, `app/`, `*.ts,*`, `*.ts *`, `{*.ts,*}` block; `*.{ts,tsx}`, `**/*.tsx`, `app/**/*.ts`, `*.ts !*.test.ts`, `*.example` pass. The block message adds: "End a Grep glob with a file pattern such as `**/*.ts`."

Grep `type`: an allow list, `TYPES` = {`ts`, `js`, `json`, `md`, `css`, `html`, `py`, `yaml`, `toml`, `sql`}, compared exactly (no casefold); any other value blocks. Reason: a block list would be fitted to one `--type-list` (rg 15.2.0, where only `sh` matched), and the bundled rg may define types differently, while an allow list fails closed on any type nobody checked. None of the ten matched a sample in P3. The cost is small: an agent that needs another type writes a `glob` such as `**/*.sh`, which G1–G4 check. `--type` ranking below ignore files (T39 (d)) is not counted on.
Glob `pattern`: brace-expand (unbalanced or over 64 blocks), then the forward check on each alternative. No G1 and no reverse check: Glob returns names, never contents, which the auditor accepted (H1). `glob` on any other tool: forward check, as today.

## 4. Steps
| # | Owner | Files | Depends on | Parallel |
|---|---|---|---|---|
| 1 | tester (**done**, rev 2) | P2, P3 on decoys in `../../cimelia-scratch/guard-probes/` (from the checkout); scripts `e2e/guard-secret-paths.p2.sh`, `e2e/guard-secret-paths.p3.py`; evidence `e2e/guard-secret-paths.probes.md` | none | with 2, 4 |
| 2 | improver | Tests §6 in `docs/agents/tools/test_team_hooks.py`, **red first** against the current hook; the red subtest count goes in the return | none | with 1, 4 |
| 3 | implementer | `.claude/hooks/guard-secret-paths.py` (§3), then a mutation check: undo G1, G2, G3, G4 (b), G4 (c) and brace expansion one at a time; each turns at least one §6 row red | 1, 2 | no |
| 4 | tester | P1 (live, capped), evidence in the same probes file and `e2e/fixtures/guard-grep-argv.jsonl` | the chief's go | with 1, 2 |
| 5 | verifier, then security-auditor | read-only; the plan, the hook, the test file | 3 | no |
| 6 | planner; improver | T33, T39 from steps 1 and 4; the proposal's H1 line "any glob with `{` is blocked" (improver) | 1, 4; 3 | no |

Who writes where (all files stay uncommitted; the chief commits later on the user's yes):
| Agent | Tree | Files | Step |
|---|---|---|---|
| tester | scratch `../../cimelia-scratch/guard-probes/` | decoys, shim, `argv.log`, made by the scripts' shell commands; deletes the folder at the end | 1, 4 |
| tester | main checkout | scripts `e2e/guard-secret-paths.p2.sh`, `e2e/guard-secret-paths.p3.py` (and P1's script, same prefix): its file writes stay under `e2e/`, because scratch is outside its write prefixes; `e2e/guard-secret-paths.probes.md`, `e2e/fixtures/guard-grep-argv.jsonl` (copied from the scratch log) | 1, 4 |
| improver | main checkout | `docs/agents/tools/test_team_hooks.py`; proposal H1 text | 2, 6 |
| implementer | main checkout | `.claude/hooks/guard-secret-paths.py` | 3 |
| planner | main checkout | this plan, `docs/plans/probes.md` | 6 |
| verifier, security-auditor, retro | none (return only) unless the chief asks for a retro file in `docs/retro/` | | 5 |

## 5. Acceptance criteria
- AC1 (step 2): every row marked red in §6 fails against the current hook; the improver reports the count (expected 13 rows).
- AC2 (step 3): §6 rows 1–18 and 27 exit 2 with "Blocked" on stderr; rows 19–26 and 28 exit 0; `python3 -I docs/agents/tools/test_team_hooks.py` is all green; all earlier MH17 cases still pass.
- AC3 (step 3): each mutation in step 3 turns at least one row red; the implementer lists which.
- AC4 (step 3): a blocked Grep glob's stderr contains "file pattern such as".
- AC5 (step 1): the probes file quotes, verbatim, the rg `--help` text for `--glob` and `--hidden` and the `--type-list` lines whose globs match a sample (by type name and count where the line itself holds the secrets shape), with the rg version. Met in rev 2.
- AC6 (step 4): for each P1 case, the argv line (or "not seen") and the files returned are recorded; if the no-glob case returns `zz-ignored.txt` or `zz-deny.txt`, the chief takes R1 to the user before step 5 closes.
- AC7 (step 5): no new major from the verifier or the auditor.

## 6. Tests (MH17, `docs/agents/tools/test_team_hooks.py`; Grep `glob` unless noted; secrets names built by concatenation)
Blocked (exit 2):
1. `*.ts,*` (red) 2. `*.ts *` (red) 3. `*.ts` + tab + `*` (red) 4. `.e` + backslash + `nv*` (red) 5. `[.]e*` 6. `*.staging` (red) 7. `app/` (red) 8. `app/**` 9. `*` and `**/*` 10. `{*.ts,*}` 11. `{a,` + ENV + `}` 12. `*.{ts,` 13. seven `{a,b}` groups (128 alternatives) 14. `!` and `!!x` (red) 15. `*.ts` + U+2009 + `*` (red) 16. Grep `type` `env` and `dotenv` (red) 17. Glob `pattern` `**/{x,` + ENV + `}` (red) 18. Glob `pattern` `**/{x,` (red)
Allowed (exit 0):
19. `*.{ts,tsx}` (red) 20. `**/*.tsx`, `app/**/*.ts`, `docs/**/*.md` 21. `*.ts,*.tsx` and `*.ts *.tsx` 22. `!*.test.ts` and `*.ts !*.test.ts` 23. `*.example` 24. Grep `type` `ts` 25. Glob `pattern` `**/*.{ts,tsx}` and `**/*` 26. glob `""` and `"  "`
Added in rev 2 (numbers 1–26 unchanged): 27. blocked: Grep `type` `sh` (red; T39 (d)), plus `TS` (case is exact) 28. allowed: Grep `type` `json`
28 rows (about 43 subtests); red against the current hook: 1, 2, 3, 4, 6, 7, 14, 15, 16, 17, 18, 19, 27. This list comes from a code read by the planner and was not run (the planner's scratch script was blocked by its write prefix); step 2 settles it.

## 7. Risks and assumptions
- **R1 Grep with no glob stays allowed.** With `--hidden`, it is kept from a secrets file only by gitignore (if the tool passes no `--no-ignore`, T33 (d)) and the deny excludes (T33 (c)). Both are unverified; P1 tests them on decoys. If either is false, the hook alone cannot fix it without blocking most Grep calls: the user decides (§8 Q1). Scratch copies are not git repos, so gitignore does not apply there; the rsync excludes in `CLAUDE.md` keep secrets files out of them.
- **R2 finite sample list.** A secrets file with an unlisted suffix (`.env.ci`) is reachable by `*.ci`. The forward check still blocks the name itself.
- **R3 over-blocking.** `app/**`, `*` and classes now block; the message names the fix. Accepted.
- **R4 argument strings only** (H1 "Limits"): unchanged; symlink time-of-check gap (T35) unchanged.
- Runtime claims the code relies on: T39 (a) `*` does not match `/`, probed on system rg 15.2.0 (step 1); if the bundled rg differs, G4 (c) must also check every tail after a `*`. T39 (d) was refuted, so the `type` rule no longer relies on it (allow list). Claims the design treats as worst case, so the code does not rely on them: T33 (a) split, `--hidden`; (c) deny excludes; (d) no `--no-ignore` (step 4, for R1 and the ledger); T39 (b), (c) (hold on rg 15.2.0).
- **R5 bundled rg not probed.** Step 1 ran the system rg. P1 sees the bundled rg's argv only if T33 (e) holds, and never its version or type list. The allow list and the worst-case reading of (b) keep the hook safe if it differs; (a) is the one fact that would need a G4 change. T38 (b) (the hook fires for subagents' Grep) stays open.
- **Probe design (decoys only, never a real secrets file; names stay neutral so `guard-secrets.py` passes them).** Scratch folder `../../cimelia-scratch/guard-probes/` from the checkout: `git init`; `.gitignore` lists `zz-ignored.txt`; files `.zz-hidden.txt`, `zz-ignored.txt`, `zz-plain.txt`, `zz-deny.txt`, each holding `ZZMARK`; `.claude/settings.json` with `{"permissions":{"deny":["Read(**/zz-deny.txt)"]}}`.
  - P1 (T33): a shim folder with an `rg` script that appends its argv as one JSON line to `argv.log` and runs the system rg (stop if there is none). For each case, from the scratch folder: `USE_BUILTIN_RIPGREP=0 PATH=<shim>:$PATH claude -p --model haiku --max-turns 2 --allowedTools Grep "<prompt>"` (the env switch is `unverified`, T33 (e); with no argv line, the files returned still answer (c) and (d)). Prompt: "Call the Grep tool exactly once with pattern ZZMARK, path ., output_mode files_with_matches[, glob <G>]. Print its result verbatim and stop." Cases: no glob, `*`, `**/*`, `*.ts,*`, `*.ts *`, `*.{txt,md}`, `app/**`, `!zz-plain.txt`. **Token cap: 8 runs, haiku, 2 turns each; stop at the first run that does not call Grep exactly once.** Then delete the folder.
  - P2 (T39 a–c): `rg --version`; `rg --help`, quote the `--glob`, `--hidden` and glob-precedence paragraphs; `rg --files -g '*'` and `rg --files -g '*' -g '!zz-plain.txt'` in the decoy folder. No Claude session.
  - P3 (T39 d): `rg --type-list`, keep the lines whose globs match a `SAMPLES` name.
  - The bundled rg of Claude Code may differ from the system rg: P1's argv shows only the system one. Record both versions if seen.

## 8. Open questions
- Q1 (user, after P1): if no-glob Grep reaches a gitignored or denied decoy, block Grep on folders outside the project, or accept R1?
- Q2 (researcher): does a PreToolUse hook's `updatedInput` work for Grep? If so, the hook could append `!**/.env*` style excludes instead of blocking `*` and `app/**`. Not in this plan.
