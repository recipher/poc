import { Alert, AlertDescription, AlertTitle } from "@poc/ui/components/alert";
import { Moment } from "@poc/ui/components/moment";
import { Skeleton } from "@poc/ui/components/skeleton";

export function MaintenanceNotice({
  app,
  message,
  until,
}: {
  app: string;
  message?: string;
  until?: string;
}) {
  const back = until && !Number.isNaN(Date.parse(until)) && until;
  return (
    <Alert role="note" tone="warning">
      <AlertTitle>{app} is under Maintenance</AlertTitle>
      {(message || back) && (
        <AlertDescription>
          {message && <div>{message}</div>}
          {back && (
            <div>
              Expected back <Moment at={back} />
            </div>
          )}
        </AlertDescription>
      )}
    </Alert>
  );
}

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
