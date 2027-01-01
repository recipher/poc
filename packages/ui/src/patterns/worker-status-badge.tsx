import {
  StateBadge,
  type StateBadgeProps,
  type States,
} from "../lib/state-badge";

/** Each status the badge knows, which Worker tests against its own list. */
const workerStatusStates: States = {
  Active: { label: "Active", tone: "neutral" },
  "On leave": { label: "On leave", tone: "progress" },
  Inactive: { label: "Inactive", tone: "neutral" },
};

/**
 * A Worker's status, the same in every App. One it doesn't know, from a newer
 * Worker App, is `neutral` and shown as it came. That a Worker is Archived isn't a
 * status: put an `ArchivedBadge` beside it.
 */
function WorkerStatusBadge({
  status,
  ...props
}: StateBadgeProps & { status: string }) {
  return <StateBadge states={workerStatusStates} state={status} {...props} />;
}

export { WorkerStatusBadge, workerStatusStates };
