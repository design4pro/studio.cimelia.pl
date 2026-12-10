# Coding standards

Judgement rules for code in this repo. One rule per bullet, with the reason after the dash. Read before writing or reviewing code. Navigation, commands and safety rules are in `CLAUDE.md`.

## Structure

- Business logic lives in the service layer, `app/server/inventory/*`, never in routes or MCP tools. The UI routes and the MCP tools share it, so a rule written in one place holds for both.
- Zod schemas live in `app/lib/schemas`; an input schema holds only user-settable fields. A schema that accepts server-owned fields lets a caller set them.
- UI components come from shadcn in `app/components/ui`, added with the shadcn CLI or MCP. A size or style fix goes into the shared `ui/` component, not into one call site, so every use gets it.
- When a route and a component carry the same bead facts, name one type and one formatter; do not copy fields or helpers. Two copies drift apart, and a fix to one leaves the other showing the old value.

## Data and security

- Every DB query on user data is scoped by `userId`, MCP tools included, with no exceptions. A query without it leaks one user's inventory to another.
- MCP tools take the user from the OAuth session, never from tool input. Input from the caller cannot name whose data it touches.
- A rule of the form "at most one X" is a unique index, with the same case and NULL behaviour as the rule, a mapped error, and a test of two concurrent writes. A check in code alone loses the race.
- A URL taken from a user is http or https only, and what is fetched from outside is bounded. Other schemes and unbounded bodies turn the Worker into a proxy or exhaust its memory.
- Secrets, cookies, passwords and home-folder paths never go into the repo, committed run logs or tool output. A leaked value stays in git history.
- A byte cap on a request or a row is proved with a full payload of the widest characters its schema accepts. Text length is not byte length: JSON writes a control character as six bytes.
- A query that binds a list sized by user data chunks it or states its cap, with a test at the largest list. D1 refuses more than 100 bound parameters, and a change that lengthens a list breaks queries it never touched.

## Schema and migrations

- A schema change is made in `app/server/db/schema.ts`, then `pnpm db:generate` and `pnpm db:migrate:local`. Applied migrations are never edited by hand. Hand edits drift from what production has already run.

## UI copy

- Every UI string goes into both `app/locales/en` and `app/locales/pl`, and `locales.test.ts` keeps the keys in step. A missing key shows the raw key to a user.
- Polish copy reads as native Polish, with real beading terms, not a word-for-word translation. The shop's customers read it as a brand voice.
- A copy change covers the literals in `ui/` components and the page titles, and a fix to a displayed value lists every place the value is shown. Both are easy to miss and leave the old text on screen.

## Runtime behaviour

- Probe runtime behaviour before relying on it: URL normalisation, request framing such as Content-Length, header handling, error types, and what a library does in workerd. Cite a probe (a test run in workerd, or the docs quoted); until then mark the claim `unverified`. A guess about the runtime ships as a bug that only shows in production.
- A Request built in JavaScript shows no network framing, so a test of framing runs against a real request. The test would otherwise pass for the wrong reason.
- Parser tests use real shop pages as fixtures (`test/fixtures/`), not hand-written HTML. The shop's markup is what breaks the parser.

## Tests

- Each match rule gets near-miss cases, not only the matching case and a clear miss. Boundaries are where match rules break.
- A fix to a UI remount or navigation effect gets a case that exercises the remount. Without it the old behaviour comes back unseen.
- Each finding from a review gets a regression test. A finding with no test returns.
- Touch targets are measured at the hit area, and a disabled control explains itself on touch, where there is no hover. Touch users get no tooltip.
- A keyboard shortcut is a plain letter unless it has a test on a layout where the key needs AltGr or Shift. A handler that returns on `altKey` blocks AltGr, so a symbol key bound behind it is unreachable for Polish users.
- A rule about where input is ignored is enforced on every event of a gesture, not only the first, and a test drags across the excluded area. A check at the first event alone lets the gesture paint into the area once it moves.
- A geometry rule the spec states for several Stitches gets a case per Stitch, with the expected value worked out from the spec's words, not read off the layout code. An expectation copied from the output keeps the bug: the peyote Worn ring passed with a half-bead gap.

## Config

- Config that ships is tested from the committed file, and an MCP server in `.mcp.json` names a version, never `@latest`. A test of a copy proves nothing about the file that deploys, and an unpinned server changes under you.
