import { useTranslation } from "react-i18next";
import { Badge } from "~/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "~/components/ui/table";
import type { Unit } from "~/lib/domain";
import { countParams, formatNumber, stockLimitParams } from "~/lib/format";
import { cn } from "~/lib/utils";
import type { StockImportPreview, StockImportPreviewRow, StockImportUnmatchedRow } from "~/server/inventory/stock-import";

const COUNTS = ["matched", "newItems", "noChange", "unmatched"] as const;

/** The code a row came with, and its brand under it. */
export function CodeCell({ row }: { row: { code: string; brand: string | null } }) {
  return (
    // A code stays on one line ("TR-11-100", not "TR-11-1 / 00"); only a long one (a pasted sentence) breaks anywhere.
    <TableCell className={cn("align-top", row.code.length > 14 ? "break-all whitespace-normal" : "whitespace-nowrap")}>
      {row.code}
      {row.brand && <span className="block text-xs text-muted-foreground">{row.brand}</span>}
    </TableCell>
  );
}

/** Why a row is unmatched. A missing package size has its own words, and they are long enough to wrap. */
export function ReasonBadge({ row }: { row: StockImportUnmatchedRow }) {
  const { t, i18n } = useTranslation();
  return (
    <Badge variant="destructive" className="h-auto text-left whitespace-normal">
      {t(`stockImport.reasons.${row.noPackage ? "no_package" : row.reason}`, stockLimitParams(i18n.language))}
    </Badge>
  );
}

/** What the import would do: the counts, then one row for each row sent, in the order sent. */
export function PreviewStep({ preview, busy }: { preview: StockImportPreview; busy: boolean }) {
  const { t, i18n } = useTranslation();
  const rows = preview.rows.map((row, i) => ({ ...row, line: i + 1 }));

  return (
    <div className="flex min-h-0 flex-col gap-3">
      <p role="status" className="flex flex-wrap gap-x-3 text-muted-foreground tabular-nums">
        {COUNTS.map((name) => (
          <span key={name}>{t(`stockImport.counts.${name}`, countParams(preview.counts[name], i18n.language))}</span>
        ))}
      </p>
      <section
        // Takes focus when the preview opens (see `StockImportDialog`).
        id="stock-import-results"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region must be reachable from the keyboard
        tabIndex={0}
        aria-label={t("stockImport.results")}
        className="min-h-0 overflow-y-auto rounded-md border focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none aria-busy:opacity-50"
        aria-busy={busy}
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("stockImport.columns.code")}</TableHead>
              <TableHead>{t("stockImport.columns.item")}</TableHead>
              <TableHead className="text-right">{t("stockImport.columns.before")}</TableHead>
              <TableHead className="text-right">{t("stockImport.columns.after")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <Row key={row.line} row={row} />
            ))}
          </TableBody>
        </Table>
      </section>
    </div>
  );
}

function Row({ row }: { row: StockImportPreviewRow }) {
  const { t, i18n } = useTranslation();
  const quantity = (value: number, unit: Unit) => `${formatNumber(value, i18n.language, 3)} ${t(`enums.unit.${unit}`)}`;
  const [before, after] = row.outcome === "unmatched" ? [] : [quantity(row.before, row.unit), quantity(row.after, row.unit)];

  return (
    <TableRow>
      <CodeCell row={row} />
      <TableCell className="align-top whitespace-normal">
        {row.outcome === "unmatched" ? (
          <ReasonBadge row={row} />
        ) : (
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {row.name}
            {row.outcome === "new_item" && <Badge variant="secondary">{t("stockImport.newItem")}</Badge>}
            {row.outcome === "item" && row.noChange && <Badge variant="outline">{t("stockImport.noChange")}</Badge>}
          </span>
        )}
      </TableCell>
      <TableCell className="text-right align-top tabular-nums">{before}</TableCell>
      <TableCell className="text-right align-top font-medium tabular-nums">{after}</TableCell>
    </TableRow>
  );
}
