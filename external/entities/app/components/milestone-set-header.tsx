import { ArchivedBadge } from "@poc/ui/patterns/archived-badge";
import { Badge } from "@poc/ui/components/badge";
import type { Detail } from "@poc/ui/components/detail-list";
import { RecordHeader } from "@poc/ui/patterns/record-header";

import {
  milestoneSetKindNames,
  milestoneSetPoolNames,
  poolOf,
  type MilestoneSet,
} from "../lib/milestone-sets";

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
  details: Detail[];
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
