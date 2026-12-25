import type { AppSlug } from "@poc/chrome/apps";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { Flag } from "@poc/ui/components/flag";
import { WorkerStatusBadge } from "@poc/ui/components/worker-status-badge";
import { isCountry } from "@poc/ui/lib/countries";

import type { OwnWorker, Section } from "../data/sections.server";
import { MaintenanceBadge } from "./maintenance-badge";
import { HomeSection, QuickLink } from "./section";
import { Unavailable } from "./unavailable";

/**
 * The User's own work: who they are as a Worker, then `children`, the
 * section's panels. An Archived Worker gets only links: to their record, and
 * to their time off, for its history.
 */
export function MyWorkSection({
  worker,
  headed,
  maintenance,
  children,
}: {
  worker: NonNullable<Section<OwnWorker>>;
  /** Whether to show its heading. */
  headed: boolean;
  /** The Apps under Maintenance. */
  maintenance: readonly AppSlug[];
  children?: React.ReactNode;
}) {
  if (worker === "unavailable") {
    return (
      <HomeSection title="My work" headed={headed}>
        <Unavailable what="your Worker record" />
      </HomeSection>
    );
  }
  return (
    <HomeSection
      title="My work"
      headed={headed}
      bar={
        <div className="flex min-w-0 grow flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <Who worker={worker} />
          <span className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <MaintenanceBadge app="worker" apps={maintenance} />
            <QuickLink app="worker" to={`/workers/${worker.id}`}>
              My Worker record
            </QuickLink>
            {worker.archived && (
              <QuickLink app="time" to="/my-time-off">
                My time off
              </QuickLink>
            )}
          </span>
        </div>
      }
    >
      {!worker.archived && children}
    </HomeSection>
  );
}

function Who({
  worker: { name, status, accountName, country, archived },
}: {
  worker: OwnWorker;
}) {
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-2.5 text-sm">
      <span className="font-medium">{name}</span>
      {archived ? (
        <ArchivedBadge />
      ) : (
        <>
          {status && <WorkerStatusBadge status={status} />}
          {accountName !== undefined && (
            <span className="text-xs text-muted-foreground">
              {accountName ?? "Unallocated"}
            </span>
          )}
          {country && isCountry(country) && (
            <Flag country={country} className="h-3.5 w-5 rounded-[2px]" />
          )}
        </>
      )}
    </span>
  );
}
