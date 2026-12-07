import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";
import { toast } from "sonner";
import { Button } from "~/components/ui/button";
import type { Pixels } from "~/lib/beading/color";
import { takePhoto } from "./photo-handoff";

type KeepPhotoOfferProps = {
  /** The Reference image is being changed. */
  busy: boolean;
  /** Makes `photo` the design's Reference image and says why if it can't. True when the design has it. */
  onKeep: (photo: Blob) => Promise<boolean>;
};

/**
 * "Keep the photo as reference image?" in the editor of a Design just made from a photo (spec #60, decision 9). Shows
 * nothing in any other editor. Nothing is stored unless she says yes; after a failure the offer stays, to try again.
 */
export function KeepPhotoOffer({ busy, onKeep }: KeepPhotoOfferProps) {
  const { t } = useTranslation();
  const offer = useSearchParams()[0].get("photo");
  const [photo, setPhoto] = useState<Pixels | null>(null);
  useEffect(() => {
    const taken = takePhoto(offer);
    if (taken) setPhoto(taken);
  }, [offer]);
  if (!photo) return null;

  const keep = async () => {
    const file = await import("~/lib/beading/photo-pattern.client").then(({ encodePhoto }) => encodePhoto(photo)).catch(() => null);
    if (!file) return void toast.error(t("designs.editor.reference.addFailed"));
    if (await onKeep(file)) setPhoto(null);
  };

  return (
    // Below `sm` the question takes the whole width and the two answers share the line under it (Polish is long).
    <section
      aria-label={t("designs.editor.reference.keepLabel")}
      className="flex min-w-0 shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b bg-muted/40 px-3 py-2"
    >
      <p className="min-w-0 basis-full text-sm sm:basis-0 sm:flex-1">{t("designs.editor.reference.keepQuestion")}</p>
      <div className="flex w-full gap-2 sm:w-auto">
        <Button size="sm" variant="outline" className="flex-1 sm:flex-none" disabled={busy} onClick={() => setPhoto(null)}>
          {t("designs.editor.reference.discard")}
        </Button>
        <Button size="sm" className="flex-1 sm:flex-none" disabled={busy} onClick={() => void keep()}>
          {t("designs.editor.reference.keep")}
        </Button>
      </div>
    </section>
  );
}
