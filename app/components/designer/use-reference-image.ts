import { useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useRevalidator } from "react-router";
import { toast } from "sonner";
import { fitReference } from "~/lib/beading/reference-image";
import { toReferenceJpeg } from "~/lib/beading/reference-image.client";
import { capText } from "~/lib/cap-message";
import { MAX_IMAGE_MB } from "~/lib/images";
import { removeReference, uploadReference, type ReferenceResult } from "./reference-image-requests";

/**
 * Adding, replacing and removing the design's Reference image (ticket #61). The editor puts `fileRef` and `onFile` on a
 * hidden file input. A change reloads the loader data, which carries the new picture; the document is not touched, so
 * unsaved beads and the undo history stay. `layout` is the drawing in mm, which a new picture is fitted into. `add` takes
 * a picture from anywhere else (the photo of a new Design, ticket #68) the same way.
 * `settle` sends the placement still waiting to be saved, so that it can't land on the next picture.
 */
export function useReferenceImage(designId: string, layout: { width: number; height: number }, settle: () => Promise<void>) {
  const { t, i18n } = useTranslation();
  const { revalidate } = useRevalidator();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  // A resize while the picture is being prepared still gets the picture fitted to the new drawing.
  const layoutRef = useRef(layout);
  layoutRef.current = layout;

  const run = useCallback(
    async (pending: string, change: () => Promise<ReferenceResult>, failed: string) => {
      setBusy(true);
      const id = toast.loading(pending);
      try {
        await settle();
        const result = await change();
        if (result === "ok") {
          await revalidate();
          toast.dismiss(id);
          return true;
        }
        const message =
          result === "too_large"
            ? t("item.errors.imageTooLarge", { mb: MAX_IMAGE_MB })
            : result === "not_image"
              ? t("designs.editor.reference.cannotOpen")
              : result === "image_cap"
                ? capText(t, i18n.language, "images")
                : failed;
        toast.error(message, { id });
        return false;
      } finally {
        setBusy(false);
      }
    },
    [revalidate, settle, t, i18n.language],
  );

  const choose = useCallback(() => fileRef.current?.click(), []);

  const add = useCallback(
    (file: Blob) =>
      run(
        t("designs.editor.reference.adding"),
        async () => {
          const picture = await toReferenceJpeg(file);
          if (!picture) return "not_image";
          return uploadReference(designId, picture.jpeg, fitReference(picture, layoutRef.current));
        },
        t("designs.editor.reference.addFailed"),
      ),
    [designId, run, t],
  );

  const onFile = useCallback(
    (input: HTMLInputElement) => {
      const file = input.files?.[0];
      // Cleared at once, so picking the same file again is a change again.
      input.value = "";
      if (file) void add(file);
    },
    [add],
  );

  const remove = useCallback(
    () => void run(t("designs.editor.reference.removing"), () => removeReference(designId), t("designs.editor.reference.removeFailed")),
    [designId, run, t],
  );

  return { fileRef, busy, choose, add, onFile, remove };
}
