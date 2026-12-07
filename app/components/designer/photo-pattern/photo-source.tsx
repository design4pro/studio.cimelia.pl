import { ImageUpIcon } from "lucide-react";
import { useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "~/components/ui/button";
import { FieldError } from "~/components/ui/field";
import { Spinner } from "~/components/ui/spinner";
import type { PhotoOpenError } from "./use-photo-pattern";

/** The formats Photo to pattern takes (spec #60, decision 13). */
export const PHOTO_ACCEPT = "image/jpeg,image/png,image/webp";

type PhotoSourceProps = {
  hasPhoto: boolean;
  opening: boolean;
  error: PhotoOpenError | null;
  onPick: (file: File) => void;
  /** Other places a picture can come from, shown beside the file button. */
  children?: ReactNode;
};

export function PhotoSource({ hasPhoto, opening, error, onPick, children }: PhotoSourceProps) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={input}
          type="file"
          accept={PHOTO_ACCEPT}
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            // Emptied, so picking the same file again is a change too.
            e.target.value = "";
            if (file) onPick(file);
          }}
        />
        <Button type="button" variant={hasPhoto ? "outline" : "default"} onClick={() => input.current?.click()}>
          {opening ? <Spinner data-icon="inline-start" /> : <ImageUpIcon data-icon="inline-start" />}
          {t(hasPhoto ? "designs.photoPattern.chooseAnother" : "designs.photoPattern.choose")}
        </Button>
        {children}
      </div>
      {error && (
        <FieldError>{t(error === "load" ? "designs.photoPattern.referenceLoadFailed" : "designs.photoPattern.decodeFailed")}</FieldError>
      )}
    </div>
  );
}
