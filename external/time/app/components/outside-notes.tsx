import { ExclamationTriangleIcon } from "@heroicons/react/20/solid";

export function OutsideNotes({
  notes,
  label = "Outside employment",
}: {
  notes: readonly string[];
  label?: string;
}) {
  if (notes.length === 0) return null;
  return (
    <section
      aria-label={label}
      className="flex gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-700 dark:bg-amber-950"
    >
      <ExclamationTriangleIcon
        aria-hidden
        className="size-5 shrink-0 text-amber-600 dark:text-amber-400"
      />
      <div className="flex flex-col gap-1">
        {notes.map((note) => (
          <p key={note}>{note}</p>
        ))}
      </div>
    </section>
  );
}
