import { useTranslation } from "react-i18next";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "~/components/ui/table";
import { countParams } from "~/lib/format";
import type { StockImportResult } from "~/server/inventory/stock-import";
import { CodeCell, ReasonBadge } from "./preview-step";

/** What the import did: the counts, then the rows that were not applied. */
export function SummaryStep({ result }: { result: StockImportResult }) {
  const { t, i18n } = useTranslation();
  const counts = { changed: result.changed, created: result.created, notApplied: result.unmatched.length };
  const rows = result.unmatched.map((row, i) => ({ ...row, line: i + 1 }));

  return (
    <div className="flex min-h-0 flex-col gap-3">
      <p role="status" className="flex flex-wrap gap-x-3 tabular-nums">
        {(["changed", "created", "notApplied"] as const).map((name) => (
          <span key={name}>{t(`stockImport.summary.${name}`, countParams(counts[name], i18n.language))}</span>
        ))}
      </p>
      {rows.length > 0 && (
        <section
          // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region must be reachable from the keyboard
          tabIndex={0}
          aria-label={t("stockImport.notApplied")}
          className="min-h-0 overflow-y-auto rounded-md border focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("stockImport.columns.code")}</TableHead>
                <TableHead>{t("stockImport.columns.reason")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.line}>
                  <CodeCell row={row} />
                  <TableCell className="align-top whitespace-normal">
                    <ReasonBadge reason={row.reason} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </section>
      )}
    </div>
  );
}
