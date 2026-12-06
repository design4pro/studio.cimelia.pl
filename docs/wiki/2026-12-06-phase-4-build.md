# Phase 4 build: decisions, status, follow-ups

On 2026-12-06 (code at `design4pro/studio.cimelia.pl@34ea027`, branch `feat/phase-4-bead-mode`), the Phase 4 build ran under auto-accept after planning ([planning page](2026-12-06-phase-4-planning.md)). Retro: `docs/retro/2026-12-06-phase-4-bead-mode.md`.

## Decisions

- On 2026-12-06 the user chose the CSRF guard for the Phase 4 JSON routes as a per-route `application/json` requirement (`jsonAction` and `readJsonBody`, `app/server/json-action.ts`), after the security review found the Worker's origin check lets a write through with no Origin header. A cross-origin POST test refuses with 403 (`876d7e5`).
- On 2026-12-06 an empty Deduction (every line would subtract nothing) is refused (`1274680`), after the spec review found it blocked a real Deduction (decision 33).
- On 2026-12-06 a unit mismatch on a shopping-list re-add replaces the open amount and is reported to the user (`e11c9e0`).
- On 2026-12-06 the `warning` colour token is used for Short and low-stock badges and for AA contrast (`c8c6423`, `72c3f05`; token in `app/app.css`).
- On 2026-12-06 the designer bar has a `full-bar` Tailwind variant (`app/app.css`): with room, Bead Mode is a button in the bar; below it, it opens from a menu (`app/components/designer/design-editor.tsx`).
- On 2026-12-06 `canAutoTurn` on `StitchRules` replaces stitch-name checks for the auto-turn control (`18243d8`).

## Status

- On 2026-12-06 PR #38 (https://github.com/design4pro/studio.cimelia.pl/pull/38) is open into `develop`, 59 commits ahead at `34ea027`.
- On 2026-12-06 release PR #17 (`develop` into `main`) is merged.
- On 2026-12-06 migration 0003 (tables and indexes for Phase 4) reaches staging when PR #38 merges into `develop`; production and `pnpm db:migrate:remote` need the user's yes.

## Follow-ups (from the 2026-12-06 session)

- Close issues #26-#37 after the release: closing keywords do not fire on a PR into `develop`.
- Update `docs/deploy/auto-deploy.md`: header still says "draft, not active".
- Run an iPad Safari smoke before release; after deploy to staging check the pagehide keepalive and Subtract then Undo.
- Release notes: migration 0003 needs the user's yes for staging and production.
- `bug-hunter` to diagnose `categories.spec.ts:54` (cold-start flake).
- Optional `colorHex` on `MaterialRow`; "Add all bought" as a separate ticket; a DESIGN.md shopping-list pattern.
- Retro candidates not yet applied: see the retro page.
