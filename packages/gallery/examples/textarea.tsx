import { Textarea } from "@poc/ui/components/textarea";

const note = "Kenji is on leave until 22 March.\nAsk Aisha about his Pay run.";

export function States() {
  return (
    <div className="flex w-80 flex-col gap-3">
      <Textarea aria-label="Filled" defaultValue={note} />
      <Textarea aria-label="Empty" placeholder="Add a Note" />
      <Textarea
        aria-label="As tall as its text"
        defaultValue={`${note}\n\nHis manager is Tom Reed.\nHe’s paid monthly.`}
      />
      <Textarea aria-label="Invalid" aria-invalid defaultValue={note} />
      <Textarea aria-label="Disabled" disabled defaultValue={note} />
    </div>
  );
}

export function Focused() {
  return (
    <Textarea
      autoFocus
      aria-label="Note"
      defaultValue={note}
      className="w-80"
    />
  );
}
