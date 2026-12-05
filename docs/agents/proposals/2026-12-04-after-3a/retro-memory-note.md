# Retro memory note that the secrets hook blocked (2026-12-04)

The retro agent tried to add this to `.claude/agent-memory/retro/MEMORY.md` with a `python3 - <<'EOF'` script. The hook matched the word "rsync" in the prose and blocked it (item 8 of `../2026-12-04-after-3a.md`). The text below is copied from that command, unchanged. Item 9 has the retro apply it with Edit. Only the retro writes its memory.

## Edit 1: in the "Retros so far" line

Replace
```
(R9, OAuth revoke security fix + prod cleanup; code loops 2, script loop 1, 3 audits).
```
with
```
(R9, OAuth revoke security fix + prod cleanup; code loops 2, script loop 1, 3 audits), `docs/retro/2026-12-04-studio-deploy-b.md` (R10), `docs/retro/2026-12-04-beadbrush-parity-phase-3a.md` (R11, research+plan+3a feature; verifier PASS loop 1, 146 tests added, nothing committed). A1-A18 of the 12-04 consolidated proposal were applied at 12:01 DURING R11's run: date each R11 event vs 12:01 before calling a rule broken.
```

## Edit 2: before `## Fixed (adopted and held)`, and one line after it

Replace
```
## Fixed (adopted and held)
```
with
```
- **Shared env across SESSIONS (R11, 4th phase of shared-env family).** Another session's staging install rewrote `studio/node_modules/.modules.yaml` -> `e2e/.tmp/staging-probe-0d`; all pnpm scripts failed 12:09-12:14. No rule covers two sessions on one `studio/`. R11 candidate 1 (needs CLAUDE.md).
- **Parallel 'red first' + copies of the app (R5, R8, R11).** Tester ∥ implementer with red-first tests: implementer finishes first, tests never red, tester rsync-copies studio/ to break code. A11 (mutation = implementer, in studio/) adopted 12-04 12:01; parallel red-first step itself not covered. R11 candidate 2.
- **Path outside restrict-paths prefixes: 4x (R6, R8, R10, R11 designer hand-off to docs/plans/).** A1 adopted 12-04 (briefs); plan-defined hand-offs not covered.
- **Rule adopted mid-run not applied (R4, R11: A9 coverage table missing at verifier).**

## Fixed (adopted and held)
- R11: verifier did NOT see a real gap first (speed gate + run log caught N2, Row 3). Watch whether it holds in Phase 4.
```

## Edit 3: at the top of the watch list

Replace
```
## Watch list (seen once)
```
with
```
## Watch list (seen once)
- R11: agent claimed typecheck with `tsc --noEmit` instead of `pnpm --dir studio typecheck` (designer).
- R11: speed budgets without sample size (N3 p95 of 2-8 frames = noise); cost placed in the wrong phase (fill vs redraw).
- R11: agents >150k tokens even with fresh agents per follow-up (tester 201k, designer 218k, verifier 228k).
- R11: plan assigns files to steps but not criteria to steps (G10 hint missed in hand-off).
```

## Edit 4 (suggested by the improver, optional)

Add to "How to check quickly": `- Write memory with Edit or Write. A Bash script whose text holds the word "rsync" is blocked by the secrets hook (12-04) until H4 is applied.`
