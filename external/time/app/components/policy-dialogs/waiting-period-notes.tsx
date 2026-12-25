import type { WaitingPeriodNote } from "../../lib/waiting-period-note";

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
    <div
      role="note"
      aria-label="Waiting periods"
      className="max-w-4xl rounded-md border border-amber-300 bg-amber-50 p-3 text-xs dark:bg-amber-950/30"
    >
      <ul className="flex flex-col gap-1.5">
        {notes.map(({ typeId, text }) => (
          <li key={typeId}>{text}</li>
        ))}
      </ul>
    </div>
  );
}
