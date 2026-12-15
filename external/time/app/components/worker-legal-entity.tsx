import { ShellLink } from "@poc/frame/react-router";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";

import type { FoundWorker } from "../data/workers.server";

/**
 * The Legal Entity of a Worker's Pay group: its legal name, a `ShellLink`
 * to its page in Entities when `linked`, marked Archived if it or the Pay
 * group is. "None" in no Pay group, and "Unknown legal entity" when Time's
 * Copies don't hold it yet.
 */
export function WorkerLegalEntity({
  worker: { payGroupId, legalEntity },
  linked,
}: {
  worker: FoundWorker;
  linked: boolean;
}) {
  if (!payGroupId) return <>None</>;
  if (!legalEntity) return <>Unknown legal entity</>;
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      {linked ? (
        <ShellLink
          app="entities"
          to={`/entities/${legalEntity.id}`}
          className="underline"
        >
          {legalEntity.legalName}
        </ShellLink>
      ) : (
        <span>{legalEntity.legalName}</span>
      )}
      {legalEntity.archived && <ArchivedBadge />}
    </span>
  );
}
