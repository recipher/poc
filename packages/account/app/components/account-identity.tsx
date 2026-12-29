import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { CountryAndRegion } from "@poc/ui/components/country-and-region";
import type { RecordIdentity } from "@poc/ui/components/record-header";
import { formatDate } from "@poc/ui/lib/date";

import type { Account } from "../data/accounts.server";
import { PlanBadge, StatusBadge } from "./badges";

export function accountIdentity(
  account: Account,
): Omit<RecordIdentity, "actions"> {
  return {
    title: account.name,
    badges: account.archived && <ArchivedBadge />,
    summary: (
      <>
        <span>Owned by {account.ownerEmail}</span>
        <PlanBadge plan={account.plan} />
        <StatusBadge status={account.status} />
      </>
    ),
    details: [
      {
        label: "Country",
        value: (
          <CountryAndRegion country={account.country} region={account.region} />
        ),
      },
      { label: "Seats", value: account.seats },
      { label: "Customer since", value: formatDate(account.customerSince) },
    ],
  };
}
