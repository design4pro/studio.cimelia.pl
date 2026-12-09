# Retro: Ruler and centre-guide toggles (issue 151), 2026-12-09

Scope: issue 151, PR 160 (merged into develop as `3817ccf`), branch commits `9856558` (build) and `feeb029` (review fixes). Sources: the brief's facts as relayed, the commit stats of both commits, `CODING_STANDARDS.md` and the session log path named in the brief. The session log was not read line by line; token and time figures are as relayed. A last grep for the key handler and a perf script was refused by a hook rewrite, so those two facts are unchecked.

## What happened

Route: small clear change. One builder (about 66k tokens, 201 tool calls, 76 min) built the Ruler and Grid-with-centre-guides toggles (17 files, 794 lines). Standards-reviewer (42k), spec-reviewer (55k) and translator (19k) ran in parallel. A fresh fix builder (136k, 96 tool calls, 30 min) fixed the findings in `feeb029` (10 files). Then PR, CI green, merge, close. Matt commented on and closed the issue without ticking its acceptance boxes. Machine load average 200-270 from other sessions made the builder's full `pnpm test` take 30 min and fail 8 test files and 110 e2e tests on timeouts; CI was the first clean full run.

## Candidates, most severe first

### 1. A full local test run is not usable under machine load, and nothing says what to do
Category: automated checks / information access.
Evidence: builder run as relayed (8 files, 110 e2e timeouts, 30 min full vitest). Same family as `docs/wiki/ci-and-test-failures.md` (load timeouts on 2026-12-07 and 2026-12-08), now at load 200-270.
Proposed change, one line in `.claude/agents/builder.md` under its check steps: "Run `uptime` before a full `pnpm test` or `pnpm test:e2e`. At a load above 30, run only the files and specs your diff touches, then say in the hand-off that the full run is left to CI; never report timeouts from a loaded machine as failures of the code." Offer for the user; a fresh `builder` applies it.

### 2. A key handler that returns on `altKey` hides symbol shortcuts on AltGr keyboards
Category: coding standards (judgement call; a lint rule cannot know which keys are symbols).
Evidence: first build `9856558` bound Grid to `#` in `app/components/designer/design-editor.tsx`; the handler returns on `altKey`, and AltGr reports `altKey` on many Polish and German layouts, so `#` was unreachable. Fixed in `feeb029` with a plain-letter key (`app/components/designer/shortcuts-dialog.tsx`, `use-view-prefs.ts`). The Polish layout is this brand's own.
Proposed change, new line in `CODING_STANDARDS.md` near the touch-target rule: "A keyboard shortcut is a plain letter, unless it has a test on a layout where the key needs AltGr or Shift. A handler that returns on `altKey` blocks AltGr, so a symbol key bound behind it is unreachable for Polish users."

### 3. Standards that exist were not applied at build time: touch-target hit area, perf-probe
Category: coding standards / automated checks.
Evidence: `CODING_STANDARDS.md` line 42 already says touch targets are measured at the hit area; the review found the new toggles lacked it (as relayed). The perf-probe ran only in the fix pass, not in the build. I did not confirm whether the probe is wired into a script or CI (the grep was refused).
Proposed change: in the builder's brief template for UI changes, add "measure new controls at the hit area (standards line 42) and run the perf-probe before hand-off". If the probe is not a `package.json` script or CI step, offer to wire it so it is a deterministic check; otherwise keep it as a builder step.

### 4. A rule enforced only at the first event: "paint ignored under the Ruler" applied at stroke start only
Category: coding standards (judgement call).
Evidence: `9856558` hid the rule at stroke start; the fix in `feeb029` (`app/components/designer/grid-canvas.tsx`, `app/lib/designer/canvas-guides.ts`) enforces it for every cell of a drag, with e2e coverage in `e2e/tests/editor-ruler-grid.spec.ts`.
Proposed change, new line in `CODING_STANDARDS.md`: "A rule about where input is ignored is enforced on every event of a gesture (down, move, up), not only the first, and a test drags across the excluded area."

### 5. New UI skipped the stylist, so the centre colour and ruler opacity were never seen in a browser
Category: navigation / brief gap.
Evidence: issue 151 is new UI (colours in `app/app.css`, `app/lib/designer/canvas-colors.ts`); the brief let the builder write strings and colours and ran no stylist.
Proposed change, one line in the route 6 (small clear change) text of `.claude/agents/matt.md`: "A change that adds a colour, an opacity or a new control also runs `stylist` before review." Offer for the user.

### 6. Strings written by the builder were corrected by the translator after the fact
Category: navigation (cheap, already working).
Evidence: the translator changed "Miarka" to "Linijka" in `app/locales/pl/translation.ts` (`feeb029` touches it). The colourways retro (2026-12-08) saw strings skip the translator; here the translator ran, which worked, so no rule change. The glossary term Ruler is in `GLOSSARY.md` (added in `9856558`); a Polish term there would have prevented the swap.
Proposed change: when a ticket adds a glossary term, add its Polish word to `GLOSSARY.md` in the same commit, so the builder uses it first.

### 7. Acceptance boxes left unticked
Category: navigation (process).
Evidence: Matt commented and closed the issue. The user's standing preference (wiki `user-preferences.md`) is to tick spec checkboxes as work finishes.
Proposed change: in `.claude/agents/matt.md` close step: "Tick each acceptance box the diff and checks cover, then comment the deviations, then close." Offer for the user.

### 8. Spec text drifted from the build for peyote and brick centre lines
Category: none (accepted).
Evidence: the centre lines for peyote and brick differ from the issue text; accepted and noted on issue 151. No change.
