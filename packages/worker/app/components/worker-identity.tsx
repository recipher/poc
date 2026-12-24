import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { CountryAndRegion } from "@poc/ui/components/country-and-region";
import type { RecordIdentity } from "@poc/ui/components/record-header";
import { WorkerStatusBadge } from "@poc/ui/components/worker-status-badge";
import { formatDate } from "@poc/ui/lib/date";

import type { FoundWorker } from "../data/workers.server";
import { WorkerAccount } from "./worker-account";
import { WorkerMisassigned, WorkerPayGroup } from "./worker-pay-group";

/**
 * The Worker as its page shows it, beside the list (`RecordHeader`) or
 * alone (`RecordProfile`): everything but the actions, which the page adds.
 * Its Account links to Account only when `accountViewable`, and its Pay
 * group and Legal Entity to Entities only when `payGroupViewable`. Only an
 * `administrator` is warned that it's Misassigned.
 */
export function workerIdentity(
  worker: FoundWorker,
  {
    accountViewable,
    payGroupViewable,
    administrator,
  }: {
    accountViewable: boolean;
    payGroupViewable: boolean;
    administrator: boolean;
  },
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
      ...(worker.serviceDate
        ? [{ label: "Service date", value: formatDate(worker.serviceDate) }]
        : []),
      ...(worker.leavingDate
        ? [{ label: "Leaving", value: formatDate(worker.leavingDate) }]
        : []),
      {
        label: "Pay group",
        value: (
          <div className="flex flex-col gap-1">
            <WorkerPayGroup
              payGroupId={worker.payGroupId}
              payGroup={payGroupNamed(worker.payGroup)}
              linked={payGroupViewable}
              eor={worker.employerOfRecord !== null}
            />
            {administrator && worker.misassigned.length > 0 && (
              <WorkerMisassigned
                reasons={worker.misassigned}
                country={worker.payGroup?.legalEntity?.country}
              />
            )}
          </div>
        ),
      },
    ],
  };
}

/** A Worker's Pay group from the Copies, as `WorkerPayGroup` names it. */
function payGroupNamed(payGroup: FoundWorker["payGroup"]) {
  if (!payGroup) return null;
  const { legalEntity } = payGroup;
  return {
    ...payGroup,
    legalName: legalEntity?.legalName ?? null,
    archived: payGroup.archived || legalEntity?.archived === true,
  };
}
