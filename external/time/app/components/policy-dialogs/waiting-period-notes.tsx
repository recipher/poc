import type { WaitingPeriodNote } from "../../lib/waiting-period-note";
import { AmberNote } from "./dialog-parts";

/**
 * Where a Type's Waiting period doesn't match the months after the Start
 * date the Leave year starts (`waitingPeriodNoteOf`), a line for each of
 * `notes`: a note, never a refusal. Nothing without any.
 */
export function WaitingPeriodNotes({
  notes,
}: {
  notes: readonly WaitingPeriodNote[];
}) {
  if (notes.length === 0) return null;
  return (
    <AmberNote label="Waiting periods" className="max-w-4xl">
      <ul className="flex flex-col gap-1.5">
        {notes.map(({ typeId, text }) => (
          <li key={typeId}>{text}</li>
        ))}
      </ul>
    </AmberNote>
  );
}
