import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { CountryAndRegion } from "@poc/ui/components/country-and-region";
import type { RecordIdentity } from "@poc/ui/components/record-header";
import { WorkerStatusBadge } from "@poc/ui/components/worker-status-badge";

import type { FoundWorker } from "../data/workers.server";
import { WorkerAccount } from "./worker-account";
import { WorkerPayGroup } from "./worker-pay-group";

/** Which of the header's links the User may follow, from the page's BatchCheck. */
export interface WorkerLinks {
  /** The Account, into Account. */
  account: boolean;
  /** The Pay group and its Legal Entity, into Entities. */
  payGroup: boolean;
}

/**
 * The Worker as their page shows them, beside the list (`RecordHeader`) or
 * alone (`RecordProfile`): Worker's identity block, read-only, with no
 * Email, Location, Started date or Misassigned warning. The Account links
 * to Account, and the Pay group to Entities, only where `links` allows;
 * otherwise their names show as text. The page adds Open in Worker.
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
      {
        label: "Pay group",
        value: <WorkerPayGroup worker={worker} linked={links.payGroup} />,
      },
    ],
  };
}
