import { type ComponentProps, useEffect, useRef } from "react";
import { Alert } from "~/components/ui/alert";

/**
 * An `Alert` that answers a form's submit and sits above the form, far from its submit button. A refused submit keeps
 * the scroll where it was, so on a phone the answer would be out of sight: this scrolls it into view each time a new
 * answer (`answer`, the action's data) arrives.
 */
export function SubmitAlert({ answer, ...props }: ComponentProps<typeof Alert> & { answer: unknown }) {
  const ref = useRef<HTMLDivElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once per answer, not on every render.
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "center" });
  }, [answer]);
  return <Alert ref={ref} {...props} />;
}
