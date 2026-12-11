import { ArrowLeftIcon, UploadIcon, XIcon } from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useRevalidator } from "react-router";
import { Button } from "~/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "~/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from "~/components/ui/sheet";
import { Spinner } from "~/components/ui/spinner";
import { Textarea } from "~/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import { useIsMobile } from "~/hooks/use-mobile";
import { capText } from "~/lib/cap-message";
import { countParams } from "~/lib/format";
import type { StockImportInput } from "~/lib/schemas";
import { isUserCap } from "~/lib/user-caps";
import {
  parseStockList,
  STOCK_IMPORT_MAX_BRAND,
  STOCK_IMPORT_MAX_CODE,
  STOCK_IMPORT_MAX_FILE_BYTES,
  STOCK_IMPORT_MAX_ROWS,
  STOCK_IMPORT_MODES,
  type StockImportMode,
  type StockListError,
} from "~/lib/stock-import";
import type { StockImportPreview, StockImportResult } from "~/server/inventory/stock-import";
import { PreviewStep } from "./preview-step";
import { requestStockApply, requestStockPreview, type ApplyResult } from "./requests";
import { SummaryStep } from "./summary-step";

/** `failed` is a preview that did not come; `apply_failed` an apply nobody can say the end of. */
type Problem = StockListError | Extract<ApplyResult, { ok: false }>["reason"] | "apply_failed";
type Step = "input" | "preview" | "summary";

/** Where focus goes when a step opens: into the step, never onto the dialog's frame. */
const STEP_FOCUS: Record<Step, string> = { input: "stock-codes", preview: "stock-import-results", summary: "stock-import-done" };

/**
 * "Import stock" (spec #76, tickets #85 and #89): paste codes or choose a CSV file, see what the import would do, then
 * apply it. The browser reads and parses the list (`parseStockList`); the preview and the apply are `POST /stock-import`.
 * A dialog, or a bottom sheet on a small screen; the state is held here, so closing keeps what was typed.
 */
export function StockImportDialog() {
  const { t, i18n } = useTranslation();
  const mobile = useIsMobile();
  const revalidator = useRevalidator();
  const [open, setOpen] = useState(false);
  const [codes, setCodes] = useState("");
  const [quantity, setQuantity] = useState("");
  const [brand, setBrand] = useState("");
  const [mode, setMode] = useState<StockImportMode>("add");
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  /** The shown preview, with the rows it was made from: apply sends those, whatever the fields hold by then. */
  const [previewed, setPreviewed] = useState<{ input: StockImportInput; preview: StockImportPreview } | null>(null);
  const [summary, setSummary] = useState<StockImportResult | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);
  const [applying, setApplying] = useState(false);
  /** The latest request. An answer to an older one is dropped. */
  const latest = useRef(0);

  const step: Step = summary ? "summary" : previewed ? "preview" : "input";
  // The button that led to the next step goes with the old step, so focus would fall onto the dialog's frame. A mode
  // switch keeps the step, and focus stays on the switch.
  const shownStep = useRef(step);
  useEffect(() => {
    if (shownStep.current === step) return;
    shownStep.current = step;
    // Closing resets the step too; then focus goes back to the trigger.
    if (!open) return;
    // With a file chosen there is no codes field: the Brand field is the first one left.
    (document.getElementById(STEP_FOCUS[step]) ?? document.getElementById("stock-brand"))?.focus();
  }, [step, open]);

  const parse = (as: StockImportMode) =>
    parseStockList(file ? file.text : codes, { format: file ? "csv" : "paste", mode: as, brand, quantity });
  // A chosen file is read at once: its brand column decides whether the Brand field counts, and a bad file says so.
  const fileList = file ? parseStockList(file.text, { format: "csv", mode }) : null;
  const fileHasBrands = fileList !== null && "input" in fileList && fileList.brandColumn;
  const shown = problem ?? (fileList && "error" in fileList ? fileList.error : null);

  const drop = () => {
    latest.current++;
    setBusy(false);
    setPreviewed(null);
    setSummary(null);
    setProblem(null);
  };

  const request = async (as: StockImportMode) => {
    const list = parse(as);
    if ("error" in list) {
      // A preview left up would be of rows the fields no longer hold.
      drop();
      return setProblem(list.error);
    }
    const mine = ++latest.current;
    setBusy(true);
    setProblem(null);
    const result = await requestStockPreview(list.input);
    if (mine !== latest.current) return;
    setBusy(false);
    setPreviewed(result.ok ? { input: list.input, preview: result.preview } : null);
    if (!result.ok) setProblem(result.reason);
  };

  const apply = async (input: StockImportInput) => {
    setApplying(true);
    setProblem(null);
    const answer = await requestStockApply(input);
    setApplying(false);
    // The preview is of the stock as it was before, whatever the answer.
    setPreviewed(null);
    if (answer.ok) {
      setSummary(answer.result);
      // Used up: left in the fields, one more Preview and Apply would count it twice.
      setCodes("");
      setFile(null);
    } else setProblem(answer.reason === "failed" ? "apply_failed" : answer.reason);
    void revalidator.revalidate();
  };

  const changeMode = (next: string) => {
    if (!next || next === mode) return;
    setMode(next as StockImportMode);
    // A shown preview, or one on its way, is of the other mode: ask again.
    if (previewed || busy) void request(next as StockImportMode);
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
    // An apply cannot be called back: closing leaves it running, and its answer is there on the next opening.
    if (!next && !applying) drop();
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

  const body = summary ? (
    <SummaryStep result={summary} />
  ) : (
    <>
      <ToggleGroup
        type="single"
        variant="outline"
        className="w-full shrink-0"
        value={mode}
        onValueChange={changeMode}
        disabled={applying}
        aria-label={t("stockImport.mode")}
      >
        {STOCK_IMPORT_MODES.map((m) => (
          <ToggleGroupItem key={m} value={m} className="flex-1">
            {t(`stockImport.modes.${m}`)}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {previewed ? (
        <PreviewStep preview={previewed.preview} busy={busy} />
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
      {shown && (
        <FieldError>
          {isUserCap(shown)
            ? capText(t, i18n.language, shown)
            : t(`stockImport.errors.${shown}`, {
                ...countParams(STOCK_IMPORT_MAX_ROWS, i18n.language),
                code: STOCK_IMPORT_MAX_CODE,
                brand: STOCK_IMPORT_MAX_BRAND,
              })}
        </FieldError>
      )}
    </>
  );

  // The keys keep React from turning one button's node into another's: a Back turned Preview would submit the form.
  const actions = summary ? (
    <Button key="done" id={STEP_FOCUS.summary} type="button" onClick={() => onOpenChange(false)}>
      {t("stockImport.done")}
    </Button>
  ) : previewed ? (
    <>
      <Button key="back" type="button" variant="outline" disabled={applying} onClick={drop}>
        <ArrowLeftIcon data-icon="inline-start" />
        {t("stockImport.back")}
      </Button>
      <Button key="apply" type="button" disabled={busy || applying} onClick={() => void apply(previewed.input)}>
        {applying && <Spinner data-icon="inline-start" />}
        {t("stockImport.apply")}
      </Button>
    </>
  ) : (
    <Button key="preview" type="submit" disabled={busy}>
      {busy && <Spinner data-icon="inline-start" />}
      {t("stockImport.preview")}
    </Button>
  );

  // The step scrolls as a whole on the way in; on the preview and the summary only the table scrolls, under its counts.
  const scroll = previewed || summary ? "flex min-h-0 flex-col gap-4" : "flex min-h-0 flex-col gap-4 overflow-y-auto p-1";
  // Says what this step is for: the summary tells what was done, not what to check.
  const description = t(`stockImport.descriptions.${step}`);

  if (mobile) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetTrigger asChild>{trigger}</SheetTrigger>
        <SheetContent side="bottom" className="max-h-[90dvh] gap-0 rounded-t-xl pb-[env(safe-area-inset-bottom)]">
          <SheetHeader>
            <SheetTitle>{t("stockImport.title")}</SheetTitle>
            <SheetDescription>{description}</SheetDescription>
          </SheetHeader>
          <form onSubmit={submit} className="flex min-h-0 flex-col">
            <div className={`${scroll} px-4`}>{body}</div>
            {/* One row, Back on the left and the action on the right, like the catalog's filter sheet. */}
            <SheetFooter className="flex-row *:flex-1">{actions}</SheetFooter>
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
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex min-h-0 flex-col gap-4">
          <div className={scroll}>{body}</div>
          <DialogFooter>{actions}</DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
