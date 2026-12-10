# Decision: tablet sidebar state, default and touch rail (2026-12-10)

On 2026-12-10 [PR #215](https://github.com/design4pro/studio.cimelia.pl/pull/215) fixed three sidebar bugs on tablet and was merged into `develop` as `design4pro/studio.cimelia.pl@c3eca95`. On 2026-12-10 it had not been released to production. There was no GitHub issue.

## Decisions accepted automatically (2026-12-10, `c3eca95`)

- The sidebar choice was kept in a session cookie, `sidebar_open`. The new name made the old 7-day `sidebar_state` cookies ignored.
- With no stored choice, the sidebar started collapsed only on a touch screen held portrait, 768-1199 px wide.
- On touch, the collapsed rail was 3.75rem wide with 44 px buttons.

## Not verified on 2026-12-10

- Real iPad Safari.

See the [retro](../retro/2026-12-10-tablet-sidebar.md) and the [auto-merge preference](2026-12-10-auto-merge-preference.md), which the user repeated during this work.
