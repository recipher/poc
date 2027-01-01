import { TimeOffStateBadge } from "@poc/ui/patterns/time-off-state-badge";

/** Every state, then one that a newer Time might send. */
export function States() {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <TimeOffStateBadge state="requested" />
      <TimeOffStateBadge state="approved" />
      <TimeOffStateBadge state="recorded" />
      <TimeOffStateBadge state="declined" />
      <TimeOffStateBadge state="cancelled" />
      <TimeOffStateBadge state="on-hold" />
    </div>
  );
}
