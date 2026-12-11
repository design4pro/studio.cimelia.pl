/**
 * Which row's preview popover is open (issue #240): one source of truth, so opening a preview closes any other, a pinned
 * one included. Pure: the popovers themselves (hover, focus, 3D toggle) are in e2e/tests/palette-preview.spec.ts.
 */
import { afterEach, describe, expect, it } from "vitest";
import {
  closePreview,
  giveFocusBack,
  isGivingFocusBack,
  openPreview,
  openPreviewId,
  subscribePreview,
} from "~/components/designer/preview-open";

afterEach(() => {
  const id = openPreviewId();
  if (id) closePreview(id);
});

describe("the open preview", () => {
  it("is none until a row opens its preview", () => {
    expect(openPreviewId()).toBeNull();
  });

  it("opening a preview closes the one that was open", () => {
    openPreview("a");
    expect(openPreviewId()).toBe("a");

    openPreview("b");

    expect(openPreviewId()).toBe("b");
  });

  it("closing a preview that is no longer the open one changes nothing", () => {
    openPreview("a");
    openPreview("b");

    closePreview("a");

    expect(openPreviewId()).toBe("b");
  });

  it("closing the open preview leaves none", () => {
    openPreview("a");

    closePreview("a");

    expect(openPreviewId()).toBeNull();
  });

  it("tells a listener on each change, and nothing on a no-op, and nothing after it unsubscribes", () => {
    let calls = 0;
    const off = subscribePreview(() => {
      calls += 1;
    });

    openPreview("a");
    openPreview("a");
    closePreview("zzz");
    expect(calls, "open once, same again, close of another").toBe(1);

    closePreview("a");
    expect(calls).toBe(2);

    off();
    openPreview("b");
    expect(calls).toBe(2);
  });

  it("a row that goes away closes its own preview and leaves another row's open one alone", () => {
    // What the row's cleanup does when it is removed (`closePreview` with its id).
    openPreview("removed");
    closePreview("removed");
    expect(openPreviewId()).toBeNull();

    openPreview("other");
    closePreview("removed");
    expect(openPreviewId()).toBe("other");
  });
});

describe("giving the focus back", () => {
  it("is flagged only while the button takes the focus, and the focus goes to it", () => {
    const seen: boolean[] = [];
    const button = { focus: () => seen.push(isGivingFocusBack()) } as unknown as HTMLElement;

    expect(isGivingFocusBack()).toBe(false);
    giveFocusBack(button);

    expect(seen).toEqual([true]);
    expect(isGivingFocusBack()).toBe(false);
  });

  it("clears the flag even when the focus call throws, and does nothing without a button", () => {
    const broken = {
      focus: () => {
        throw new Error("detached");
      },
    } as unknown as HTMLElement;

    expect(() => giveFocusBack(broken)).toThrow("detached");
    expect(isGivingFocusBack()).toBe(false);
    expect(() => giveFocusBack(null)).not.toThrow();
  });
});
