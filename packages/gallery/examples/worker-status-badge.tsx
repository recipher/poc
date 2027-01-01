import { WorkerStatusBadge } from "@poc/ui/patterns/worker-status-badge";

/** Every status, then one that a newer Worker App might send. */
export function Statuses() {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <WorkerStatusBadge status="Active" />
      <WorkerStatusBadge status="On leave" />
      <WorkerStatusBadge status="Inactive" />
      <WorkerStatusBadge status="Seconded" />
    </div>
  );
}
