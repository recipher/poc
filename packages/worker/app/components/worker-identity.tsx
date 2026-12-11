import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { CountryAndRegion } from "@poc/ui/components/country-and-region";
import type { RecordIdentity } from "@poc/ui/components/record-header";
import { WorkerStatusBadge } from "@poc/ui/components/worker-status-badge";
import { formatDate } from "@poc/ui/lib/date";

import type { WorkerWithAccount } from "../data/workers.server";
import { WorkerAccount } from "./worker-account";

/**
 * The Worker as its page shows it, beside the list (`RecordHeader`) or
 * alone (`RecordProfile`): everything but the actions, which the page adds.
 * Its Account links to Account only when `accountViewable`.
 */
export function workerIdentity(
  worker: WorkerWithAccount,
  accountViewable: boolean,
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
            <WorkerAccount
              accountId={worker.accountId}
              account={worker.account}
              linked={accountViewable}
            />
          </span>
        ) : (
          // Only here: elsewhere, such as the Changes tab, it's "None".
          <span>Not allocated</span>
        )}
      </>
    ),
    details: [
      { label: "Location", value: worker.location },
      {
        // Not "Location", as Account's is: that's the Worker's own field.
        label: "Country",
        value: (
          <CountryAndRegion country={worker.country} region={worker.region} />
        ),
      },
      {
        label: "Email",
        value: (
          <a href={`mailto:${worker.email}`} className="underline">
            {worker.email}
          </a>
        ),
      },
      { label: "Started", value: formatDate(worker.startDate) },
    ],
  };
}
