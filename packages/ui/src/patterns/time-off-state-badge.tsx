import {
  StateBadge,
  type StateBadgeProps,
  type States,
} from "../lib/state-badge";

/** Each state the badge knows, which Time tests against its own list. */
const timeOffStates: States = {
  requested: { label: "Requested", tone: "progress" },
  approved: { label: "Approved", tone: "success" },
  // Nobody decides it, so it's a standing fact, not a good result.
  recorded: { label: "Recorded", tone: "neutral" },
  declined: { label: "Declined", tone: "critical" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

/**
 * The state of a piece of time off, the same in every App, from Time's own
 * value. One it doesn't know, from a newer Time, is `neutral` and shown as it
 * came.
 */
function TimeOffStateBadge({
  state,
  ...props
}: StateBadgeProps & { state: string }) {
  return <StateBadge states={timeOffStates} state={state} {...props} />;
}

export { TimeOffStateBadge, timeOffStates };
