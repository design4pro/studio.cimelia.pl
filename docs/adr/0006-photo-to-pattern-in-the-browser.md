# Photo to pattern runs in the browser, in a module Web Worker

**Photo to pattern** runs entirely in the browser: decode with `createImageBitmap` (resize at decode, no `imageOrientation` option, default sRGB), then average each cell's box from `stitchLayout` in Lab, reduce with a deterministic seeded k-means to the **Palette limit**, match each colour to the nearest **Bead** by CIEDE2000, merge colours that land on one **Bead**, and optionally apply Floyd-Steinberg dithering (off by default). Same photo and settings give the same result. The work runs in a module Web Worker, created with `new Worker(new URL(...), { type: "module" })` inside a function of a `*.client.ts` module, because the server bundle keeps that expression untransformed (research note `docs/research/2026-12-07-phase-3b-browser-runtime.md`, P29). The server receives only the finished grid and palette, validated like a design save, and never sees the photo for this purpose. Decided as decision 4 of `docs/plans/beadbrush-parity.md`; recorded here so nobody moves it to the Worker by habit.

## Considered Options

- Server-side processing on Workers: dropped. It needs a WASM image decoder, runs into Workers CPU limits, and uploads every photo, while the measured browser cost is small (about 64 to 92 ms for 30 000 cells on an Apple M4 Max without dithering, 140 to 279 ms with it).
- Main thread without a worker: dropped. Every measured run is above the 50 ms long-task threshold, so the page would stall on phones.
- `?worker` import: dropped. It is Vite-only and builds a classic worker.
- A HEIC decoder library: dropped. Safari 17+ decodes HEIC itself and the iOS picker asks for JPEG with `accept="image/jpeg,image/png,image/webp"`; elsewhere a decode failure shows "use JPEG or PNG".

## Consequences

Speed and memory depend on the user's device. The budget is at most 500 ms on an Apple silicon Mac and at most 2 s on an iPhone for 30 000 cells, 62 colours, 1 000 candidate **Beads** and dithering, with the page responsive. iPhone behaviour (picker output, HEIC, 48 MP memory, speed) is unverified until the user's real-device check before the production release. Colour fidelity depends on the catalog's hex values.
