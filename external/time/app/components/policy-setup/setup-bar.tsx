import { Button } from "@poc/ui/components/button";
import { focusIsNowhere } from "@poc/ui/lib/focus";
import { useEffect, useRef } from "react";

export function SetupBar({
  changes,
  busy,
  refused,
  onLeaveAsItWas,
  onReview,
  next,
  onNext,
  onBack,
  add,
}: {
  changes: number;
  busy: boolean;
  refused: boolean;
  onLeaveAsItWas: () => void;
  onReview: () => void;
  next: string | undefined;
  onNext: () => void;
  onBack: (() => void) | undefined;
  /** On the review, what adds the Policy, in Next's place. */
  add: { label: string; disabled: boolean; onAdd: () => void } | undefined;
}) {
  const changesText = changes === 1 ? "1 change" : `${changes} changes`;
  // A button disabled while it's busy lets go of focus: it's given back, unless
  // that took focus elsewhere, such as to what's wrong.
  const pressed = useRef<HTMLElement>(undefined);
  useEffect(() => {
    if (!focusIsNowhere()) {
      if (document.activeElement !== pressed.current) {
        pressed.current = undefined;
      }
    } else if (!pressed.current?.matches(":disabled")) {
      pressed.current?.focus({ preventScroll: true });
    }
  });
  return (
    <div
      onFocus={({ target }) => {
        pressed.current = target;
      }}
      onBlur={({ target }) => {
        if (!target.matches(":disabled")) pressed.current = undefined;
      }}
      className="sticky bottom-0 z-10 -mx-6 flex flex-col gap-2 border-t bg-background px-6 py-3"
    >
      {refused && (
        <p role="status" className="text-xs">
          Put right what’s marked, or{" "}
          <button
            type="button"
            className="cursor-pointer rounded-sm underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-ring"
            onClick={onLeaveAsItWas}
          >
            leave it as it was
          </button>
        </p>
      )}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {add ? (
          <span className="text-xs text-muted-foreground">{changesText}</span>
        ) : (
          <Button variant="outline" disabled={busy} onClick={onReview}>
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
