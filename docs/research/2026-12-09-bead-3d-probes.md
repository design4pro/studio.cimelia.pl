# Bead 3D view: WebGL2 in headless Chromium, and chunk discovery in the build output

Date: 2026-12-09. Ticket #173 of spec #170. Repo versions: Playwright 1.65.2 (Chromium 159.0.8154.6), React Router 8.5.3, Vite 8.4.0 (Rolldown). Machine: macOS 27.3, Apple M4 Max.

Status words: **confirmed** (seen in a run, here), **unverified** (needs the CI run, or the code that does not exist yet).

## 1. WebGL2 in Playwright's headless Chromium

**Result: no launch flag is needed. Local: confirmed. CI: unverified until Matt's throwaway-branch run (section 3).**

Probe: `e2e/tests/webgl2-probe.spec.ts` (deleted again; it is in commit `ec6c4d0` on branch `ticket/173-probe`). It launches headless Chromium with each variant below, makes a `webgl2` and a `webgl` context on a canvas and reads the unmasked renderer. A second test checks the e2e project's own `page` (the `Desktop Chrome` device) the same way. Local run: `E2E_PORT=5181 pnpm exec playwright test e2e/tests/webgl2-probe.spec.ts --project=chromium`.

| Launch | WebGL2 | Renderer |
|---|---|---|
| default (headless shell, what `playwright.config.ts` uses) | **yes** | SwiftShader (Vulkan, software) |
| default minus Playwright's own `--enable-unsafe-swiftshader` | **no** (webgl1 no either) | none |
| the same plus `--disable-gpu` | no | none |
| `--use-angle=swiftshader` | yes | SwiftShader |
| `--use-angle=swiftshader --enable-unsafe-swiftshader` | yes | SwiftShader |
| `--enable-unsafe-swiftshader` | yes | SwiftShader |
| `--ignore-gpu-blocklist` | yes | SwiftShader |
| `--use-gl=angle --use-angle=swiftshader-webgl` | yes | SwiftShader |
| new headless (`channel: "chromium"`), default | yes | Apple GPU through ANGLE Metal |
| the e2e project's own `page` | yes | (same as default) |

Why: Chrome removed the automatic SwiftShader fallback, and Playwright 1.65.2 puts `--enable-unsafe-swiftshader` in its default Chromium args (`playwright-core/lib/coreBundle.js`, comment "See https://issues.chromium.org/issues/40277080"). Dropping that one arg with `ignoreDefaultArgs` is what turns WebGL off, so the default launch works only because Playwright passes it. Consequences for the e2e design:

- The existing `chromium` project needs no change; the 3D e2e cases run on the software renderer. Slow frames are possible, so tests wait for the canvas and the `role="img"` label, never for a frame count.
- Never put `ignoreDefaultArgs` on `--enable-unsafe-swiftshader` in the config; a test that needs "no WebGL" does it in the page, as spec #170 says (an init script that makes `getContext("webgl2")` return null).
- The "forced context loss" case uses `WEBGL_lose_context`; whether SwiftShader exposes it was not probed (**unverified**, the first thing the e2e builder checks).

## 2. Finding the editor's static chunks and the lazy chunk in `build/`

Build output today: `build/client/assets/*.js` (hashed, `<name>-<hash>.js`), `build/server/index.js` and `build/server/assets/*.js` (the Worker, with `server-build-<hash>.js` holding every route). **No Vite manifest is written**: React Router reads `build/client/.vite/manifest.json` and deletes it unless `build.manifest === true` (`@react-router/dev/dist/vite.js`, the `rm` of the manifest path when `!ctx.viteManifestEnabled`).

Options, compared on the built tree (`pnpm build`, editor route `routes/design`, lazy chunk `share-image.client`, the existing dynamic import):

| Option | How | Verdict |
|---|---|---|
| **A. React Router's browser manifest** | `build/client/assets/manifest-<hash>.js` is written on every build: `window.__reactRouterManifest={entry:{module,imports,css},routes:{<id>:{id,parentId,module,imports,css,...}}}`. Strip the prefix, `JSON.parse`. `imports` is the **transitive static closure** of that route module (RR walks Vite's `imports`, never `dynamicImports`). The editor's static set is `entry` + the chain `root` → `app-layout` → `design`, each as `module` plus `imports`. | **Recommended** for the static set. No config change. It is the same data the browser is sent, so it is what loads. 83 chunks for the editor today. |
| B. Vite manifest | `build: { manifest: true }` in `vite.config.ts` gives `build/client/.vite/manifest.json` with per-chunk `imports`, `dynamicImports`, `isDynamicEntry` and `src` (`app/lib/beading/share-image.client.ts`), so the lazy chunk is found by source path. Also turns on `build/server/.vite`. | Exact, and the best way to find the lazy chunk, but `vite.config.ts` is on List L, so it makes the PR a user-merge one. Measured: it gives the same 83-chunk static set as A. Keep as the fallback if A's file shape changes. |
| C. Chunk naming | Rolldown names a dynamic entry `<module basename>-<hash>.js`: `share-image.client-jzoRpStw.js`. Match `^bead-3d\.client-[\w-]+\.js$` in `build/client/assets`. | Fine for locating the lazy chunk (no config change), if the check demands exactly one match and fails when none or two match. A chunk merged into a shared one would vanish from the name: the check must then fail, not pass. |
| D. Route module graph by parsing the files | Read `import{..}from"./x.js"`, the bare `import"./x.js"` and `import("./x.js")` in each chunk. | Needed anyway for the **lazy chunk's own closure** (what to weigh). Measured on `share-image.client`: 34 chunks, identical to B's `imports` walk. |

**Recommendation: A for the editor's static set, C to name the lazy chunk (exactly one match), D to walk the lazy chunk's static imports and weigh it.** All three need no config change, so the budget check (#180) and its CI step (#181) stay out of `vite.config.ts`. Findings the check must respect:

1. **Side-effect imports.** Rolldown writes `import"./x.js"` with no `from`. A regex that only reads `from"./x.js"` misses 2 of 34 chunks (found: `separator-*`, `textarea-*`). Use `(?:\bfrom|\bimport)\s*"\.\/([^"]+\.js)"` for static edges and `import\(\s*["'`]\.\/([^"'`]+\.js)["'`]\s*\)` for dynamic ones. Near misses for its unit test: `import("./x.js")` is not a static edge; `from"../x.js"` and `from"./x.css"` are not chunk edges; a string `"from \"./x.js\""` inside app text is the only false-positive risk, accept it.
2. **The lazy chunk imports shared chunks.** `share-image.client` imports `radio-group-*` and `color-*`, which the editor loads statically. So the 30 kB budget is for the lazy chunk plus the chunks in its closure that are **not** in the editor's static set (today: only itself, 766 bytes gzip). An OGL vendor chunk would show up there.
3. **The lazy chunk is imported dynamically from a static chunk** (`radio-group-*` holds the `import("./share-image.client-*.js")`, through Vite's `preload-helper`). That edge is allowed; the check must only read static edges for "is it loaded up front".
4. **Name-based "no 3D in the static set" is not enough.** If 3D code were imported statically it would be merged into a shared chunk with an unrelated name. Check content too: pick a string literal that survives minification and sits only in the lazy module (a GLSL `#version 300 es` line, or a marker such as `Bead 3D view`), and assert it is in the lazy chunk, and in none of the 83 static chunks, `build/server/index.js` or `build/server/assets/*.js`. Measured with the same idea on today's tree: `Canvas 2D is not available` (a literal in `share-image.client`) is in that one client chunk and nowhere in `build/server`.
5. The server build embeds the same manifest as a JS object literal (`server-build-<hash>.js`); do not parse that one, read the client file.

Prototype used for the numbers above: a 60-line Node script (read `manifest-*.js`, walk the editor's route chain, walk the lazy chunk's static imports, gzip with `node:zlib`, compare with B). Not committed; #180 writes the real one (outside `.github/`, e.g. `scripts/`), with its decision part pure and unit-tested from fixtures.

### Dev server (the e2e run)

`pnpm test:e2e` runs on the Vite dev server, not on `build/`. There the lazy chunk is requested by **source path**: `http://localhost:5181/app/lib/beading/share-image.client.ts` (confirmed: no request before the Share image dialog, one after Download). So the e2e "hovering loads no 3D chunk" case matches the request URL against `/bead-3d\.client/` (matches the dev source path and the built file name alike). OGL itself will come from Vite's dep optimiser (`/node_modules/.vite/deps/ogl.js?v=...`, unverified, #175/#176): add `/\/ogl[.\/-]/` to the same filter once it exists.

## 3. CI step for Matt (throwaway branch, no workflow edit)

The existing `e2e` job runs `pnpm exec playwright install --with-deps chromium` then `pnpm test:e2e --shard=N/4`; with `CI` set, Playwright's `github` reporter prints test stdout into the job log (confirmed locally with `CI=1`), so the probe's `console.log` lines are readable there.

1. `git checkout -b probe/173-webgl2 spec-170-bead-3d` (or `develop`), `git cherry-pick ec6c4d0` (adds only `e2e/tests/webgl2-probe.spec.ts`), push, open a draft PR or let `pull_request` CI run.
2. When the run ends: `gh run view <run-id> --log | grep WEBGL2-PROBE` (the lines sit in whichever shard got the spec). Record the table on #170.
3. Read it as: the row `default (headless shell)` must say `webgl2=true`. Then no flag and no workflow change is needed. Delete the throwaway branch.
4. If it says `false` in CI: the table shows which variant works. The fix goes in `playwright.config.ts` (not List L), `use: { launchOptions: { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] } }`, for the `chromium` project only. A workflow-level change (extra system libraries) would be List L and belongs to #181; none is expected, since `--with-deps` installs what the headless shell needs.
5. For #181 (the budget step), WebGL plays no part: the step is `pnpm build` then the budget script, and it needs no browser.

## 4. Open after this note

- CI result of section 1 (Matt's run).
- Whether OGL's chunk lands inside the lazy chunk or as its own vendor chunk (decided by Rolldown once #175/#176 exist); the check in section 2 handles both.
