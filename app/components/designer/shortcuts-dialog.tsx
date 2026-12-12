import { Fragment } from "react";
import { useTranslation } from "react-i18next";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "~/components/ui/dialog";
import { GRID_KEY, RULER_KEY } from "~/lib/designer/view-prefs";
import { cn } from "~/lib/utils";
import { TOOLS } from "./tool-bar";

/** The modifier as one chip, the same on every platform (plan §3.15.6: no platform detection). */
const MOD = "Ctrl / ⌘";

/** A key name, styled as a key cap. */
export function Kbd({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <kbd
      data-slot="kbd"
      className={cn(
        "inline-flex h-6 min-w-6 items-center justify-center rounded-md border border-b-2 bg-muted px-1.5 font-sans text-xs font-medium whitespace-nowrap text-foreground tabular-nums",
        className,
      )}
    >
      {children}
    </kbd>
  );
}

/** One way to press a shortcut: keys pressed together. A row may offer several (shown with "or"). */
type Combo = readonly string[];
type Row = { action: string; combos: readonly Combo[] };

/** A row's key combinations: keys joined with "+", alternatives with "or". */
function Keys({ combos }: { combos: readonly Combo[] }) {
  const { t } = useTranslation();
  return (
    <span className="flex flex-wrap items-center justify-end gap-x-1.5 gap-y-1">
      {combos.map((combo, c) => (
        <Fragment key={c}>
          {c > 0 && <span className="text-xs text-muted-foreground">{t("designs.editor.shortcuts.or")}</span>}
          <span className="inline-flex items-center gap-0.5">
            {combo.map((k, i) => (
              <Fragment key={i}>
                {i > 0 && (
                  <span aria-hidden className="px-0.5 text-xs text-muted-foreground">
                    +
                  </span>
                )}
                <Kbd>{k}</Kbd>
              </Fragment>
            ))}
          </span>
        </Fragment>
      ))}
    </span>
  );
}

function Group({ title, hint, rows }: { title: string; hint?: string; rows: Row[] }) {
  return (
    <section className="flex flex-col gap-2">
      <div className="flex flex-col gap-0.5">
        <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{title}</h3>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      <dl className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 divide-y">
        {rows.map((row) => (
          <div key={row.action} className="col-span-2 grid grid-cols-subgrid items-center py-1.5">
            <dt className="min-w-0 text-sm">{row.action}</dt>
            <dd>
              <Keys combos={row.combos} />
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/**
 * "Keyboard shortcuts" (plan §3.15.6, opened with `?`, from the top bar at lg and up, and from the "⋯" menu
 * below lg). Lists every shortcut in the table, in the user's language; the tool keys come from `TOOLS`, the
 * same list the tool bar shows in its tooltips. Ends with a hint for screen-reader users, because the grid frame
 * stays `role="region"` until R23 passes on a real screen reader.
 */
export function ShortcutsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { t } = useTranslation();
  const k = (key: string) => t(`designs.editor.shortcuts.${key}` as "designs.editor.shortcuts.undo");

  const tools: Row[] = TOOLS.flatMap((s) => (s.key ? [{ action: t(`designs.editor.tools.${s.id}`), combos: [[s.key]] }] : []));
  const view: Row[] = [
    { action: k("prevNextColor"), combos: [["["], ["]"]] },
    { action: k("zoom"), combos: [["+"], ["−"]] },
    { action: k("toggleRuler"), combos: [[RULER_KEY.toUpperCase()]] },
    { action: k("toggleGrid"), combos: [[GRID_KEY.toUpperCase()]] },
  ];
  const edit: Row[] = [
    { action: k("undo"), combos: [[MOD, "Z"]] },
    {
      action: k("redo"),
      combos: [
        [MOD, "Shift", "Z"],
        ["Ctrl", "Y"],
      ],
    },
    { action: k("cut"), combos: [[MOD, "X"]] },
    { action: k("copy"), combos: [[MOD, "C"]] },
    { action: k("paste"), combos: [[MOD, "V"]] },
    { action: k("addToSelection"), combos: [["Shift", k("keys.click")]] },
    { action: k("subtractFromSelection"), combos: [["Alt / ⌥", k("keys.click")]] },
    { action: k("moveSelection"), combos: [[t("designs.editor.shortcuts.keys.arrows")]] },
    { action: k("clearSelection"), combos: [[t("designs.editor.shortcuts.keys.esc")]] },
    { action: k("help"), combos: [["?"]] },
  ];
  const grid: Row[] = [
    { action: k("moveCursor"), combos: [[t("designs.editor.shortcuts.keys.arrows")]] },
    { action: k("paintCursor"), combos: [[t("designs.editor.shortcuts.keys.space")]] },
    { action: k("scroll"), combos: [["Page Up"], ["Page Down"], ["Home"], ["End"]] },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[min(44rem,calc(100svh-2rem))] flex-col gap-4 sm:max-w-xl">
        <DialogHeader className="pr-8">
          <DialogTitle>{t("designs.editor.shortcuts.title")}</DialogTitle>
          <DialogDescription>{k("description")}</DialogDescription>
        </DialogHeader>
        <div className="-mx-4 flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-4 pb-1">
          <div className="grid gap-6 sm:grid-cols-2">
            <Group title={k("groupTools")} rows={tools} />
            <div className="flex flex-col gap-6">
              <Group title={k("groupView")} rows={view} />
              <Group title={k("groupEdit")} rows={edit} />
            </div>
          </div>
          <Group title={k("groupGrid")} hint={k("gridHint")} rows={grid} />
          <p className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">{t("designs.editor.shortcuts.screenReaderHint")}</p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
