// What Home says of an App whose answer is late or that's shut.
import { WrenchScrewdriverIcon } from "@heroicons/react/16/solid";
import { Skeleton } from "@poc/ui/components/skeleton";

/** That `app`, by its name, is shut, with what the operator said, if anything. */
export function MaintenanceNotice({
  app,
  message,
  until,
}: {
  app: string;
  message?: string;
  until?: string;
}) {
  return (
    <div className="flex items-start gap-2.5 self-start text-sm">
      <WrenchScrewdriverIcon
        aria-hidden
        className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400"
      />
      <div className="flex min-w-0 flex-col gap-1">
        <p className="font-medium">{app} is under maintenance</p>
        {message && <p className="text-muted-foreground">{message}</p>}
        {until && <Until time={until} />}
      </div>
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

/** Why an answer is taking so long: its database was paused (ADR 0011). */
export function WakingUp({ app }: { app: string }) {
  return (
    <p role="status" className="text-xs text-muted-foreground">
      Taking a moment to wake up {app}…
    </p>
  );
}
