import type { AppSlug } from "@poc/chrome/apps";

import type { WorkforcePulse } from "../data/dashboard.server";
import type { NamedAccount } from "../data/sections.server";
import { formatCount } from "../lib/counted";
import { BriefingPanel } from "./briefing";
import { MaintenanceBadge } from "./maintenance-badge";
import { StartersAndLeavers } from "./workforce-changes";

export function WorkforceSnapshot({
  workforce: { workers, starters, leavers },
  scoped,
  withCountry = false,
  maintenance,
}: {
  workforce: WorkforcePulse;
  scoped: NamedAccount | null;
  withCountry?: boolean;
  maintenance: readonly AppSlug[];
}) {
  const aside = [
    workers.onLeave > 0 && `${formatCount(workers.onLeave)} On leave`,
    workers.inactive > 0 && `${formatCount(workers.inactive)} Inactive`,
  ].filter((each) => each !== false);
  return (
    <BriefingPanel
      title="Workforce snapshot"
      badge={<MaintenanceBadge app="worker" apps={maintenance} />}
      link={{
        ...(scoped
          ? { app: "account", to: `/accounts/${scoped.id}` }
          : { app: "worker", to: "/" }),
        label: "View Workers",
      }}
    >
      <p className="text-xs text-muted-foreground">
        <span className="text-2xl font-semibold text-foreground tabular-nums">
          {formatCount(workers.total)}
        </span>{" "}
        {[workers.total === 1 ? "Worker" : "Workers", ...aside].join(" · ")}
      </p>
      <StartersAndLeavers
        starters={starters}
        leavers={leavers}
        scoped={scoped !== null}
        withCountry={withCountry}
      />
    </BriefingPanel>
  );
}
