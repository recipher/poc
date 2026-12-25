// What a section shows in place of its panels from Time, while there's
// nothing to put in them.
import { WrenchScrewdriverIcon } from "@heroicons/react/16/solid";
import { Alert, AlertDescription } from "@poc/ui/components/alert";
import { Button } from "@poc/ui/components/button";
import { Skeleton } from "@poc/ui/components/skeleton";
import { useRevalidator } from "react-router";

import type { TimePart } from "../lib/time-part";

/** Why there's nothing from Time, with a retry where one may help. */
export function TimeNotice({
  part,
}: {
  part: Extract<TimePart<unknown>, { kind: "maintenance" | "failed" }>;
}) {
  const revalidator = useRevalidator();
  if (part.kind === "maintenance") {
    return (
      <div className="flex items-start gap-2.5 self-start text-sm">
        <WrenchScrewdriverIcon
          aria-hidden
          className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400"
        />
        <div className="flex min-w-0 flex-col gap-1">
          <p className="font-medium">Time is under maintenance</p>
          {part.message && (
            <p className="text-muted-foreground">{part.message}</p>
          )}
          {part.until && <Until time={part.until} />}
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      {/* The button beside the text, or below it where there's no room. */}
      <Alert className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <AlertDescription>
          Couldn’t load Time summary right now.
        </AlertDescription>
        <Button
          size="sm"
          variant="outline"
          disabled={part.waiting || revalidator.state === "loading"}
          onClick={() => void revalidator.revalidate()}
        >
          Try again
        </Button>
      </Alert>
      {part.slow && <WakingUp />}
    </div>
  );
}

/** When it's expected to end, on the browser's own clock, where it renders. */
function Until({ time }: { time: string }) {
  const date = new Date(time);
  if (Number.isNaN(date.getTime())) return null;
  return (
    <p className="text-xs text-muted-foreground">
      Expected back{" "}
      <time dateTime={time}>
        {date.toLocaleString(undefined, {
          weekday: "short",
          day: "numeric",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        })}
      </time>
    </p>
  );
}

/** A panel's `lines` while they load. */
export function LoadingLines({ lines = 2 }: { lines?: number }) {
  return (
    <div className="flex flex-col gap-3 py-1">
      <span className="sr-only">Loading…</span>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} className={i % 2 === 0 ? "h-4 w-4/5" : "h-4 w-1/2"} />
      ))}
    </div>
  );
}

/** Why an answer is taking so long: Time's database was paused (ADR 0011). */
export function WakingUp() {
  return (
    <p role="status" className="text-xs text-muted-foreground">
      Taking a moment to wake up Time…
    </p>
  );
}
