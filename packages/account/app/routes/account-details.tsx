import { CountryWithFlag } from "@poc/ui/components/country-with-flag";
import { formatDate } from "@poc/ui/lib/date";
import { useOutletContext } from "react-router";

import { PlanBadge, StatusBadge } from "../components/badges";
import type { AccountOutletContext } from "./account";

/** The Account's Details tab, at the Account's own address. */
export default function AccountDetails() {
  const { account } = useOutletContext<AccountOutletContext>();

  return (
    <>
      <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-sm">
        <dt className="text-muted-foreground">Plan</dt>
        <dd>
          <PlanBadge plan={account.plan} />
        </dd>
        <dt className="text-muted-foreground">Status</dt>
        <dd>
          <StatusBadge status={account.status} />
        </dd>
        <dt className="text-muted-foreground">Country</dt>
        <dd>
          <CountryWithFlag country={account.country} />
        </dd>
        <dt className="text-muted-foreground">Seats</dt>
        <dd>{account.seats}</dd>
        <dt className="text-muted-foreground">Customer since</dt>
        <dd>{formatDate(account.customerSince)}</dd>
      </dl>
      {/* Far enough down that opening `#notes` has to scroll to it. */}
      <section id="notes" className="mt-[150vh]">
        <h3 className="text-lg font-semibold">Notes</h3>
        <p className="text-sm text-muted-foreground">No notes yet.</p>
      </section>
    </>
  );
}
