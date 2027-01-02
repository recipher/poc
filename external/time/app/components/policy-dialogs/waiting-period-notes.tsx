import type { WaitingPeriodNote } from "../../lib/waiting-period-note";
import { WarningNote } from "./dialog-parts";

export function WaitingPeriodNotes({
  notes,
}: {
  notes: readonly WaitingPeriodNote[];
}) {
  if (notes.length === 0) return null;
  return (
    <WarningNote label="Waiting periods" className="max-w-4xl">
      <ul className="flex flex-col gap-1.5">
        {notes.map(({ typeId, text }) => (
          <li key={typeId}>{text}</li>
        ))}
      </ul>
    </WarningNote>
  );
}
