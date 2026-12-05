# Bead designer: research reference

Phase 0 results for the Cimelia Studio bead designer. Later phases cite this file by section number (for example "research §3.2"). All numbers are approximate. They vary by colour, finish and production batch, so every bead value in the app is a default the user can override, and grams are always shown with "≈".

Symbols used below:
- **D** = outer diameter of the bead (mm)
- **H** = length of the bead along the hole (mm). Some sources call this "height" or "width".
- **hole** = hole diameter (mm)
- **bpg** = beads per gram

## 1. Bead geometry defaults

### 1.1 Values by brand, line and size

| Brand | Line | Size | D | H | hole | bpg | Notes |
|---|---|---|---|---|---|---|---|
| Miyuki | Round | 15/0 | 1.5 | 1.0 | 0.7 | 250 | |
| Miyuki | Round | 11/0 | 2.0 | 1.36 | 0.7 | 109 | |
| Miyuki | Round | 8/0 | 3.0 | 2.2–2.7 | 1.1 | 38 | |
| Miyuki | Round | 6/0 | 3.8–4.0 | ~3.0 | 1.2–1.5 | 10–13 | bpg uncertain |
| Toho | Round | 15/0 | 1.5 | ~1.0 | 0.4 | 269–287 | |
| Toho | Round | 11/0 | 2.2 | 1.5 | 0.7–0.8 | 106 | |
| Toho | Round | 8/0 | 3.0 | ~2.5 | 0.9–1.0 | 42 | |
| Toho | Round | 6/0 | 4.0 | ~3.0 | 1.1–1.2 | 17 | |
| Miyuki | Delica DB | 11/0 | 1.6 | 1.3 | 0.8 | 193 | cylinder |
| Miyuki | Delica DBM | 10/0 | 2.15 | 1.7 | 1.0 | ~100 | cylinder |
| Miyuki | Delica DBL | 8/0 | 3.0 | 2.7 | 1.45 | 30 | cylinder |
| Toho | Aiko | 11/0 | 1.6 | 1.3 | ~0.8 | 155–199 | cylinder, bpg range is wide |
| Toho | Treasure | 11/0 | 1.7 | 1.3 | 0.7 | 200 | cylinder |

Finish effect: metallic, galvanized and lined finishes (silver-lined, gold-lined, colour-lined) are heavier, so there are fewer beads per gram. No source gave a reliable factor, so the app does not adjust bpg by finish. It shows a hint instead.

### 1.2 How the app uses these numbers
- Where a source gives a range, the app stores the middle of the range for calculations and keeps the range for display (for example "≈ 2.2–2.7 mm").
- Lookup order: exact brand + line + size, then a generic value by shape + size, then nothing (the user must enter values).
- Generic fallback by size (round): the average of the Miyuki and Toho rows. Generic fallback for cylinders: the Delica rows.

## 2. Finished size of a piece

| Stitch | Width | Length | Offset |
|---|---|---|---|
| Loom | cols × H | rows × D | none |
| Peyote | cols × H | (rows + 1) / 2 × D | alternate columns shift by D/2 |
| Brick | n × D | rows × H | alternate rows shift by D/2 |
| Stringing | – | ΣH of all beads + clasp + crimps | – |

Thread tension adds about 2–5% to the length.

## 3. Thread

### 3.1 Length formulas
- **Loom:** warps = cols + 1. Each warp is L + 2 × tail (default tail 25 cm). Weft ≈ rows × 2W, plus 10–15%.
- **Peyote and brick:** ≈ rows × W × 1.2, plus 2 × 15 cm for each new thread. Working length 1.5 m. Thread joins = ceil(total / working length).
- **Stringing:** beading wire L + 15–20 cm; stretch cord L + 15 cm; knotting 3–4 × L (not confirmed by a second source).

### 3.2 Thread suggestions by bead size

| Beads | Thread |
|---|---|
| 15/0 | Nymo OO or O; FireLine 4 lb |
| 11/0 and Delica | Nymo B or D; FireLine 4–6 lb; KO or One-G |
| 8/0 | Nymo D or F; FireLine 6–8 lb |
| Stringing | elastic 0.5–0.8 mm; wire 0.38–0.46 mm |

## 4. Sizing a bracelet
- finished length = wrist + ease. Default ease 1.5 cm; for stretch bracelets 0.5 cm.
- beadwork length = finished length − clasp. Default clasp 10 mm; for stretch bracelets 0.

## 5. Stitch reading rules
- **Peyote, even count:** rows 1 and 2 are picked up together. For each short end there is exactly one valid starting corner. This needs tests on a 6 × 4 and a 7 × 4 sample before the tracker relies on it.
- **Peyote, odd count:** needs a turn at the end of every other row.
- **Brick:** starts with a ladder. A decrease starts on the second thread bridge. An increase puts 2 beads on the first bridge.

## 6. Colour

### 6.1 Sampling a bead colour from a product photo
1. Downsample the image to about 200 px on the long side.
2. Take the centre box covering 40% of the width and height.
3. Find the background: the median colour of the border pixels. Drop every pixel within ΔE < 10 of it.
4. Drop highlights (L* > 92) and deep shadows (L* < 8).
5. The bead colour is the median of the remaining pixels in Lab.
6. For metallic and AB finishes, also run k-means with k = 3 and offer the 3 dominant colours.

The image must come from the app's own R2 storage (same origin). A hotlinked shop image taints the canvas and the pixels cannot be read.

### 6.2 Matching colours
Use CIEDE2000 (ΔE00) in CIELAB with the D65 white point. Two ways to get it:
- the `culori/fn` package (`rgb`, `lab65`, `differenceCiede2000`, `nearest`), or
- a hand-written CIEDE2000 of about 80 lines, checked against the 34 test pairs in Sharma, Wu and Dalal (2005), "The CIEDE2000 colour-difference formula: implementation notes, supplementary test data, and mathematical observations", *Color Research & Application* 30(1).

The Phase 1 plan picks the hand-written version (see `bead-designer-phase-1-catalog.md` §3.4).

## 7. Sources
- artbeads.com: seed bead size reference and beads-per-gram chart
- perlesandco.co.uk: Miyuki shapes and sizes; Miyuki vs Toho comparison
- firemountaingems.com: seed bead size chart and beading thread chart
- culorijs.org: culori API documentation (colour spaces, ΔE functions)
- Sharma, Wu, Dalal (2005), cited in §6.2, for the CIEDE2000 test data

## 8. Known gaps
- Miyuki 6/0 beads per gram (10–13) is not confirmed.
- Toho Aiko beads per gram has a wide range (155–199).
- Knotting thread length (3–4 × L) comes from one source only.
- No numbers for how much heavier metallic and lined finishes are.
- No data yet for shapes other than round and cylinder (drops, bugles, magatama, cubes, two-hole beads).
