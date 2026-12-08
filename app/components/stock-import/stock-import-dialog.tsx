import { ArrowLeftIcon, UploadIcon, XIcon } from "lucide-react";
import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "~/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "~/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from "~/components/ui/sheet";
import { Spinner } from "~/components/ui/spinner";
import { Textarea } from "~/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import { useIsMobile } from "~/hooks/use-mobile";
import { countParams } from "~/lib/format";
import {
  parseStockList,
  STOCK_IMPORT_MAX_FILE_BYTES,
  STOCK_IMPORT_MAX_ROWS,
  STOCK_IMPORT_MODES,
  type StockImportMode,
  type StockListError,
} from "~/lib/stock-import";
import type { StockImportPreview } from "~/server/inventory/stock-import";
import { PreviewStep } from "./preview-step";
import { requestStockPreview, type PreviewResult } from "./request-preview";

type Problem = StockListError | Extract<PreviewResult, { ok: false }>["reason"];

/**
 * "Import stock" (spec #76, ticket #85): paste codes or choose a CSV file, then see what the import would do. The
 * browser reads and parses the list (`parseStockList`); the preview comes from `POST /stock-import`. A dialog, or a
 * bottom sheet on a small screen; the state is held here, so closing keeps what was typed.
 */
export function StockImportDialog() {
  const { t, i18n } = useTranslation();
  const mobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const [codes, setCodes] = useState("");
  const [quantity, setQuantity] = useState("");
  const [brand, setBrand] = useState("");
  const [mode, setMode] = useState<StockImportMode>("add");
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [preview, setPreview] = useState<StockImportPreview | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);
  /** The latest request. An answer to an older one is dropped. */
  const latest = useRef(0);

  const parse = (as: StockImportMode) =>
    parseStockList(file ? file.text : codes, { format: file ? "csv" : "paste", mode: as, brand, quantity });
  // A chosen file is read at once: its brand column decides whether the Brand field counts, and a bad file says so.
  const fileList = file ? parseStockList(file.text, { format: "csv", mode }) : null;
  const fileHasBrands = fileList !== null && "input" in fileList && fileList.brandColumn;
  const shown = problem ?? (fileList && "error" in fileList ? fileList.error : null);

  const drop = () => {
    latest.current++;
    setBusy(false);
    setPreview(null);
    setProblem(null);
  };

  const request = async (as: StockImportMode) => {
    const list = parse(as);
    if ("error" in list) return setProblem(list.error);
    const mine = ++latest.current;
    setBusy(true);
    setProblem(null);
    const result = await requestStockPreview(list.input);
    if (mine !== latest.current) return;
    setBusy(false);
    setPreview(result.ok ? result.preview : null);
    if (!result.ok) setProblem(result.reason);
  };

  const changeMode = (next: string) => {
    if (!next || next === mode) return;
    setMode(next as StockImportMode);
    // A shown preview, or one on its way, is of the other mode: ask again.
    if (preview || busy) void request(next as StockImportMode);
  };

  const chooseFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = event.currentTarget.files?.[0];
    if (!chosen) return;
    setProblem(null);
    if (chosen.size > STOCK_IMPORT_MAX_FILE_BYTES) return setProblem("too_large");
    try {
      setFile({ name: chosen.name, text: await chosen.text() });
    } catch {
      setProblem("unreadable");
    }
  };

  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) drop();
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void request(mode);
  };

  const trigger = (
    <Button variant="outline">
      <UploadIcon data-icon="inline-start" />
      {t("stockImport.button")}
    </Button>
  );

  const body = (
    <>
      <ToggleGroup
        type="single"
        variant="outline"
        className="w-full shrink-0"
        value={mode}
        onValueChange={changeMode}
        aria-label={t("stockImport.mode")}
      >
        {STOCK_IMPORT_MODES.map((m) => (
          <ToggleGroupItem key={m} value={m} className="flex-1">
            {t(`stockImport.modes.${m}`)}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {preview ? (
        <PreviewStep preview={preview} busy={busy} />
      ) : (
        <FieldGroup>
          {file ? (
            <div className="flex items-center justify-between gap-2 rounded-md border py-1 pr-1 pl-3">
              <span className="min-w-0 truncate">{file.name}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={t("stockImport.removeFile")}
                onClick={() => {
                  setFile(null);
                  setProblem(null);
                }}
              >
                <XIcon />
              </Button>
            </div>
          ) : (
            <>
              <Field>
                <FieldLabel htmlFor="stock-codes">{t("stockImport.codes")}</FieldLabel>
                <Textarea
                  id="stock-codes"
                  className="max-h-48 min-h-28 font-mono"
                  spellCheck={false}
                  autoCapitalize="characters"
                  value={codes}
                  onChange={(e) => setCodes(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="stock-quantity">{t("stockImport.quantity")}</FieldLabel>
                <Input id="stock-quantity" inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
                <FieldDescription>{t("stockImport.quantityHint")}</FieldDescription>
              </Field>
              <Field>
                <FieldLabel htmlFor="stock-file">{t("stockImport.file")}</FieldLabel>
                <Input id="stock-file" type="file" accept=".csv,.tsv,.txt,text/csv,text/plain" onChange={chooseFile} />
                <FieldDescription>{t("stockImport.fileHint")}</FieldDescription>
              </Field>
            </>
          )}
          <Field data-disabled={fileHasBrands || undefined}>
            <FieldLabel htmlFor="stock-brand">{t("stockImport.brand")}</FieldLabel>
            <Input id="stock-brand" disabled={fileHasBrands} value={brand} onChange={(e) => setBrand(e.target.value)} />
            <FieldDescription>{t(fileHasBrands ? "stockImport.brandFromFile" : "stockImport.brandHint")}</FieldDescription>
          </Field>
        </FieldGroup>
      )}
      {shown && <FieldError>{t(`stockImport.errors.${shown}`, countParams(STOCK_IMPORT_MAX_ROWS, i18n.language))}</FieldError>}
    </>
  );

  const actions = preview ? (
    <Button type="button" variant="outline" onClick={drop}>
      <ArrowLeftIcon data-icon="inline-start" />
      {t("stockImport.back")}
    </Button>
  ) : (
    <Button type="submit" disabled={busy}>
      {busy && <Spinner data-icon="inline-start" />}
      {t("stockImport.preview")}
    </Button>
  );

  // The step scrolls as a whole on the way in; on the preview only the table scrolls, under its counts.
  const scroll = preview ? "flex min-h-0 flex-col gap-4" : "flex min-h-0 flex-col gap-4 overflow-y-auto p-1";

  if (mobile) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetTrigger asChild>{trigger}</SheetTrigger>
        <SheetContent side="bottom" className="max-h-[90dvh] gap-0 rounded-t-xl pb-[env(safe-area-inset-bottom)]">
          <SheetHeader>
            <SheetTitle>{t("stockImport.title")}</SheetTitle>
            <SheetDescription>{t("stockImport.description")}</SheetDescription>
          </SheetHeader>
          <form onSubmit={submit} className="flex min-h-0 flex-col">
            <div className={`${scroll} px-4`}>{body}</div>
            <SheetFooter>{actions}</SheetFooter>
          </form>
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="flex max-h-[85dvh] flex-col sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("stockImport.title")}</DialogTitle>
          <DialogDescription>{t("stockImport.description")}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex min-h-0 flex-col gap-4">
          <div className={scroll}>{body}</div>
          <DialogFooter>{actions}</DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
