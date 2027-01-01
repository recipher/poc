import { legalEntityNoun } from "../lib/nouns";
import { ArchiveRecord } from "./archive-record";

export function ArchiveLegalEntity({
  legalName,
  drafts,
}: {
  legalName: string;
  drafts: { count: number; cycles: number; payGroups: number };
}) {
  return (
    <ArchiveRecord
      noun={legalEntityNoun}
      nameField="legalName"
      name={legalName}
      effects={
        drafts.count > 0 &&
        `It discards ${drafts.count} Draft ${drafts.count === 1 ? "Schedule" : "Schedules"} across ${drafts.cycles > drafts.payGroups ? `${drafts.cycles} Cycles in ` : ""}${drafts.payGroups} Pay ${drafts.payGroups === 1 ? "group" : "groups"}, which restoring won’t bring back.`
      }
    />
  );
}
