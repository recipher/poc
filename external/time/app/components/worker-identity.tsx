import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { CountryAndRegion } from "@poc/ui/components/country-and-region";
import type { RecordIdentity } from "@poc/ui/components/record-header";
import { WorkerStatusBadge } from "@poc/ui/components/worker-status-badge";
import { formatDate } from "@poc/ui/lib/date";

import type { FoundWorker } from "../data/workers.server";
import { WorkerAccount } from "./worker-account";
import { WorkerLegalEntity } from "./worker-legal-entity";

/** Which of the header's links the User may follow, from the page's BatchCheck. */
export interface WorkerLinks {
  /** The Account, into Account. */
  account: boolean;
  /** Their Pay group's Legal Entity, into Entities. */
  legalEntity: boolean;
}

/**
 * The Worker as their page in Team shows them (`RecordHeader`): the name,
 * role, status, Account, Country, when they started and, once they have a
 * Leaving date, when they leave, read-only, as Worker's header shows them,
 * then their Pay group's Legal Entity. The Account links to Account, and the
 * Legal Entity to Entities, only where `links` allows; otherwise each name
 * shows as text. The page adds Open in Worker.
 */
export function workerIdentity(
  worker: FoundWorker,
  links: WorkerLinks,
): Omit<RecordIdentity, "actions"> {
  return {
    title: worker.name,
    badges: worker.archived && <ArchivedBadge />,
    summary: (
      <>
        <span>{worker.role}</span>
        <WorkerStatusBadge status={worker.status} />
        {worker.accountId ? (
          <span className="text-foreground">
            <WorkerAccount worker={worker} linked={links.account} />
          </span>
        ) : (
          <span>Not allocated</span>
        )}
      </>
    ),
    details: [
      {
        label: "Country",
        value: (
          <CountryAndRegion country={worker.country} region={worker.region} />
        ),
      },
      { label: "Started", value: formatDate(worker.startDate) },
      ...(worker.leavingDate
        ? [{ label: "Leaving", value: formatDate(worker.leavingDate) }]
        : []),
      {
        label: "Legal entity",
        value: <WorkerLegalEntity worker={worker} linked={links.legalEntity} />,
      },
    ],
  };
}
