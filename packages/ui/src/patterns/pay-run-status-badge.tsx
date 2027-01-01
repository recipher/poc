import {
  StateBadge,
  type StateBadgeProps,
  type States,
} from "../lib/state-badge";

/** Each status the badge knows, which Track tests against its own list. */
const payRunStatusStates: States = {
  "not-started": { label: "Not started", tone: "neutral" },
  "in-progress": { label: "In progress", tone: "progress" },
  blocked: { label: "Blocked", tone: "critical" },
  completed: { label: "Completed", tone: "success" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

/**
 * A Pay run status, the same in every App, from the value Track's Events
 * carry. One it doesn't know, from a newer Track, is `neutral` and shown as it
 * came. Overdue isn't a status: it has a badge beside this one.
 */
function PayRunStatusBadge({
  status,
  ...props
}: StateBadgeProps & { status: string }) {
  return <StateBadge states={payRunStatusStates} state={status} {...props} />;
}

export { PayRunStatusBadge, payRunStatusStates };
