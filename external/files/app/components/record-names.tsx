import type { Named } from "../data/files.server";
import { legalEntityPage, operationsTeamMembersPage } from "../lib/other-apps";
import { OtherAppLink } from "./other-app-link";

/** The Legal Entity a record is about, if any. */
export const LegalEntityName = ({
  legalEntity,
}: {
  legalEntity: Named | null;
}) =>
  legalEntity ? (
    <OtherAppLink
      page={legalEntityPage(legalEntity.id)}
      name={legalEntity.name}
    />
  ) : (
    "None"
  );

/** The Operations team that has a record now, if one does. */
export const OperationsTeamName = ({
  operationsTeam,
}: {
  operationsTeam: Named | null;
}) =>
  operationsTeam ? (
    <OtherAppLink
      page={operationsTeamMembersPage(operationsTeam.id)}
      name={operationsTeam.name}
    />
  ) : (
    "None yet"
  );
