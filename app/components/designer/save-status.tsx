import { CheckIcon, CloudOffIcon, RefreshCwIcon, TriangleAlertIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "~/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";
import { Spinner } from "~/components/ui/spinner";
import { cn } from "~/lib/utils";
import type { SaveStatus } from "./types";

const TEXT: Record<SaveStatus, "saved" | "saving" | "unsaved" | "offline" | "error" | "conflict"> = {
  saved: "saved",
  saving: "saving",
  pending: "unsaved",
  offline: "offline",
  error: "error",
  conflict: "conflict",
};

/**
 * Autosave status for the top bar (plan §3.12). Text only, never a blocker: painting goes on while it saves.
 * On a phone the text is hidden for the calm states (saved, saving, unsaved); the problem states keep it.
 */
export function SaveStatusIndicator({ status, className }: { status: SaveStatus; className?: string }) {
  const { t } = useTranslation();
  const text = t(`designs.save.${TEXT[status]}`);
  const problem = status === "offline" || status === "error" || status === "conflict";
  return (
    <span
      role="status"
      aria-live="polite"
      title={text}
      className={cn(
        "flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground",
        (status === "error" || status === "conflict") && "text-destructive",
        status === "offline" && "text-amber-700 dark:text-amber-400",
        className,
      )}
    >
      {status === "saved" && <CheckIcon className="size-3.5 shrink-0" />}
      {status === "saving" && <Spinner className="size-3.5 shrink-0" />}
      {status === "pending" && <span className="mx-1 size-1.5 shrink-0 rounded-full bg-current" />}
      {status === "offline" && <CloudOffIcon className="size-3.5 shrink-0" />}
      {(status === "error" || status === "conflict") && <TriangleAlertIcon className="size-3.5 shrink-0" />}
      <span className={cn("truncate", !problem && "sr-only sm:not-sr-only")}>{text}</span>
    </span>
  );
}

/** Shown over the canvas when a save returned 409. Autosave stays paused until the user picks one. */
export function ConflictBanner({ onReload, onKeepMine, busy }: { onReload: () => void; onKeepMine: () => void; busy?: boolean }) {
  const { t } = useTranslation();
  return (
    <Alert variant="destructive" className="bg-card shadow-md">
      <TriangleAlertIcon />
      <AlertTitle>{t("designs.save.conflictTitle")}</AlertTitle>
      <AlertDescription>{t("designs.save.conflictDescription")}</AlertDescription>
      <AlertAction className="static col-span-full mt-2 flex flex-wrap gap-2 sm:col-start-2">
        <Button size="sm" variant="outline" className="tap-target" onClick={onReload} disabled={busy}>
          <RefreshCwIcon data-icon="inline-start" />
          {t("designs.save.reload")}
        </Button>
        <Button size="sm" className="tap-target" onClick={onKeepMine} disabled={busy}>
          {busy && <Spinner data-icon="inline-start" />}
          {t("designs.save.keepMine")}
        </Button>
      </AlertAction>
    </Alert>
  );
}

/** Asked only when the save before leaving failed (plan §3.8). */
export function LeaveDialog({ open, onStay, onLeave }: { open: boolean; onStay: () => void; onLeave: () => void }) {
  const { t } = useTranslation();
  return (
    <AlertDialog open={open} onOpenChange={(o) => !o && onStay()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("designs.save.leaveTitle")}</AlertDialogTitle>
          <AlertDialogDescription>{t("designs.save.leaveDescription")}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="tap-target">{t("designs.save.stay")}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" className="tap-target" onClick={onLeave}>
            {t("designs.save.leave")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
