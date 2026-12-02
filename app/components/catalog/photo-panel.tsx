import { ImageUpIcon, Trash2Icon } from "lucide-react";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { useFetcher } from "react-router";
import { toast } from "sonner";
import { ItemThumb } from "~/components/item-thumb";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { Spinner } from "~/components/ui/spinner";
import { isImageTooLarge, MAX_IMAGE_MB } from "~/lib/images";

/**
 * Bead photo with upload and remove. Same intents and field name as the item page:
 * `intent=image` (multipart, field `image`) and `intent=removeImage`.
 */
export function PhotoPanel({ imageKey, alt }: { imageKey: string | null; alt: string }) {
  const { t } = useTranslation();
  const fetcher = useFetcher({ key: "bead-image" });
  const fileRef = useRef<HTMLInputElement>(null);
  const busy = fetcher.state !== "idle";
  return (
    <Card size="sm">
      <CardContent className="flex items-center gap-3">
        <ItemThumb imageKey={imageKey} alt={alt} className="size-16 shrink-0" />
        <fetcher.Form method="post" encType="multipart/form-data" className="flex min-w-0 flex-1 flex-col gap-1.5">
          <span className="text-sm font-medium">{t("item.fields.image")}</span>
          <input type="hidden" name="intent" value="image" />
          <input
            ref={fileRef}
            type="file"
            name="image"
            accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
            className="hidden"
            onChange={(e) => {
              const input = e.currentTarget;
              const file = input.files?.[0];
              if (!file) return;
              if (isImageTooLarge(file)) {
                toast.error(t("item.errors.imageTooLarge", { mb: MAX_IMAGE_MB }));
                input.value = "";
                return;
              }
              fetcher.submit(input.form);
            }}
          />
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="tap-target flex-1"
              disabled={busy}
              onClick={() => fileRef.current?.click()}
            >
              {busy ? <Spinner data-icon="inline-start" /> : <ImageUpIcon data-icon="inline-start" />}
              {t("item.uploadImage")}
            </Button>
            {imageKey && (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="tap-target"
                aria-label={t("item.removeImage")}
                disabled={busy}
                onClick={() => fetcher.submit({ intent: "removeImage" }, { method: "post" })}
              >
                <Trash2Icon />
              </Button>
            )}
          </div>
        </fetcher.Form>
      </CardContent>
    </Card>
  );
}
