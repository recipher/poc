import { ExclamationTriangleIcon } from "@heroicons/react/16/solid";
import { legalEntityPage, payGroupPage } from "@poc/chrome/record-pages";
import { ShellLink } from "@poc/frame/react-router";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { Badge } from "@poc/ui/components/badge";

import { unknownCopy } from "../lib/copies";
import type { MisassignedReason } from "../lib/pay-groups";

export interface NamedPayGroup {
  id: string;
  name: string;
  legalEntityId: string;
  legalName: string | null;
  archived?: boolean;
}

/** Links to Entities when `linked`, for a User who may open its Legal Entity there (ADR 0062). */
export function WorkerPayGroup({
  payGroupId,
  payGroup,
  linked,
  eor = false,
}: {
  payGroupId: string | null;
  payGroup: NamedPayGroup | null;
  linked: boolean;
  eor?: boolean;
}) {
  if (!payGroupId) return <>None</>;
  if (!payGroup) return <>{unknownCopy.payGroup}</>;
  const legalName = payGroup.legalName ?? unknownCopy.legalEntity;

  return (
    <span className="inline-flex flex-wrap items-center gap-x-1 gap-y-2">
      <span>
        {linked ? (
          <ShellLink {...payGroupPage(payGroup.id)} className="underline">
            {payGroup.name}
          </ShellLink>
        ) : (
          payGroup.name
        )}
        ,{" "}
        {linked ? (
          <ShellLink
            {...legalEntityPage(payGroup.legalEntityId)}
            className="underline"
          >
            {legalName}
          </ShellLink>
        ) : (
          legalName
        )}
      </span>
      {eor && <EorBadge />}
      {payGroup.archived && <ArchivedBadge />}
    </span>
  );
}

/**
 * Marks a Worker as an EOR worker (ADR 0064): an amber "EOR" beside their
 * Pay group, whose Internal Legal Entity, named there, employs them.
 */
function EorBadge() {
  return (
    <Badge className="bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200">
      EOR
    </Badge>
  );
}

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
