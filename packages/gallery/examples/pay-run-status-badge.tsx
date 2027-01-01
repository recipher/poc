import { PayRunStatusBadge } from "@poc/ui/patterns/pay-run-status-badge";

/** Every status, then one that a newer Track might send. */
export function Statuses() {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <PayRunStatusBadge status="not-started" />
      <PayRunStatusBadge status="in-progress" />
      <PayRunStatusBadge status="blocked" />
      <PayRunStatusBadge status="completed" />
      <PayRunStatusBadge status="cancelled" />
      <PayRunStatusBadge status="on-hold" />
    </div>
  );
}
