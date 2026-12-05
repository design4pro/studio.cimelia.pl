# cimelia.pl (brand folder)

The app and its agent team live in `studio/` (repo `design4pro/studio.cimelia.pl`). Open Claude sessions in `studio/`, not here: this folder has no team, hooks or MCP servers.

- `dns-cimelia-pl.md`: DNS move OVH → Cloudflare. Apex/www will point to a Shopify store later; leave the `inventory` and `studio` subdomains alone.
- `.worktrees/`: git worktrees of the studio repo.
- `_pre-move-2026-12-04/`: the team files as they were before the move. Read-only, kept for a rollback (`studio/docs/plans/move-team-into-studio.md` §4.3).
