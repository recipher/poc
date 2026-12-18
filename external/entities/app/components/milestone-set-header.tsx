import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { Badge } from "@poc/ui/components/badge";
import {
  RecordHeader,
  type RecordDetail,
} from "@poc/ui/components/record-header";

import {
  milestoneSetKindNames,
  milestoneSetPoolNames,
  poolOf,
  type MilestoneSet,
} from "../lib/milestone-sets";

/**
 * A Milestone set's header, on its page and on a version's: its name, its
 * Default and Archived badges and any `badges` after them, its `actions`,
 * and its Pay frequency, Off-cycle for an Off-cycle milestone set, and
 * kind before any other `details`.
 */
export function MilestoneSetHeader({
  milestoneSet,
  badges,
  actions,
  details,
  back,
}: {
  milestoneSet: Omit<MilestoneSet, "id" | "latestVersion">;
  badges?: React.ReactNode;
  actions?: React.ReactNode;
  details: RecordDetail[];
  back?: React.ReactNode;
}) {
  return (
    <RecordHeader
      back={back}
      title={milestoneSet.name}
      badges={
        <>
          {milestoneSet.isDefault && <Badge variant="secondary">Default</Badge>}
          {milestoneSet.archived && <ArchivedBadge />}
          {badges}
        </>
      }
      actions={actions}
      details={[
        {
          label: "Pay frequency",
          value: milestoneSetPoolNames[poolOf(milestoneSet.frequency)],
        },
        { label: "Kind", value: milestoneSetKindNames[milestoneSet.kind] },
        ...details,
      ]}
    />
  );
}
