import { ShellLink } from "@poc/frame/react-router";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";

import type { FoundWorker } from "../data/workers.server";

/**
 * A Worker's Pay group: "<Pay group>, <Legal Entity>", each a `ShellLink`
 * to its page in Entities when `linked`, marked Archived if either is.
 * "None" without one, and "Unknown pay group" when Time's Copy doesn't hold
 * it yet.
 */
export function WorkerPayGroup({
  worker: { payGroupId, payGroup },
  linked,
}: {
  worker: FoundWorker;
  linked: boolean;
}) {
  if (!payGroupId) return <>None</>;
  if (!payGroup) return <>Unknown pay group</>;
  const { legalEntity } = payGroup;
  const legalName = legalEntity?.legalName ?? "Unknown legal entity";
  const archived = payGroup.archived || legalEntity?.archived === true;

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
      {archived && <ArchivedBadge />}
    </span>
  );
}
