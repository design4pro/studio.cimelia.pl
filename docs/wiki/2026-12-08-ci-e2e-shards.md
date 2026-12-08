# CI e2e shards

On 2026-12-08 the CI `e2e` job was split to make it fast. Source: [PR 121](https://github.com/design4pro/studio.cimelia.pl/pull/121) into `develop`, commits `7275363` and `5e4a461`. When this was written the PR was open, left for the user to merge (list L), and nothing was released. See also [its retro](../retro/2026-12-08-ci-e2e-shards.md).

## Decision

- As of `design4pro/studio.cimelia.pl@5e4a461`, `e2e` runs as 4 shards with `fail-fast: false` and a limit of 15 minutes per shard.
- Baseline: on 2026-12-08 the unsharded job took 16.9 to 20.3 minutes. The run IDs are in `.github/workflows/ci.yml` at `5e4a461`.
- Shard times had not been measured when this was recorded (2026-12-08). The 15-minute limit and its floor in `test/deploy-workflow.test.ts` were set without them (`5e4a461`).

## Open

- On 2026-12-08 no doc or run had confirmed that `needs.<matrix job>.result` is not `success` when one shard fails. The `check` job relies on it (`5e4a461`); `ci.yml` marks the claim `unverified`.

## Update, 2026-12-08: first sharded run

The facts about the run are as reported by the lead.

- Run 48149475508: the shards took 5.7, 6.9, 5.7 and 6.2 minutes, `test` 6.1, the whole run about 7.
- Shard 2 failed and `check` logged `test=success, e2e=failure`. This proves the claim under Open, so no throwaway PR is needed.
- The failure was a [test race](ci-and-test-failures.md) in `e2e/tests/design-export.spec.ts`, exposed by sharding and fixed in `design4pro/studio.cimelia.pl@abbf703`.
- As of `design4pro/studio.cimelia.pl@3de1b6a`, the limit per shard is 12 minutes, which replaces the 15 above.
- A green run after those two commits had not been seen when this was recorded.
