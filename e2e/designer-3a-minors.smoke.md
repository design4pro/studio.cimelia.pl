# Designer 3a minors: smoke run log

## Word chart dialog returns focus (2026-12-04, tester)

- Build: **dev**, own server `pnpm --dir studio dev --port 5281 --strictPort` (stopped after the run).
- Browser: Playwright MCP Chromium, own context labelled `tester-3a-focus` (closed after the run).
- Login + seed: `e2e/designer-login.js` (LABEL `tester-3a-focus`, MODES `['peyote6x4']`), throwaway user, design
  "E2E peyote 6x4" (6 × 4 peyote). Probe: `e2e/designer-probes/f-wordchart-focus.js` (SET ME block; filled copy
  run from `e2e/evidence/`). `test/e2e-probe-guards.test.ts`: 98 passed before the probe was saved; after the LOCAL guard fix, 100 passed (2026-12-04).
- Measured: `document.activeElement` after the dialog is hidden + 250 ms, recorded by its accessible name
  (`aria-label`, else text). Locale en.
- Evidence (`e2e/evidence/`, git-ignored): `3a-minors-f1-open-1280.png`, `3a-minors-f4-closed-1280.png`,
  `3a-minors-f5-open-768.png`, `3a-minors-f5-open-375.png`, `3a-minors-f8-copied-1280.png`. None viewed.

| Row | Viewport | Steps | Result | Focus after close / numbers |
|---|---|---|---|---|
| F1 | 1280 | top-bar "Word chart" button, Esc | **pass** | BUTTON "Word chart". Tooltip "Word chart" shows (focus-triggered, expected) |
| F2 | 1280 | same, footer "Close" button | **pass** | BUTTON "Word chart". Tooltip "Word chart" shows |
| F3 | 1280 | same, the X (`dialog-close`, accessible name "Close") | **pass** | BUTTON "Word chart". Tooltip "Word chart" shows |
| F4 | 1280 | same, click outside at (5, 5) | **pass** | BUTTON "Word chart". No tooltip |
| F5 | 768 | "More actions" (⋮) → menu item "Word chart", Esc | **pass** | BUTTON "More actions", `aria-expanded="false"` (menu closed). No tooltip |
| F5 | 375 | same | **pass** | BUTTON "More actions", `aria-expanded="false"`. No tooltip |
| F6 | 768 | same, footer "Close" | **pass** | BUTTON "More actions", `aria-expanded="false"` |
| F6 | 375 | same, footer "Close" | **pass** | BUTTON "More actions", `aria-expanded="false"` |
| F7 | 1280 + 375 | fresh load; 4 open/close cycles at 1280 (Esc, Close, X, outside), Tab, mouse move; fresh load at 375, 3 cycles from More (Esc, Close, outside) | **pass** | Every cycle: focus on its opener ("Word chart" at 1280, "More actions" at 375). Tab from the restored focus → "Keyboard shortcuts" (next bar button: no loop back into the dialog). Open dialogs after the cycles: 0. Tooltip after Tab = "Keyboard shortcuts" (focus-triggered, follows focus; none stuck). Console errors: 0. Failed requests / HTTP ≥ 400: 0 |
| F8 | 1280 | open from the bar, Copy, `navigator.clipboard.readText()` (clipboard-read/write granted, P1) | **pass** | Toast "Word chart copied". Clipboard first line `E2E peyote 6x4` (= design name); clipboard text equals the `<pre>` text; 14 lines on split. Esc after Copy → focus BUTTON "Word chart" |

Console errors (whole run): none. Failed requests: none.
Remount check: F7 reloads the editor (navigate) at 1280 and 375 and the fix still holds.
Not covered: real touch tap on the More trigger (CDP touch), WebKit, the pl locale.
