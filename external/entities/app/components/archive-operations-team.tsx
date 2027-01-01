import {
  coveredNoun,
  legalEntityCount,
  operatesLegalEntities,
  type TeamKind,
} from "../lib/operations-teams";
import { operationsTeamNoun } from "../lib/nouns";
import { ArchiveRecord } from "./archive-record";
import { DisabledArchiveButton } from "./disabled-archive-button";

export function ArchiveOperationsTeam({
  name,
  kind,
  legalEntities,
}: {
  name: string;
  kind: TeamKind;
  legalEntities: number;
}) {
  const covered = coveredNoun(kind);
  if (legalEntities > 0) {
    return (
      <DisabledArchiveButton
        why={`It operates ${legalEntityCount(legalEntities)}`}
      />
    );
  }
  return (
    <ArchiveRecord
      noun={operationsTeamNoun}
      nameField="operationsTeamName"
      name={name}
      effects={
        <>
          {operatesLegalEntities(kind) &&
            "No Legal Entity can newly choose it. "}
          {covered && `It covers no ${covered} until it’s restored. `}
          Its members stay, but nobody can be added.
        </>
      }
    />
  );
}
