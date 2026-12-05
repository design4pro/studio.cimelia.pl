# Proposal 2026-12-02: rename `inventory/` to `studio/` (Cimelia Studio)

Status: approved by the user in chat ("Yes, apply all"). Items 1 and 5–19 applied by the improver on 2026-12-02. Items 2–4 were done by the implementer.

Source: a user request (the app becomes Cimelia Studio). No retro was involved.

What does not change: the domain `inventory.cimelia.pl`, the Cloudflare names (`cimelia-inventory` Worker and D1, `cimelia-inventory-images` R2), the GitHub repo `design4pro/inventory.cimelia.pl`, the code module `app/server/inventory/` and `test/inventory.test.ts`. `docs/plans/*`, `docs/retro/*` and `dns-cimelia-pl.md` are history and stay as written.

Rule for every item: `inventory/` → `studio/`, `pnpm --dir inventory` → `pnpm --dir studio`, `git -C inventory` → `git -C studio`. Changes beyond that are shown as diffs.

| # | File | Change | Owner |
|---|---|---|---|
| 1 | `CLAUDE.md` | rows L7, L8, L14, L18, L21, L26 (paths and commands); the product name | improver |
| 2 | `.claude/settings.json` | paths | implementer (user-applied area) |
| 3 | `.claude/launch.json` | paths | implementer |
| 4 | `.claude/hooks/restrict-paths.sh` | paths | implementer |
| 5 | `.claude/skills/react-router`, `.claude/skills/shadcn` | links point to `../../studio/.agents/skills/...` | improver |
| 6 | `.claude/agents/chief.md` | paths; product name | improver |
| 7 | `.claude/agents/content-i18n.md` | hook paths, locale paths; Polish weaving terms | improver |
| 8 | `.claude/agents/deployer.md` | hook paths, commands, `migrations/`, `.github/` | improver |
| 9 | `.claude/agents/designer.md` | hook paths, commands; "Inventory app" → "Studio app" | improver |
| 10 | `.claude/agents/implementer.md` | paths, commands | improver |
| 11 | `.claude/agents/improver.md` | hook path `inventory/CLAUDE.md` → `studio/CLAUDE.md` (same file, new name; no wider access) | improver |
| 12 | `.claude/agents/planner.md` | paths | improver |
| 13 | `.claude/agents/researcher.md` | path | improver |
| 14 | `.claude/agents/retro.md` | `git -C` | improver |
| 15 | `.claude/agents/security-auditor.md` | command; product name | improver |
| 16 | `.claude/agents/tester.md` | description, hook paths, commands; product name | improver |
| 17 | `.claude/agents/verifier.md` | paths, commands | improver |
| 18 | `docs/agents/README.md` | paths | improver |
| 19 | `docs/agents/lessons.md` | new row | improver |

## Diffs beyond the path rule

```diff
# 1 CLAUDE.md
-| `inventory/` | **Cimelia Inventory**: an app at https://inventory.cimelia.pl ...
+| `studio/` | **Cimelia Studio** (formerly Cimelia Inventory): an app at https://inventory.cimelia.pl ...
-... Apex/www will point to a Shopify store later; leave `inventory` alone |
+... Apex/www will point to a Shopify store later; leave the `inventory` subdomain (Studio) alone |

# 6 chief.md
-Right now it has one product, `inventory/` (see `CLAUDE.md` and `inventory/CLAUDE.md`).
+Right now it has one product, Cimelia Studio in `studio/` (see `CLAUDE.md` and `studio/CLAUDE.md`).

# 7 content-i18n.md
-... real beading terms (koraliki, drobne koraliki Toho/Miyuki, rozmiar 8/0, bigle, linka, żyłka, zapięcia). Do not use calques of the English text.
+... real beading terms (koraliki, drobne koraliki Toho/Miyuki, rozmiar 8/0, bigle, linka, żyłka, zapięcia) and, for patterns and weaving, schemat, rząd, ścieg peyote, ścieg ceglany (brick stitch), tkanie na krośnie. The first time you write a weaving term into the app, check how Polish beading shops use it and note it in your return. Do not use calques of the English text.

# 9 designer.md
-description: ... Inventory app screens (shadcn/ui, ...
+description: ... Studio app screens (shadcn/ui, ...
-- **Inventory app** (a dense, daily-use tool): ...
+- **Studio app** (a dense, daily-use tool): ...

# 15 security-auditor.md, 16 tester.md
-You audit the security of the cimelia.pl inventory app.
+You audit the security of Cimelia Studio, the cimelia.pl app.
-You test the cimelia.pl inventory app.
+You test Cimelia Studio, the cimelia.pl app.
```

Item 7 note: the user did not confirm "cegiełkowy", so the prompt uses "ścieg ceglany (brick stitch)" and asks content-i18n to check real usage first.

## Expected effect
Agents run commands and write files in the folder that exists. The hook write paths match the new folder, so they don't block valid writes. The skill links resolve again.
