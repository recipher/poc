import type { AppSlug } from "@poc/chrome/apps";
import { ShellLink } from "@poc/frame/react-router";
import { Badge } from "@poc/ui/components/badge";
import { CountryWithFlag } from "@poc/ui/components/country-with-flag";
import { isCountry } from "@poc/ui/lib/countries";
import { formatDate } from "@poc/ui/lib/date";

import type { WorkforceChange } from "../data/workforce.server";
import { BriefingPanel, PanelHeading } from "./briefing";
import { MaintenanceBadge } from "./maintenance-badge";

export function WorkforceChanges({
  starters,
  leavers,
  maintenance,
}: {
  starters: readonly WorkforceChange[];
  leavers: readonly WorkforceChange[];
  maintenance: readonly AppSlug[];
}) {
  return (
    <BriefingPanel
      title="Workforce changes"
      detail="Next 30 days"
      badge={<MaintenanceBadge app="worker" apps={maintenance} />}
      link={{ app: "worker", to: "/", label: "View Workers" }}
    >
      <StartersAndLeavers starters={starters} leavers={leavers} />
    </BriefingPanel>
  );
}

export function StartersAndLeavers({
  starters,
  leavers,
  scoped = false,
  withCountry = false,
}: {
  starters: readonly WorkforceChange[];
  leavers: readonly WorkforceChange[];
  scoped?: boolean;
  withCountry?: boolean;
}) {
  if (starters.length === 0 && leavers.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No upcoming starters or leavers in the next 30 days.
      </p>
    );
  }
  const says = { scoped, withCountry };
  return (
    <div className="flex flex-col gap-5">
      <Changes title="Upcoming starters" changes={starters} {...says} />
      <Changes title="Upcoming leavers" changes={leavers} {...says} />
    </div>
  );
}

function Changes({
  title,
  changes,
  scoped,
  withCountry,
}: {
  title: string;
  changes: readonly WorkforceChange[];
  scoped: boolean;
  withCountry: boolean;
}) {
  if (changes.length === 0) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <PanelHeading
        sub
        className="text-xs font-medium tracking-wider text-muted-foreground uppercase"
      >
        {title}
      </PanelHeading>
      <ul aria-label={title} className="divide-y divide-border/70">
        {changes.map(({ id, name, date, accountName, country }) => (
          <li key={id}>
            <ShellLink
              app="worker"
              to={`/workers/${id}`}
              className="-mx-2 flex items-center justify-between gap-2 rounded-md px-2 py-2 text-sm outline-none hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <span className="flex min-w-0 flex-wrap items-center gap-2">
                <span className="font-medium">{name}</span>
                {!scoped && (
                  <Badge
                    variant={accountName === null ? "secondary" : "outline"}
                  >
                    {accountName ?? "Unallocated"}
                  </Badge>
                )}
                {withCountry && country && isCountry(country) && (
                  <span className="text-xs text-muted-foreground">
                    <CountryWithFlag country={country} />
                  </span>
                )}
              </span>
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                {formatDate(date)}
              </span>
            </ShellLink>
          </li>
        ))}
      </ul>
    </div>
  );
}
