// What a section shows in place of its panels from Time, while there's
// nothing to put in them.
import type { TimePart } from "../lib/time-part";
import { MaintenanceNotice, WakingUp } from "./app-notice";
import { TryAgain } from "./try-again";

/** Why there's nothing from Time, with a retry where one may help. */
export function TimeNotice({
  part,
}: {
  part: Extract<TimePart<unknown>, { kind: "maintenance" | "failed" }>;
}) {
  if (part.kind === "maintenance") {
    return <MaintenanceNotice app="Time" {...part} />;
  }
  return (
    <div className="flex flex-col gap-2">
      <div role="alert" className="flex items-center gap-4">
        <p className="text-sm text-muted-foreground">
          Couldn’t load Time summary right now.
        </p>
        <TryAgain waiting={part.waiting} />
      </div>
      {part.slow && <WakingUp app="Time" />}
    </div>
  );
}
