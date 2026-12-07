# Phase 3b: browser runtime claims (photo → pattern)

Date: 2026-12-07. Scope: `docs/plans/beadbrush-parity.md` §3b, browser runtime only.

Repo versions: Vite 8.4.0, React Router 8.5.3, `@cloudflare/vite-plugin` 1.70.2, Playwright 1.65.2.

**Local probe (LP)**: Playwright on macOS 27.3 with headless Chromium 159.0.8154.6, Firefox 159.0 and WebKit 27.2. Test images were generated with `sips`: a 400 × 200 JPEG with EXIF orientation 6, two HEIC files, a Display P3 tagged PNG and JPEG, and an 8064 × 6048 JPEG. Playwright WebKit on macOS is **not** iOS Safari.

**Build probe (BP)**: `react-router build` of a throwaway copy of the tracked tree, with one `new URL` worker and one `?worker` worker used from `app/root.tsx`.

Status words: **confirmed**, **refuted**, **unverified**.

## 1. HEIC / HEIF

| # | Claim | Status and source |
|---|---|---|
| P10 | Safari 17+ (macOS, iOS) decodes HEIC | **Confirmed** by [WebKit, Safari 17.0 features](https://webkit.org/blog/14445/webkit-features-in-safari-17-0/) (2023-09) and [caniuse `heif`](https://raw.githubusercontent.com/Fyrd/caniuse/main/features-json/heif.json) (read 2026-12-07: not in Safari ≤ 16.6) |
| P11 | WebKit decodes HEIC through both `createImageBitmap` (page and worker) and `<img>.decode()`, and applies its rotation | **Confirmed** in LP (WebKit 27.2). iOS device: **unverified** (probe A) |
| P12 | Chrome and Firefox do not decode HEIC | **Confirmed**: LP (`createImageBitmap` rejects `InvalidStateError`, `img.decode()` rejects `EncodingError`, also in a worker); caniuse marks Chrome 161, Edge 158, Firefox 164 as no |
| P13 | With `accept="image/jpeg,image/png,image/webp"` the iOS photo library picker asks for the "compatible" representation (JPEG for a HEIC photo) | Request mode **confirmed** in [`WKFileUploadPanel.mm`](https://github.com/WebKit/WebKit/blob/main/Source/WebKit/UIProcess/ios/forms/WKFileUploadPanel.mm) (`main`, read 2026-12-07), method `_preferredAssetRepresentationMode`: it returns `Compatible` unless the host app opts into original formats **and** `accept` is empty or contains `image/*`. That the result is a JPEG file: **unverified** (probe B) |
| P14 | `accept="image/*"` or no `accept` can hand the page the original HEIC on iOS | **Unverified**. The source above allows it when the host app opts in; whether Safari opts in is not in the open source. Probe B |
| P15 | HEIC can still arrive despite `accept` (Files app, picker option "Current", drag and drop, other browsers' desktop pickers) | **Unverified** (third-party reports). Design for it anyway: `accept` is a hint, not a check |
| P16 | A transcoded or camera JPEG keeps EXIF orientation and the P3 profile | **Unverified** (probe B reports both effects) |

## 2. EXIF orientation and `createImageBitmap` options

| # | Claim | Status and source |
|---|---|---|
| P17 | Spec default is `imageOrientation: "from-image"`; the enum is `"from-image" \| "flipY"`; defaults `colorSpaceConversion: "default"`, `resizeQuality: "low"` | **Confirmed**, [HTML, ImageBitmap](https://html.spec.whatwg.org/multipage/imagebitmap-and-animations.html) (living standard, read 2026-12-07) |
| P18 | All three engines apply EXIF orientation with no options, and `<img>` + `drawImage` does too | **Confirmed**, LP: the stored 400 × 200 comes out 200 × 400 with the correct side on top |
| P19 | `"none"` turns orientation off | **Refuted**, LP: `"none"` gave the same oriented result in all three |
| P20 | `resizeWidth` / `resizeHeight` apply to the **oriented** image, and one of them alone keeps the aspect ratio | **Confirmed**, LP: `resizeWidth:100` → 100 × 200, `resizeHeight:100` → 50 × 100 |
| P21 | The computed other side is exact | **Refuted**, LP: 8064 × 6048 with `resizeWidth:1024` gave 1024 × **769** in Chromium, 768 in Firefox and WebKit. Always read `bitmap.width/height` |
| P22 | Safari has `imageOrientation`, `resizeWidth`, `resizeHeight`, `resizeQuality` since 15; value `"from-image"` since 16 | **Confirmed** as documented in [MDN BCD](https://github.com/mdn/browser-compat-data/blob/main/api/_globals/createImageBitmap.json) (read 2026-12-07); Firefox `resizeQuality` only from 149. Third-party reports say Safari < 17.2 rejects `"from-image"`: **unverified**. Not passing the option avoids the question |

## 3. iOS limits and downscaling

| # | Claim | Status and source |
|---|---|---|
| P23 | Maximum canvas area on iOS is 8192 × 8192 on current WebKit, 4096 × 4096 before | **Confirmed**: [`CanvasBase.cpp` `maxCanvasArea()`](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/html/CanvasBase.cpp); raised by [WebKit bug 271002](https://www.mail-archive.com/webkit-changes@lists.webkit.org/msg211769.html) (2024-03-15). That it shipped in iOS 18.0 is a blog report: **unverified**. A 1024 px canvas is under both |
| P24 | `createImageBitmap(blob, {resize…})` avoids a full-size decode | **Unverified**; assume it does not. [`ImageBitmap.cpp` `createFromBuffer`](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/html/ImageBitmap.cpp) decodes a `BitmapImage` and draws it into the output buffer, so a 48 MP photo may need about 190 MB (8064 × 6048 × 4 bytes) for a moment |
| P25 | A 48 MP photo decodes and downscales on an iPhone without a reload or error | **Unverified** (probe C). LP on desktop only: 48 MP JPEG to 1024 px took 77 to 213 ms |
| P26 | iOS Safari has a total canvas memory budget | **Unverified** for current iOS. Not found in `CanvasBase.cpp`. Release what is used (`bitmap.close()`, set canvas size to 0) |

**Safe downscale (recommended)**, one decode, no full-size canvas:

1. Main thread: load the file into an `Image` through an object URL, wait for `load`, read `naturalWidth` / `naturalHeight` (oriented, P18), revoke the URL.
2. `createImageBitmap(file, { resizeWidth })` or `{ resizeHeight }`, whichever is the long side, set to `min(1024, long side)`, plus `resizeQuality: "high"` (ignored by older engines). No `imageOrientation`.
3. Use `bitmap.width / height` as the truth (P21), draw to a canvas of that size, `getImageData`, then `bitmap.close()`.
4. A rejection in step 1 or 2 shows one "this format cannot be opened, use JPEG or PNG" message. A damaged file and an unsupported one look the same.

Rotate, flip and crop then work on the ≤ 1024 px copy. Note for the reference image: `app/server/images.ts` accepts PNG, JPEG, GIF, WebP, AVIF by magic bytes, so HEIC is refused; upload the re-encoded downscaled JPEG (which also drops EXIF).

## 4. Web Worker with Vite 8, React Router, Cloudflare plugin

| # | Claim | Status and source |
|---|---|---|
| P27 | `new Worker(new URL("./x.worker.ts", import.meta.url), { type: "module" })` builds | **Confirmed**, BP: the client gets `assets/x.worker-<hash>.js` with its imports inlined, constructor keeps `type: "module"`. [Vite docs](https://vite.dev/guide/features.html#web-workers) recommend this form; the `new URL` must be inside `new Worker(...)` and options must be literals |
| P28 | `?worker` also builds | **Confirmed**, BP: emits a classic `new Worker("/assets/…", {name})`. It is a Vite-only import form |
| P29 | The SSR bundle is safe | **Confirmed with a catch**, BP: the build passes, but the server bundle keeps `new URL("./x.worker.ts", import.meta.url)` untransformed and gets a stray worker asset. Never construct a worker at module top level or during render; put it in a `*.client.ts` module and call it from an effect or event handler (repo pattern: `app/lib/beading/sample-image.client.ts`) |
| P30 | Dev server (`pnpm dev`) serves the worker without a re-optimise reload, and the built worker runs under `pnpm preview` | **Confirmed** (probe D, 2026-12-07, headless Playwright Chromium, WebKit and Firefox on macOS): the editor wizard made and accepted a pattern in the real worker with no console error and no page reload, on a cold dev server and on `vite preview` of a build. Both used `e2e/vite.config.ts` (the root config needs secrets); `pnpm build` with the root config passes and emits `photo-pattern.worker-<hash>.js`. Not checked: `pnpm dev` / `pnpm preview` with the root config, and a deployed Worker |
| P31 | The app sets a CSP that would block the worker | **Refuted** for this repo: the only CSP is `default-src 'none'; sandbox` on stored image responses (`app/server/images.ts:138`). If a page CSP is added later, `worker-src 'self'` covers both forms; avoid `?worker&inline`, which needs `blob:` or `data:` |
| P32 | `OffscreenCanvas` 2D and `createImageBitmap(blob)` work inside a module worker | **Confirmed** in LP (all three, workers made from a blob URL). Safari / iOS 16.4+ per [MDN BCD `OffscreenCanvas`](https://github.com/mdn/browser-compat-data/blob/main/api/OffscreenCanvas.json) |

## 5. Colour space of `getImageData`

| # | Claim | Status and source |
|---|---|---|
| P33 | A 2D context is `srgb` unless asked otherwise | **Confirmed**, [HTML canvas](https://html.spec.whatwg.org/multipage/canvas.html): `colorSpace = "srgb"` |
| P34 | Chromium and WebKit convert a P3-tagged image to sRGB on the way in | **Confirmed**, LP: P3 (230,40,40) reads as sRGB (251,0,18), PNG and JPEG, also after resize. Out-of-gamut colours are clipped |
| P35 | Firefox does the same | **Refuted in headless Firefox 159** (LP): it returned the raw (230,40,40), which makes P3 photos look duller. Desktop Firefox with a real profile: **unverified** (probe E) |
| P36 | `colorSpaceConversion: "none"` is portable | **Refuted**, LP: Chromium skips conversion, WebKit still converts. Leave the default |

Recommendation: keep the default sRGB context and default conversion, so pixels match the sRGB hex values of the catalog. Do not ask for `display-p3`.

## Device and browser probes still needed

Serve one static page (not committed) over the LAN; none of these APIs needs HTTPS.

- **A (iPhone Safari)**: in the Files app pick a `.heic`; log `file.type`, `file.name`; run `createImageBitmap(file, {resizeWidth:1024})` in the page and in a module worker; log size or `error.name`.
- **B (iPhone Safari)**: three inputs, `accept` = none, `image/*`, `image/jpeg,image/png,image/webp`. In each pick the same portrait HEIC photo from the photo library. Log `file.type`, `file.name`, `file.size`, the first 12 bytes in hex, and the decoded size (portrait expected).
- **C (oldest iPhone to support, plus a 48 MP one)**: pick a 48 MP photo (HEIF Max and JPEG), run the recipe in §3 ten times in a row; pass = ten 1024 px results, no error, no tab reload, result not blank (read the centre pixel).
- **D (desktop)**, done 2026-12-07 (see P30): add the real worker, run `pnpm dev` cold and `pnpm build && pnpm preview`, convert one photo in Chromium, WebKit, Firefox; no console error, no page reload.
- **E (desktop Firefox, normal profile)**: open a Display P3 JPEG of a flat (230,40,40) patch, `drawImage`, read the pixel: (251,0,18) means converted.

## Speed

Measured 2026-12-07 on an Apple M4 Max with Node 26.13.0 and headless Playwright WebKit 27.2, main thread, using `rgbToLab` and `nearestColor` from `app/lib/beading/color.ts`. Throwaway code: synthetic 768 × 1024 photo (gradients, discs, noise), 150 × 200 = 30,000 cells, seeded farthest-point k-means (20-round cap), random bead colours. Median of 7 warm runs, in ms.

| Colours / beads | Cell average | k-means | Match + merge | Dithering | Total, no dither | Total, dither |
|---|---|---|---|---|---|---|
| 24 / 200, WebKit | 40 | 22 | 1 | 77 | 63 | 140 |
| 24 / 1000, WebKit | 40 | 22 | 2 | 76 | 64 | 140 |
| 62 / 1000, WebKit | 42 | 43 | 7 | 187 | 92 | 279 |
| 24 / 1000, Node | 65 | 22 | 6 | 97 | 93 | 190 |
| 62 / 1000, Node | 67 | 41 | 12 | 242 | 120 | 362 |

Decode and resize of a 12 MP JPEG to 1024 px (with `getImageData`) added 83 ms in WebKit. A first run on a fresh page (24 / 1000) was 177 ms without dithering and 255 ms with it, decode included.

**Assumption, not measured:** a mid-range iPhone is 3 to 4 times slower. That puts the worst case (62 / 1000, dithering, decode) at about 1.1 to 1.5 s.

**Recommended acceptance criterion:** for 30,000 cells, 62 colours, 1000 candidate beads and dithering, photo chosen to preview data ready takes at most 500 ms on an Apple silicon Mac and at most 2 s on the test iPhone, and the page stays responsive meanwhile.

**Web Worker: yes.** The work is far above the 50 ms long-task threshold even on the Mac. Not measured: iPhone, worker messaging, drawing the preview, 48 MP decode (see P25).
