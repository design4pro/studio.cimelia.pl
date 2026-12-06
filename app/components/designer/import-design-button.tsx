import { UploadIcon } from "lucide-react";
import { useRef, useState, type ChangeEvent } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { Button } from "~/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "~/components/ui/dialog";
import { Spinner } from "~/components/ui/spinner";
import { DESIGN_FILE_MAX_KB } from "~/lib/design-file-limit";
import type { UnmatchedColour } from "~/server/inventory/designs";
import { importDesignFile, type ImportResult } from "./import-design";

/** What the dialog is about: the new design and the colours that did not match one of the user's Beads. */
type Imported = { id: string; unmatched: UnmatchedColour[] };

/**
 * "Import design file" (spec #42, ticket #47): a button that opens the file picker. The browser reads the chosen file and
 * posts it (`importDesignFile`). When every colour matched, the new design opens in the editor. When some did not, a
 * dialog lists them first, and closing it (the button, Esc, the X) opens the editor. A refusal is a toast that says why.
 */
export function ImportDesignButton() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [imported, setImported] = useState<Imported | null>(null);

  const open = (id: string) => void navigate(`/designs/${id}`);

  const refuse = (result: Extract<ImportResult, { ok: false }>) => {
    switch (result.reason) {
      case "not_json":
        return toast.error(t("designs.import.errors.not_json"));
      case "too_large":
        return toast.error(t("designs.import.errors.too_large", { kb: DESIGN_FILE_MAX_KB }));
      case "invalid":
        return toast.error(t("designs.import.errors.invalid"), { description: result.message });
      case "limit":
        return toast.error(t("designs.errors.limit"));
      default:
        return toast.error(t("designs.errors.generic"));
    }
  };

  const onChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const target = event.currentTarget;
    const file = target.files?.[0];
    // Reset first, so choosing the same file again (after fixing it) fires `change` again.
    target.value = "";
    if (!file) return;
    setBusy(true);
    const result = await importDesignFile(file);
    setBusy(false);
    if (!result.ok) return refuse(result);
    if (result.unmatched.length === 0) return open(result.id);
    setImported({ id: result.id, unmatched: result.unmatched });
  };

  return (
    <>
      <input ref={input} type="file" accept=".json,application/json" className="hidden" tabIndex={-1} onChange={onChange} />
      <Button variant="outline" disabled={busy} onClick={() => input.current?.click()}>
        {busy ? <Spinner data-icon="inline-start" /> : <UploadIcon data-icon="inline-start" />}
        {busy ? t("designs.import.importing") : t("designs.import.button")}
      </Button>

      <Dialog
        open={imported != null}
        onOpenChange={(next) => {
          if (!next && imported) open(imported.id);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("designs.import.unmatched.title", { count: imported?.unmatched.length ?? 0 })}</DialogTitle>
            <DialogDescription>{t("designs.import.unmatched.description")}</DialogDescription>
          </DialogHeader>
          <ul aria-label={t("designs.import.unmatched.list")} className="flex max-h-72 flex-col gap-2 overflow-y-auto">
            {imported?.unmatched.map((c) => (
              <li key={c.symbol} className="flex items-center gap-3 rounded-md border px-3 py-2 text-sm">
                {/* The colour's chart symbol, drawn like the Symbol picker's button: a dashed box, as the colour has no Bead yet. */}
                <span
                  aria-hidden
                  className="flex size-9 shrink-0 items-center justify-center rounded-md border border-dashed border-foreground/25 bg-muted font-mono font-semibold"
                >
                  {c.symbol}
                </span>
                <span className="flex min-w-0 flex-col">
                  {/* The whole name wraps: it is what the user searches the catalog for. */}
                  <span className="font-medium break-words">{c.label}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    {c.brand || c.code ? [c.brand, c.code].filter(Boolean).join(" ") : t("designs.import.unmatched.noCode")}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          <DialogFooter>
            <Button autoFocus onClick={() => imported && open(imported.id)}>
              {t("designs.import.unmatched.open")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
