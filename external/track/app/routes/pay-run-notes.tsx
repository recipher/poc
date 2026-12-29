import { InformationCircleIcon } from "@heroicons/react/16/solid";
import { Alert, AlertTitle } from "@poc/ui/components/alert";
import { exactTime, relativeTime } from "@poc/ui/lib/relative-time";
import { data, redirect } from "react-router";

import { NoteForm, type NoteFormErrors } from "../components/note-form";
import { checkNote } from "../lib/notes";
import { readTrack } from "../lib/track-data.server";
import { useNotesAdded } from "../lib/use-notes-added";

import type { Route } from "./+types/pay-run-notes";

export async function loader({ params, context }: Route.LoaderArgs) {
  const notes = await readTrack(context, (track) =>
    track.listPayRunNotes(params.payRunId),
  );
  if (!notes) throw data(null, { status: 404 });
  return { notes };
}

export async function action({ request, params, context }: Route.ActionArgs) {
  const form = await request.formData();
  const values = { text: String(form.get("text") ?? "") };
  const errors = checkNote(values);
  if (Object.keys(errors).length > 0) {
    return data<NoteFormErrors>({ errors, values }, { status: 400 });
  }
  const added = await readTrack(context, (track) =>
    track.addPayRunNote(params.payRunId, { text: values.text.trim() }),
  );
  if (!added.ok) {
    throw data(null, { status: added.failure === "notFound" ? 404 : 403 });
  }
  return redirect(new URL(request.url).pathname + new URL(request.url).search);
}

/**
 * With no Notes its Alert is a `note`, not an `alert`: an empty tab is nothing
 * to interrupt a screen reader for.
 */
export default function PayRunNotes({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { notes } = loaderData;
  const added = useNotesAdded();

  return (
    <section className="flex flex-col gap-4">
      <NoteForm key={added} invalid={actionData ?? undefined} />
      {notes.length === 0 ? (
        <Alert role="note" className="border-0 bg-transparent px-0">
          <InformationCircleIcon aria-hidden className="size-4" />
          <AlertTitle>No notes yet.</AlertTitle>
        </Alert>
      ) : (
        <ul aria-label="Notes" className="flex flex-col divide-y">
          {notes.map((note) => (
            <li key={note.id} className="flex flex-col gap-1 py-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-sm font-medium">{note.by.name}</span>
                <time
                  dateTime={note.at.toISOString()}
                  title={exactTime(note.at)}
                  className="text-sm text-muted-foreground"
                  // Relative to now, which moves between server and browser.
                  suppressHydrationWarning
                >
                  {relativeTime(note.at)}
                </time>
              </div>
              <p className="text-sm break-words whitespace-pre-wrap">
                {note.text}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
