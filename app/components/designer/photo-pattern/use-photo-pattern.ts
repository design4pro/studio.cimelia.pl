import { useEffect, useMemo, useRef, useState } from "react";
import type { PickerBead } from "~/components/designer/types";
import type { Pixels } from "~/lib/beading/color";
import { MAX_COLORS } from "~/lib/beading/grid";
import {
  fitPhoto,
  flipFraming,
  framePhoto,
  shapeCrop,
  turnFraming,
  type Crop,
  type CropShape,
  type Framing,
} from "~/lib/beading/photo-frame";
import type { PatternInput, PhotoPattern, PhotoStitch } from "~/lib/beading/photo-pattern";
import { designBeadGeometry } from "~/lib/beading/sizing";
import { stitchLayout } from "~/lib/beading/stitches";
import type { BeadShapeForDesign } from "~/lib/domain";

type GridSize = { cols: number; rows: number };

/** What the pattern is made for. */
export type PatternTarget<Size extends GridSize = GridSize> = {
  stitch: PhotoStitch;
  /** The Drop count of the Design (peyote and brick), 1 when absent. */
  drop?: number;
  /** The Design's Fringe length (brick), 0 when absent: the pattern is made for the drawing with its Fringe rows (ADR 0010). */
  fringeRows?: number;
  beadSize: string;
  beadShape: BeadShapeForDesign;
  /** The grid to make for a framed picture of this width / height. A Design keeps its own size and ignores it. */
  size: (aspect: number) => Size;
};

/** A catalog bead with a colour: a candidate of the Bead source. */
export type PhotoBead = PickerBead & { hex: string };

export type PhotoSettings = {
  inStockOnly: boolean;
  /** As typed in the Palette limit field. */
  paletteLimit: string;
  dithering: boolean;
};

/** Why there is no pattern to accept, or "ready". */
export type PhotoStatus = "beads-failed" | "no-beads" | "no-photo" | "bad-limit" | "working" | "failed" | "ready";

/** Why a picture did not open: it could not be fetched, or the browser cannot decode it. */
export type PhotoOpenError = "load" | "decode";

const WHOLE: Framing = { turns: 0, flipped: false, crop: { x: 0, y: 0, w: 1, h: 1 } };
const DEFAULT_SETTINGS: PhotoSettings = { inStockOnly: false, paletteLimit: "24", dithering: false };
/** The same seed every time: the same photo, framing and settings give the same pattern. */
const SEED = 1;
/** A held stepper or arrow key starts one run, not one per change. */
const RUN_DELAY_MS = 150;

/** What a count field takes: digits only, with or without spaces around them. */
export const isWholeNumber = (text: string) => /^\d+$/.test(text.trim());

export function parsePaletteLimit(text: string): number | null {
  const n = Number(text);
  return isWholeNumber(text) && n >= 1 && n <= MAX_COLORS ? n : null;
}

export type Request = Omit<PatternTarget, "size"> & {
  photo: Pixels;
  framing: Framing;
  cols: number;
  rows: number;
  candidates: PhotoBead[];
  paletteLimit: number;
  dithering: boolean;
};

/** The request for one pattern run: the target's stitch, Drop count and Fringe length travel with the photo, so the engine samples the drawing the Design has. */
export function patternRequest(
  target: Omit<PatternTarget, "size">,
  run: { photo: Pixels; framing: Framing; cols: number; rows: number; candidates: PhotoBead[]; paletteLimit: number; dithering: boolean },
): Request {
  const { stitch, drop, fringeRows, beadSize, beadShape } = target;
  return { ...run, stitch, drop, fringeRows, beadSize, beadShape };
}

/** What the engine is given for a request: the picture framed and fitted to the shape of the drawing (with its Fringe), the bead and the seed. */
export function engineInput({ photo, framing, ...rest }: Request): PatternInput<PhotoBead> {
  const { cols, rows, stitch, drop, fringeRows, beadSize, beadShape } = rest;
  const bead = { beadSize, beadShape };
  const { beadW, beadH } = designBeadGeometry(bead);
  const { width, height } = stitchLayout({ stitch, cols, rows, drop, fringeRows, beadW, beadH });
  // The engine stretches the picture over the grid's drawing, so it is fitted to the drawing's shape first.
  return { ...rest, bead, image: fitPhoto(framePhoto(photo, framing), width / height), seed: SEED };
}

async function makePattern(request: Request): Promise<PhotoPattern<PhotoBead>> {
  const { runPhotoToPattern } = await import("~/lib/beading/photo-pattern.client");
  return runPhotoToPattern(engineInput(request));
}

/**
 * The state of Photo to pattern (spec #60): the photo, its framing, the settings, the Bead source's candidates and the
 * pattern, which is made again after every change. Nothing is saved; the caller decides what Accept does.
 * `loadCandidates` must keep its identity while it answers for the same bead (`useCallback`).
 */
export function usePhotoPattern<Size extends GridSize>({
  target,
  loadCandidates,
}: {
  target: PatternTarget<Size>;
  loadCandidates: (inStockOnly: boolean) => Promise<PickerBead[]>;
}) {
  const [photo, setPhoto] = useState<Pixels | null>(null);
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState<PhotoOpenError | null>(null);
  const [framing, setFraming] = useState<Framing>(WHOLE);
  const [shape, setShape] = useState<CropShape>("free");
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const latestPick = useRef(0);

  /** Takes a picked file, or a function that fetches a picture. A later call wins over one still loading or decoding. */
  const openPhoto = async (source: Blob | (() => Promise<Blob>)) => {
    const pick = ++latestPick.current;
    setOpening(true);
    setOpenError(null);
    const file = typeof source === "function" ? await source().catch(() => null) : source;
    const decoded =
      file && (await import("~/lib/beading/photo-pattern.client").then(({ decodePhoto }) => decodePhoto(file)).catch(() => null));
    if (pick !== latestPick.current) return;
    setPhoto(decoded);
    setOpenError(decoded ? null : file ? "decode" : "load");
    setFraming(WHOLE);
    setShape("free");
    setOpening(false);
  };

  const { inStockOnly, dithering } = settings;
  const [loaded, setLoaded] = useState<{
    load: typeof loadCandidates;
    inStockOnly: boolean;
    candidates: PhotoBead[] | null;
  } | null>(null);
  useEffect(() => {
    let stale = false;
    const done = (candidates: PhotoBead[] | null) => {
      if (!stale) setLoaded({ load: loadCandidates, inStockOnly, candidates });
    };
    loadCandidates(inStockOnly).then(
      (beads) => done(beads.flatMap((bead) => (bead.colorHex ? [{ ...bead, hex: bead.colorHex }] : []))),
      () => done(null),
    );
    return () => {
      stale = true;
    };
  }, [loadCandidates, inStockOnly]);
  const current = loaded?.load === loadCandidates && loaded.inStockOnly === inStockOnly ? loaded : null;
  const candidates = current?.candidates;

  const paletteLimit = parsePaletteLimit(settings.paletteLimit);
  const sideways = framing.turns % 2 === 1;
  const shownWidth = photo ? (sideways ? photo.height : photo.width) : 1;
  const shownHeight = photo ? (sideways ? photo.width : photo.height) : 1;
  const size = target.size((shownWidth * framing.crop.w) / (shownHeight * framing.crop.h));
  const { cols, rows } = size;
  const { stitch, drop, fringeRows, beadSize, beadShape } = target;

  const request = useMemo<Request | null>(
    () =>
      photo && candidates?.length && paletteLimit
        ? patternRequest(
            { stitch, drop, fringeRows, beadSize, beadShape },
            { photo, framing, cols, rows, candidates, paletteLimit, dithering },
          )
        : null,
    [photo, framing, stitch, drop, fringeRows, beadSize, beadShape, cols, rows, candidates, paletteLimit, dithering],
  );

  const [made, setMade] = useState<{ request: Request; pattern: PhotoPattern<PhotoBead> | null } | null>(null);
  useEffect(() => {
    if (!request) return;
    let stale = false;
    const done = (pattern: PhotoPattern<PhotoBead> | null) => {
      if (!stale) setMade({ request, pattern });
    };
    const timer = setTimeout(() => makePattern(request).then(done, () => done(null)), RUN_DELAY_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [request]);

  const status: PhotoStatus =
    current && !current.candidates
      ? "beads-failed"
      : candidates?.length === 0
        ? "no-beads"
        : !photo
          ? "no-photo"
          : !paletteLimit
            ? "bad-limit"
            : !request || made?.request !== request
              ? "working"
              : made.pattern
                ? "ready"
                : "failed";

  return {
    photo,
    opening,
    openError,
    openPhoto,
    framing,
    shape,
    turn: () => photo && setFraming((f) => turnFraming(f, shape, photo.width, photo.height)),
    flip: () => setFraming(flipFraming),
    pickShape: (next: CropShape) => {
      setShape(next);
      setFraming((f) => ({ ...f, crop: shapeCrop(next, shownWidth, shownHeight) }));
    },
    setCrop: (crop: Crop) => setFraming((f) => ({ ...f, crop })),
    settings,
    changeSettings: (patch: Partial<PhotoSettings>) => setSettings((s) => ({ ...s, ...patch })),
    status,
    /** What `target.size` answers for the framed photo, or null before there is one. */
    size: photo ? size : null,
    /** The newest pattern, kept on screen while the next one is made. Accept it only when `status` is "ready". */
    pattern: request ? (made?.pattern ?? null) : null,
  };
}
