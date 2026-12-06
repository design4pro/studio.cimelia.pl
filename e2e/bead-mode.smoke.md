# Bead Mode smoke check (manual)

Spec: #26 (BeadBrush parity Phase 4). Ticket #32 added the view; this file lists what the automated e2e
(`e2e/tests/bead-mode.spec.ts`) cannot prove. Run it by hand on the devices below. Every row starts as
`unverified`; fill in the result and the date when it is run.

Bead Mode must work fully without both browser features. The e2e runs it with Wake Lock and Fullscreen removed
and checks there is no page error and no Full screen control; the rows here check what a real browser does.

## Setup

- A design with at least 30 beads, opened at `/designs/<id>/work` on the device (staging or local over HTTPS: Wake Lock
  needs a secure context).
- iPad Safari (the device the user beads with) and, for comparison, desktop Chrome.

## Wake Lock and Fullscreen

| # | Do | Expect | iPad Safari | Desktop Chrome |
|---|---|---|---|---|
| W1 | Open Bead Mode and leave the iPad alone, past its auto-lock time (Settings > Display & Brightness > Auto-Lock) | The screen stays on while the page is in front | `unverified` | `unverified` |
| W2 | Switch to another app or tab, come back after the auto-lock time | The lock is asked for again: the screen stays on | `unverified` | `unverified` |
| W3 | Open the View menu, switch Full screen on | The page fills the screen; the toggle shows as pressed | `unverified` | `unverified` |
| W4 | Leave full screen with the system gesture or Esc | The toggle shows as not pressed again, without a reload | `unverified` | `unverified` |
| W5 | Step with the buttons, the arrow keys (keyboard) and swipes in full screen | Each step works as outside full screen | `unverified` | `unverified` |
| W6 | Put the iPad in Low Power Mode and open Bead Mode | The page works; if the lock is refused there is no error shown | `unverified` | not applicable |
| W7 | On a browser with no Fullscreen API (older iPhone Safari): open the View menu | There is no Full screen item, and nothing else is missing | `unverified` | not applicable |

## Notes

- `keepAwake` (`app/lib/beading/wake-lock.ts`) swallows a refused request; `fullscreenSupport`
  (`app/lib/beading/fullscreen.ts`) answers to both the standard and the WebKit-prefixed names. Both are unit
  tested against fake browsers (`test/bead-mode-device.test.ts`); how Safari answers is the open question here.
- Recorded results: none yet.
