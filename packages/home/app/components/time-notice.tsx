import type { TimePart } from "../lib/time-part";
import { MaintenanceNotice, WakingUp } from "./app-notice";
import { Unavailable } from "./unavailable";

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
      <Unavailable what="Time’s summary" waiting={part.waiting} />
      {part.slow && <WakingUp app="Time" />}
    </div>
  );
}
