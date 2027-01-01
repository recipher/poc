import { cn } from "cn";
import * as React from "react";

import { isNoticed, useLoadingStage } from "../lib/loading-stage";

/**
 * Around what's replaced once something else has loaded, such as an App's page
 * while its next Section loads. What's there dims and stays usable. Nothing shows
 * for the first 0.2 seconds, and a line says so after 5. A screen reader hears
 * "Loading Workers…" after 1 second and then the result, or nothing if it was fast.
 *
 * A `ListAndDetail` has this for its rows: give it `loading`. In a React Router App,
 * `useSections` in `@poc/chrome/use-sections` says when a Section is loading. Leave
 * out a refresh in the background and a record opening, which dim nothing. For a
 * button that waits, use a `Spinner`.
 */
function WhileLoading({
  loading,
  label,
  result,
  placeholder,
  className,
  children,
}: {
  loading: boolean;
  /** What's loading, as in "Loading Workers…". Needed only while it is. */
  label: string | undefined;
  /** What a screen reader hears at the end, given what's now drawn. */
  result?: (drawn: HTMLElement) => string;
  /** Shown in place of `children` where there's nothing old: `Skeleton`s. */
  placeholder?: React.ReactNode;
  /** Of the element around `children`. */
  className?: string;
  children?: React.ReactNode;
}) {
  const stage = useLoadingStage(loading);
  const spoken = stage === "spoken" || stage === "slow";
  const drawn = React.useRef<HTMLDivElement>(null);
  const [heard, setHeard] = React.useState("");
  const [ended, setEnded] = React.useState<string>();

  // What was said stays until the next load begins, for a reader to go back to.
  if (spoken && ended !== label) setEnded(label);
  if (loading && !spoken && (heard || ended)) {
    setHeard("");
    setEnded(undefined);
  }

  const say = React.useEffectEvent((label: string) =>
    setHeard(result ? result(drawn.current!) : `${label} loaded`),
  );
  React.useEffect(() => {
    if (!loading && ended) say(ended);
  }, [loading, ended]);

  return (
    <>
      <p role="status" className="sr-only">
        {spoken ? `Loading ${label}…` : heard}
      </p>
      {stage === "slow" && (
        <p className="border-b px-6 py-2 text-xs text-muted-foreground">
          This is taking longer than usual…
        </p>
      )}
      <div
        ref={drawn}
        data-dimmed={(!placeholder && isNoticed(stage)) || undefined}
        className={cn(
          "transition-opacity duration-150 data-dimmed:opacity-45",
          className,
        )}
      >
        {placeholder ? isNoticed(stage) && placeholder : children}
      </div>
    </>
  );
}

export { WhileLoading };
