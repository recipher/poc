import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { CountryAndRegion } from "@poc/ui/components/country-and-region";
import type { RecordIdentity } from "@poc/ui/components/record-header";
import { WorkerStatusBadge } from "@poc/ui/components/worker-status-badge";
import { formatDate } from "@poc/ui/lib/date";

import type { FoundWorker } from "../data/workers.server";
import { WorkerAccount } from "./worker-account";
import { WorkerLegalEntity } from "./worker-legal-entity";

export interface WorkerLinks {
  account: boolean;
  legalEntity: boolean;
}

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
        label: "Legal Entity",
        value: <WorkerLegalEntity worker={worker} linked={links.legalEntity} />,
      },
    ],
  };
}
