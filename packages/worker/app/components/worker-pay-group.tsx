import { ExclamationTriangleIcon } from "@heroicons/react/16/solid";
import { ShellLink } from "@poc/frame/react-router";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";

import type { MisassignedReason } from "../lib/pay-groups";

/** A Pay group as a Worker's page or History names it. */
export interface NamedPayGroup {
  id: string;
  name: string;
  legalEntityId: string;
  /** Its Legal Entity's legal name, or `null` if the Copy doesn't know it. */
  legalName: string | null;
  /** Whether it, or its Legal Entity, is Archived. */
  archived?: boolean;
}

/**
 * A Worker's Pay group: "<Pay group>, <Legal Entity>", each linking to its
 * page in Entities through the Shell when `linked`, as for an
 * Administrator, the only User who may open Entities. "None" without
 * `payGroupId`, and "Unknown pay group" when Worker's Copy doesn't know it
 * yet.
 */
export function WorkerPayGroup({
  payGroupId,
  payGroup,
  linked,
}: {
  payGroupId: string | null;
  payGroup: NamedPayGroup | null;
  linked: boolean;
}) {
  if (!payGroupId) return <>None</>;
  if (!payGroup) return <>Unknown pay group</>;
  const legalName = payGroup.legalName ?? "Unknown legal entity";

  return (
    <span className="inline-flex flex-wrap items-center gap-x-1 gap-y-2">
      <span>
        {linked ? (
          <ShellLink
            app="entities"
            to={`/schedules/${payGroup.id}`}
            className="underline"
          >
            {payGroup.name}
          </ShellLink>
        ) : (
          payGroup.name
        )}
        ,{" "}
        {linked ? (
          <ShellLink
            app="entities"
            to={`/entities/${payGroup.legalEntityId}`}
            className="underline"
          >
            {legalName}
          </ShellLink>
        ) : (
          legalName
        )}
      </span>
      {payGroup.archived && <ArchivedBadge />}
    </span>
  );
}

/**
 * The warning that a Worker is Misassigned, with every reason, such as
 * "Pay group Archived" or "Legal Entity registered in IE", `country` being
 * the Legal Entity's.
 */
export function WorkerMisassigned({
  reasons,
  country,
}: {
  reasons: readonly MisassignedReason[];
  country: string | undefined;
}) {
  const said: Record<MisassignedReason, string> = {
    payGroupArchived: "Pay group Archived",
    legalEntityArchived: "Legal Entity Archived",
    country: `Legal Entity registered in ${country}`,
    account: "Legal Entity belongs to another Account",
  };
  return (
    <span className="inline-flex items-center gap-1 text-destructive">
      <ExclamationTriangleIcon aria-hidden className="size-4 shrink-0" />
      Misassigned: {reasons.map((reason) => said[reason]).join(", ")}
    </span>
  );
}
