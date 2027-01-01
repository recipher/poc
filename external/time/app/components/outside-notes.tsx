import { Alert, AlertDescription } from "@poc/ui/components/alert";

export function OutsideNotes({
  notes,
  label = "Outside employment",
}: {
  notes: readonly string[];
  label?: string;
}) {
  if (notes.length === 0) return null;
  return (
    <Alert tone="warning" role="region" aria-label={label}>
      <AlertDescription className="flex flex-col gap-1">
        {notes.map((note) => (
          <span key={note}>{note}</span>
        ))}
      </AlertDescription>
    </Alert>
  );
}
