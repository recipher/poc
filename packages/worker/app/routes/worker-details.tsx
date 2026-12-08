import { CountryWithFlag } from "@poc/ui/components/country-with-flag";
import { formatDate } from "@poc/ui/lib/date";
import { WorkerStatusBadge } from "@poc/ui/components/worker-status-badge";
import { useOutletContext } from "react-router";

import { WorkerAccount } from "../components/worker-account";
import { useWorkerHeaderVariant } from "../components/worker-header.prototype";
import type { WorkerOutletContext } from "./worker";

/** The Worker's Details tab, at the Worker's own address. */
export default function WorkerDetails() {
  const { worker } = useOutletContext<WorkerOutletContext>();
  // PROTOTYPE: the other variants carry the details in the header, so this
  // tab is just the Worker's Notes.
  if (useWorkerHeaderVariant() !== "A")
    return (
      <section id="notes">
        <h3 className="sr-only">Notes</h3>
        <p className="text-sm text-muted-foreground">No notes yet.</p>
      </section>
    );

  return (
    <>
      <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-sm">
        <dt className="text-muted-foreground">Account</dt>
        <dd>
          <WorkerAccount
            accountId={worker.accountId}
            account={worker.account}
          />
        </dd>
        <dt className="text-muted-foreground">Status</dt>
        <dd>
          <WorkerStatusBadge status={worker.status} />
        </dd>
        <dt className="text-muted-foreground">Location</dt>
        <dd>{worker.location}</dd>
        <dt className="text-muted-foreground">Country</dt>
        <dd>
          <CountryWithFlag country={worker.country} />
        </dd>
        <dt className="text-muted-foreground">Email</dt>
        <dd>
          <a href={`mailto:${worker.email}`} className="underline">
            {worker.email}
          </a>
        </dd>
        <dt className="text-muted-foreground">Started</dt>
        <dd>{formatDate(worker.startDate)}</dd>
      </dl>
      {/* Far enough down that opening `#notes` has to scroll to it. */}
      <section id="notes" className="mt-[150vh]">
        <h3 className="text-lg font-semibold">Notes</h3>
        <p className="text-sm text-muted-foreground">No notes yet.</p>
      </section>
    </>
  );
}
