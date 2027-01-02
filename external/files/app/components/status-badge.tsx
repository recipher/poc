import { Badge } from "@poc/ui/components/badge";

import { type ShownStatus, shownStatuses } from "../lib/everything";
import { statusTone } from "../lib/status-tones";

export const StatusBadges = ({ shown }: { shown: readonly ShownStatus[] }) => (
  <span className="inline-flex flex-wrap gap-1">
    {shown.map((each) => (
      <Badge key={each} tone={statusTone(each, shown.includes("answered"))}>
        {shownStatuses[each]}
      </Badge>
    ))}
  </span>
);
