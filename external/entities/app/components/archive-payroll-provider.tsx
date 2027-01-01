import { payrollProviderNoun } from "../lib/nouns";
import { ArchiveRecord } from "./archive-record";

const counted = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

export function ArchivePayrollProvider({
  name,
  members,
  legalEntities,
}: {
  name: string;
  members: number;
  legalEntities: number;
}) {
  return (
    <ArchiveRecord
      noun={payrollProviderNoun}
      nameField="payrollProviderName"
      name={name}
      effects={
        <>
          {members === 0
            ? "It has no members. "
            : `Its ${counted(members, "member loses their", "members lose their")} access at once. `}
          {legalEntities === 0
            ? "No Legal Entity uses it. "
            : `${counted(legalEntities, "Legal Entity still uses", "Legal Entities still use")} it: it stays on them and their Pay groups. `}
          It can’t be newly chosen. Restoring it brings back memberships that
          haven’t ended.
        </>
      }
    />
  );
}
