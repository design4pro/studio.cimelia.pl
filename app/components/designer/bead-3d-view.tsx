import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Spinner } from "~/components/ui/spinner";
import type { Bead3dSpec } from "~/lib/beading/bead-3d";

/**
 * The Bead 3D view (ADR 0013): the 4:3 picture box of a Bead preview, drawing one bead from its Bead 3D spec in an OGL canvas
 * (`role="img"`, named by the bead's name and Finish). The 3D code is a separate chunk, `bead-3d.client`, imported here when
 * the view mounts, so a preview nobody turns 3D on for never loads it, and the Worker never sees it. A spinner fills the box
 * until the bead is drawn. Unmounting stops the drawing, loses the GL context and removes the canvas. Without WebGL2, or when
 * the GL context is lost, the chunk draws a still sprite in the same canvas slot instead (ADR 0013, Q5). `onFailed` is
 * called only when nothing can be drawn: the chunk does not load, or neither WebGL2 nor Canvas 2D is there.
 */
export function Bead3dView({ spec, onFailed }: { spec: Bead3dSpec; onFailed: () => void }) {
  const { t } = useTranslation();
  const host = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const { name, finish } = spec.label;
  const label = finish
    ? t("designs.preview.canvas3d", { name, finish: t(`enums.finish.${finish}`) })
    : t("designs.preview.canvas3dPlain", { name });

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let cancelled = false;
    let dispose: (() => void) | undefined;
    setReady(false);
    import("~/lib/beading/bead-3d.client")
      .then(({ mountBead3d }) => {
        if (cancelled) return;
        dispose = mountBead3d(el, spec, { label }).dispose;
        setReady(true);
      })
      .catch(() => {
        if (!cancelled) onFailed();
      });
    return () => {
      cancelled = true;
      dispose?.();
    };
  }, [spec, label, onFailed]);

  return (
    <div className="relative aspect-4/3 w-full shrink-0 bg-muted">
      {/* The canvas's keyboard focus: a 2 px inset ring in the text colour, so it reads on the muted box in both themes (the
          browser's own ring at `outline-ring/50` measured under 3:1 there). The canvas sets the inset offset itself. */}
      <div
        ref={host}
        className="absolute inset-0 [&>canvas:focus-visible]:outline-2 [&>canvas:focus-visible]:outline-foreground [&>canvas:focus-visible]:outline-solid"
      />
      {!ready && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <Spinner aria-label={t("designs.preview.loading3d")} className="size-6 text-muted-foreground" />
        </div>
      )}
    </div>
  );
}
