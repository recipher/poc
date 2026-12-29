import { Button } from "@poc/ui/components/button";
import { cn } from "@poc/ui/lib/utils";

import type { LeaveWarning } from "./use-leave-warning";

/**
 * The bar at the foot of the window as a Policy is set up, its buttons
 * always in the same places: Review on the left, and on the right Back and
 * Next, with what's next beside them, where the review has what adds it.
 * Over it, what's wrong with the setting shown, or that leaving loses the
 * changes.
 */
export function SetupBar({
  changes,
  busy,
  refused,
  onLeaveAsItWas,
  warning,
  onReview,
  next,
  onNext,
  onBack,
  add,
}: {
  /** How many settings are changed. */
  changes: number;
  /** Whether the setting shown can't be left yet. */
  busy: boolean;
  /** Whether what was typed in it was refused. */
  refused: boolean;
  onLeaveAsItWas: () => void;
  warning: LeaveWarning;
  onReview: () => void;
  /** What Next goes to. */
  next: string | undefined;
  onNext: () => void;
  /** Nothing where there's nothing before. */
  onBack: (() => void) | undefined;
  /** On the review, what adds the Policy, in Next's place. */
  add: { label: string; disabled: boolean; onAdd: () => void } | undefined;
}) {
  const changesText = changes === 1 ? "1 change" : `${changes} changes`;
  return (
    <div className="sticky bottom-0 z-10 -mx-6 flex flex-col gap-2 border-t bg-background px-6 py-3">
      {warning.leaving ? (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm"
        >
          <span>
            Leave without adding this Policy? What you’ve set here will be lost.
          </span>
          <span className="flex gap-2">
            <Button
              autoFocus
              size="sm"
              variant="outline"
              onClick={warning.stay}
            >
              Stay
            </Button>
            <Button size="sm" variant="destructive" onClick={warning.leave}>
              Leave
            </Button>
          </span>
        </div>
      ) : (
        refused && (
          <p role="status" className="text-xs">
            Put right what’s marked, or{" "}
            <button
              type="button"
              className="underline underline-offset-2"
              onClick={onLeaveAsItWas}
            >
              leave it as it was
            </button>
          </p>
        )
      )}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {add ? (
          <span className="text-xs text-muted-foreground">{changesText}</span>
        ) : (
          <Button
            variant="outline"
            disabled={busy}
            onClick={onReview}
            className={cn(
              changes > 0 &&
                "border-green-600 text-green-800 hover:bg-green-50 hover:text-green-900 dark:border-green-400 dark:text-green-200 dark:hover:bg-green-950",
            )}
          >
            Review {changesText}
          </Button>
        )}
        {/* Beside the buttons where there's room, else over them. */}
        <span className="order-first w-full truncate text-right text-xs text-muted-foreground md:order-none md:mr-2 md:w-auto md:flex-1">
          {next && `Next: ${next}`}
        </span>
        <div className="ml-auto flex items-center gap-2">
          <Button
            variant="outline"
            className="w-16 md:w-20"
            disabled={!onBack || busy}
            onClick={onBack}
          >
            Back
          </Button>
          {add ? (
            <Button
              className="w-26 md:w-28"
              disabled={add.disabled}
              onClick={add.onAdd}
            >
              {add.label}
            </Button>
          ) : (
            <Button className="w-26 md:w-28" disabled={busy} onClick={onNext}>
              Next
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
