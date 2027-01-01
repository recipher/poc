import { legalEntityNoun } from "../lib/nouns";
import { draftsDiscarded } from "../lib/schedules/generations";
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
        draftsDiscarded(
          drafts.count,
          `${drafts.cycles > drafts.payGroups ? `${drafts.cycles} Cycles in ` : ""}${drafts.payGroups} Pay ${drafts.payGroups === 1 ? "group" : "groups"}`,
        )
      }
    />
  );
}
