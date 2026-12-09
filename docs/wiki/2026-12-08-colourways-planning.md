# Colourways planning

On 2026-12-08, after Phases 3a-6 were released (production `main` at `design4pro/studio.cimelia.pl@9434026`, deploy record in PR #104, both as reported), the user chose "Plan colourways". The planning was on branch `docs/colourways-plan` (code at `design4pro/studio.cimelia.pl@df3b930`). On 2026-12-08 nothing had been built.

Superseded later on 2026-12-08: the spec was built at `design4pro/studio.cimelia.pl@0cb26a5`, PR #117. See [Colourways build](2026-12-08-colourways-build.md).

This supersedes the deferral recorded in [Phase 6 planning](2026-12-07-phase-6-planning.md).

## Spec and tickets (2026-12-08, as reported)

- Spec #105, tickets #106-#114.
- First frontier: #106 and #107.
- #108 has the migration, so the user merges that PR.
- `warden` on #108 and #114.

## Confirmed by the user in chat (2026-12-08)

Each was the recommended option:

- two nullable columns on `design`;
- the Design file stays v1 and carries the current colourway only;
- one save, with a 256 KiB cap on the design save route;
- deleting a colourway has no confirm dialog, only Undo.

## Sources (2026-12-08, uncommitted at `df3b930`)

- ADR 0008, `docs/adr/0008-colourways-on-the-design-row.md`.
- ADR 0004, `docs/adr/0004-design-file-format-v1.md`, amended.
- `docs/plans/beadbrush-parity.md`, roadmap status updated.

See also [user preferences](user-preferences.md).
