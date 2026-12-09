import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { CountryWithFlag } from "@poc/ui/components/country-with-flag";
import type { RecordIdentity } from "@poc/ui/components/record-header";
import { formatDate } from "@poc/ui/lib/date";

import type { Account } from "../data/accounts.server";
import { PlanBadge, StatusBadge } from "./badges";

/**
 * The Account as its page shows it, beside the list (`RecordHeader`) or
 * alone (`RecordProfile`): everything but the actions, which the page adds.
 */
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
        value: <CountryWithFlag country={account.country} />,
      },
      { label: "Seats", value: account.seats },
      { label: "Customer since", value: formatDate(account.customerSince) },
    ],
  };
}
