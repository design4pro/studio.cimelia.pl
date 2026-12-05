# Deploy record: team into studio, release PR #11 (develop to main)

## After deploy: MV24

Criterion (`docs/plans/move-team-into-studio.md` MV24): the `deploy.yml` run on `main` for the merge of the release PR passes the staged gate, and `deploy-production` succeeds with step `deployed` `success`. Owner: deployer, read-only (`gh run list`, `gh run view`), no write, no page loaded.

Merge commit: `4a5f32745ad3f5b4c3bd5e1610a7cc5a8057f353` (PR #11, `develop` into `main`). Run: `47540109804`, workflow `deploy.yml`, event `push`, branch `main`, created 2026-12-05T16:07:04Z, completed 16:12:18Z.

| Read | Time (UTC) | Head SHA of the run | Run status / conclusion |
|---|---|---|---|
| 1 | 2026-12-05T16:28:15Z | `4a5f32745ad3f5b4c3bd5e1610a7cc5a8057f353` (matches) | completed / success |
| 2 | 2026-12-05T16:39:26Z (11 min later) | `4a5f32745ad3f5b4c3bd5e1610a7cc5a8057f353` (matches) | completed / success |

Jobs (read 1; read 2 identical):

| Job | Conclusion |
|---|---|
| `check / check` (step `Team checks`: success) | success |
| `build` (`build staging` and `upload build-staging` skipped, `build production`, `secrets-file check`, `upload build-production`: success) | success |
| `deploy-production` (step `deploy-target`: success, step `deployed`: success) | success |
| `deploy-staging` | skipped (expected on `main`) |
| `release-pr` | skipped (expected on `main`) |

Staged gate (inside `deploy-target`, from the run log): `gate facts: parents=82ccc2490c1e799e8a7b20378f4960f405cf94dc,469834ba35be66fe8413aef29cf2a22fcb0e561c onDevelop=true treeEqual=true stagingRun=47537623694`, then `staged gate ok: production deploys the tree staging deployed`. Also in the log: `identity ok: cimelia-inventory (production)`; `No migrations to apply!`; `migration guard ok: 0 pending`.

Not read: the Cloudflare deployment ids and the production smoke checks (no Cloudflare calls and no page loads, per the brief). Only the Actions API and the run log were used.

Result: **MV24 PASS**. Both reads are on the head SHA `4a5f327`, the staged gate passed, and `deploy-production` and its `deployed` step are `success`.
