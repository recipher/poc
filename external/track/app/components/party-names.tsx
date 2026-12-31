// PROTOTYPE, never merge to main.
import { type Party, partyLabels } from "../lib/pay-runs";

/** The records a Pay run's Parties are, as Track's Copies name them. */
export type PartyRecords = Record<Party, { name: string } | null>;

/**
 * Who a Milestone's Parties are, by name, the Account first and standing out:
 * an Account-level User is looking for their own.
 */
export function PartyNames({
  parties,
  records,
}: {
  parties: readonly Party[];
  records: PartyRecords;
}) {
  return (Object.keys(partyLabels) as Party[])
    .filter((party) => parties.includes(party))
    .map((party, index) => (
      <span key={party} title={partyLabels[party]}>
        {index > 0 && ", "}
        <span className={party === "account" ? "text-foreground" : undefined}>
          {records[party]?.name ?? partyLabels[party]}
        </span>
      </span>
    ));
}
