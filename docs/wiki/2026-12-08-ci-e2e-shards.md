# CI e2e shards

On 2026-12-08 the CI `e2e` job was split to make it fast. Source: [PR 121](https://github.com/design4pro/studio.cimelia.pl/pull/121) into `develop`, commits `7275363` and `5e4a461`. When this was written the PR was open, left for the user to merge (list L), and nothing was released. See also [its retro](../retro/2026-12-08-ci-e2e-shards.md).

## Decision

- As of `design4pro/studio.cimelia.pl@5e4a461`, `e2e` runs as 4 shards with `fail-fast: false` and a limit of 15 minutes per shard.
- Baseline: on 2026-12-08 the unsharded job took 16.9 to 20.3 minutes. The run IDs are in `.github/workflows/ci.yml` at `5e4a461`.
- Shard times had not been measured when this was recorded (2026-12-08). The 15-minute limit and its floor in `test/deploy-workflow.test.ts` were set without them (`5e4a461`).

## Open

- On 2026-12-08 no doc or run had confirmed that `needs.<matrix job>.result` is not `success` when one shard fails. The `check` job relies on it (`5e4a461`); `ci.yml` marks the claim `unverified`.
