import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import type { RecordIdentity } from "@poc/ui/components/record-header";
import { formatDate } from "@poc/ui/lib/date";

import type { Account } from "../data/accounts.server";
import { PlanBadge, StatusBadge } from "./badges";
// PROTOTYPE: the region prototype's displays.
import { locationIdentity } from "./prototype-region/location-display";
import type { Variant } from "./prototype-region/store";

/**
 * The Account as its page shows it, beside the list (`RecordHeader`) or
 * alone (`RecordProfile`): everything but the actions, which the page adds.
 */
export function accountIdentity(
  account: Account,
  // PROTOTYPE: which display, and the Account's made-up region.
  variant: Variant = "A",
  region = "",
): Omit<RecordIdentity, "actions"> {
  const location = locationIdentity(variant, account.country, region);
  return {
    title: account.name,
    badges: account.archived && <ArchivedBadge />,
    summary: (
      <>
        <span>Owned by {account.ownerEmail}</span>
        {location.summary}
        <PlanBadge plan={account.plan} />
        <StatusBadge status={account.status} />
      </>
    ),
    details: [
      ...location.details,
      { label: "Seats", value: account.seats },
      { label: "Customer since", value: formatDate(account.customerSince) },
    ],
  };
}
