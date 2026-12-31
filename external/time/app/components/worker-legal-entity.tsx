import { ShellLink } from "@poc/frame/react-router";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";

import type { FoundWorker } from "../data/workers.server";

export function WorkerLegalEntity({
  worker: { payGroupId, legalEntity },
  linked,
}: {
  worker: FoundWorker;
  linked: boolean;
}) {
  if (!payGroupId) return <>None</>;
  if (!legalEntity) return <>Unknown Legal Entity</>;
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
