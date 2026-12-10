import { describe, expect, test } from "vitest";
import {
  CAMERA_START,
  type CameraKey,
  type CameraMove,
  cameraPosition,
  cameraStart,
  type Design3dCamera,
  keyMove,
  moveCamera as moveCameraFrom,
  pointerMove,
  wheelMove,
} from "~/lib/beading/design-3d-camera";

// The camera of the Design 3D view (issue #208, spec #201, ADR 0014 Q8). "decision Q8" is the ADR's controls decision.

const DEG = Math.PI / 180;

/** A move in the Flat view, where a reset goes to `CAMERA_START`. */
const moveCamera = (camera: Design3dCamera, move: CameraMove) => moveCameraFrom(camera, move, CAMERA_START);

describe("Design 3D view camera", () => {
  test("decision Q8: the starting view looks straight at the Design from the front, as the editor shows it", () => {
    expect(CAMERA_START).toEqual({ yaw: 0, tilt: 0, zoom: 1 });
    expect(cameraPosition(CAMERA_START, 200)).toEqual([0, 0, 200]);
  });

  test("decision Q8: yaw goes round the vertical axis and tilt over the top", () => {
    const side = cameraPosition(moveCamera(CAMERA_START, { type: "orbit", yaw: 90 * DEG, tilt: 0 }), 200);
    expect(side[0]).toBeCloseTo(200);
    expect(side[1]).toBeCloseTo(0);
    expect(side[2]).toBeCloseTo(0);

    const above = cameraPosition(moveCamera(CAMERA_START, { type: "orbit", yaw: 0, tilt: 30 * DEG }), 200);
    expect(above[0]).toBeCloseTo(0);
    expect(above[1]).toBeCloseTo(100);
    expect(above[2]).toBeCloseTo(173.205);
  });

  test("decision Q8: tilt stops short of straight up and straight down, yaw goes all the way round", () => {
    const top = moveCamera(CAMERA_START, { type: "orbit", yaw: 0, tilt: 200 * DEG });
    expect(top.tilt).toBeCloseTo(80 * DEG);
    expect(moveCamera(CAMERA_START, { type: "orbit", yaw: 0, tilt: -200 * DEG }).tilt).toBeCloseTo(-80 * DEG);
    // Just inside the limit is left alone.
    expect(moveCamera(CAMERA_START, { type: "orbit", yaw: 0, tilt: 79 * DEG }).tilt).toBeCloseTo(79 * DEG);
    // Back from the limit at once: no travel is stored beyond it.
    expect(moveCamera(top, { type: "orbit", yaw: 0, tilt: -10 * DEG }).tilt).toBeCloseTo(70 * DEG);
    expect(moveCamera(CAMERA_START, { type: "orbit", yaw: 270 * DEG, tilt: 0 }).yaw).toBeCloseTo(270 * DEG);
  });

  test("decision Q8: zoom brings the camera closer and stays inside its limits", () => {
    const twice = moveCamera(CAMERA_START, { type: "zoom", factor: 2 });
    expect(twice).toEqual({ yaw: 0, tilt: 0, zoom: 2 });
    expect(cameraPosition(twice, 200)).toEqual([0, 0, 100]);
    expect(moveCamera(CAMERA_START, { type: "zoom", factor: 1000 }).zoom).toBe(20);
    expect(moveCamera(CAMERA_START, { type: "zoom", factor: 0.001 }).zoom).toBe(0.5);
    expect(moveCamera(CAMERA_START, { type: "zoom", factor: 19 }).zoom).toBe(19);
    expect(moveCamera(CAMERA_START, { type: "zoom", factor: 0.6 }).zoom).toBe(0.6);
  });

  test("decision Q8: Reset view restores the start after turning, tilting and zooming", () => {
    const turned = moveCamera(CAMERA_START, { type: "orbit", yaw: 1, tilt: 0.5 });
    const moved = moveCamera(turned, { type: "zoom", factor: 3 });
    expect(moveCamera(moved, { type: "reset" })).toEqual({ yaw: 0, tilt: 0, zoom: 1 });
  });

  test("decision Q4: Worn starts from slightly above, so the inside of the ring shows; Flat straight from the front", () => {
    expect(cameraStart("flat")).toEqual({ yaw: 0, tilt: 0, zoom: 1 });
    const worn = cameraStart("worn");
    expect({ yaw: worn.yaw, zoom: worn.zoom }).toEqual({ yaw: 0, zoom: 1 });
    expect(worn.tilt).toBeCloseTo(25 * DEG);
  });

  test("decision Q8: Reset view restores the start of the mode shown", () => {
    const worn = cameraStart("worn");
    const moved = moveCamera(moveCamera(worn, { type: "orbit", yaw: 1, tilt: 0.5 }), { type: "zoom", factor: 3 });
    expect(moveCameraFrom(moved, { type: "reset" }, worn)).toEqual(worn);
  });
});

const key = (name: string, mods: Partial<Omit<CameraKey, "key">> = {}): CameraKey => ({
  key: name,
  code: "",
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  ...mods,
});

describe("Design 3D view keys", () => {
  /** The camera after one key press at the start, or null for a key the view leaves alone. */
  const pressed = (press: CameraKey) => {
    const move = keyMove(press);
    return move && moveCamera(CAMERA_START, move);
  };

  test("decision Q8: left and right turn the Design by 15 degrees, as a drag that way does", () => {
    expect(pressed(key("ArrowRight"))?.yaw).toBeCloseTo(-15 * DEG);
    expect(pressed(key("ArrowLeft"))?.yaw).toBeCloseTo(15 * DEG);
    expect(pressed(key("ArrowRight"))?.tilt).toBe(0);
  });

  test("decision Q8: up and down tilt the Design by 15 degrees, as a drag that way does", () => {
    expect(pressed(key("ArrowDown"))?.tilt).toBeCloseTo(15 * DEG);
    expect(pressed(key("ArrowUp"))?.tilt).toBeCloseTo(-15 * DEG);
    expect(pressed(key("ArrowUp"))?.yaw).toBe(0);
  });

  test("decision Q8: + zooms in by a quarter and - takes it back", () => {
    expect(pressed(key("+"))?.zoom).toBe(1.25);
    expect(pressed(key("-"))?.zoom).toBe(0.8);
  });

  test("story 22: + and - work as typed, with Shift or AltGr, and from the numeric keypad", () => {
    // Shift does not show in these fields; AltGr is Ctrl+Alt on Windows and Alt (Option) on a Mac.
    expect(pressed(key("+", { code: "Equal" }))?.zoom).toBe(1.25);
    expect(pressed(key("+", { ctrlKey: true, altKey: true }))?.zoom).toBe(1.25);
    expect(pressed(key("-", { altKey: true }))?.zoom).toBe(0.8);
    expect(pressed(key("Unidentified", { code: "NumpadAdd" }))?.zoom).toBe(1.25);
    expect(pressed(key("Unidentified", { code: "NumpadSubtract" }))?.zoom).toBe(0.8);
  });

  test("story 22, near misses: the browser's own shortcuts and other keys are left alone", () => {
    expect(keyMove(key("+", { ctrlKey: true }))).toBeNull();
    expect(keyMove(key("-", { metaKey: true }))).toBeNull();
    expect(keyMove(key("ArrowLeft", { altKey: true }))).toBeNull();
    expect(keyMove(key("ArrowUp", { ctrlKey: true }))).toBeNull();
    expect(keyMove(key("ArrowDown", { metaKey: true }))).toBeNull();
    expect(keyMove(key("_", { code: "Minus" }))).toBeNull();
    expect(keyMove(key("*", { code: "NumpadMultiply" }))).toBeNull();
    expect(keyMove(key("Escape"))).toBeNull();
    expect(keyMove(key("Tab"))).toBeNull();
  });
});

describe("Design 3D view pointers and wheel", () => {
  test("decision Q8: one pointer dragged right turns the Design right, dragged down tips its top toward the user", () => {
    const move = pointerMove([{ x: 10, y: 10 }], [{ x: 110, y: 60 }]);
    const camera = moveCamera(CAMERA_START, move!);
    // 0.006 radians a pixel, the Bead 3D view's drag speed.
    expect(camera.yaw).toBeCloseTo(-0.6);
    expect(camera.tilt).toBeCloseTo(0.3);
    expect(camera.zoom).toBe(1);
  });

  test("story 20: two fingers moving apart zoom in by the ratio of their distance, and together zoom out", () => {
    const near = [
      { x: 100, y: 100 },
      { x: 200, y: 100 },
    ];
    const far = [
      { x: 50, y: 100 },
      { x: 250, y: 100 },
    ];
    expect(pointerMove(near, far)).toEqual({ type: "zoom", factor: 2 });
    expect(pointerMove(far, near)).toEqual({ type: "zoom", factor: 0.5 });
  });

  test("story 20, near misses: three fingers, two on one spot and no finger move nothing", () => {
    const spot = [
      { x: 5, y: 5 },
      { x: 5, y: 5 },
    ];
    const apart = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
    ];
    expect(pointerMove(spot, apart)).toBeNull();
    expect(pointerMove(apart, spot)).toBeNull();
    expect(pointerMove([...apart, ...spot], [...spot, ...apart])).toBeNull();
    expect(pointerMove([], [])).toBeNull();
  });

  test("story 20: the wheel zooms in when scrolled up and out when scrolled down, in pixels or in lines", () => {
    const zoomOf = (deltaY: number, deltaMode: number) => moveCamera(CAMERA_START, wheelMove({ deltaY, deltaMode })).zoom;
    // One notch of a mouse wheel, 100 pixels.
    expect(zoomOf(-100, 0)).toBeCloseTo(1.221, 3);
    expect(zoomOf(100, 0)).toBeCloseTo(0.819, 3);
    // Firefox reports lines: 3 of them are a notch of 48 pixels.
    expect(zoomOf(-3, 1)).toBeCloseTo(1.101, 3);
  });
});
