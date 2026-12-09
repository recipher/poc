import { InformationCircleIcon } from "@heroicons/react/16/solid";
import { recordActions } from "@poc/fga/react-router.server";
import { Alert, AlertTitle } from "@poc/ui/components/alert";
import { Pager } from "@poc/ui/components/pager";
import { toastError } from "@poc/ui/components/sonner";
import { exactTime, relativeTime } from "@poc/ui/lib/relative-time";
import { data, Link, redirect, useLocation } from "react-router";

import { NoteForm } from "../components/note-form";

import { workerDataContext } from "../data/workers.server";
import { listSearchOf, tabPageOf, tabSearchFor } from "../lib/search";
import { invalidIn, toastUnexpectedFailure } from "../lib/submission-toast";
import { useNotesAdded } from "../lib/use-notes-added";
import { readNote } from "../lib/worker-form.server";
import { workerPath } from "../lib/worker-path";

import type { Route } from "./+types/worker-notes";

/**
 * A page of the Notes about the Worker, for whoever may view it, and
 * whether they may add one: if they may edit it and it isn't Archived. Not
 * found for anyone else.
 */
export async function loader({ request, params, context }: Route.LoaderArgs) {
  const may = await recordActions(context, `worker:${params.id}`, ["can_edit"]);
  const workers = context.get(workerDataContext);
  const worker = await workers.findWorker(params.id);
  if (!worker) throw data(null, { status: 404 });
  const page = tabPageOf(new URL(request.url).search, "notes-page");
  return {
    ...(await workers.listNotes(params.id, { page })),
    name: worker.name,
    mayAdd: may.can_edit && !worker.archived,
  };
}

/**
 * Adds a Note to the Worker if FGA, asked with `HIGHER_CONSISTENCY`, says
 * the User may edit it, then shows the first page of its Notes, the new one
 * on top. A blank Note, or one too long, comes back with its error and its
 * text.
 */
export async function action({ request, params, context }: Route.ActionArgs) {
  const may = await recordActions(
    context,
    `worker:${params.id}`,
    ["can_edit"],
    { mutation: true },
  );
  if (!may.can_edit) throw data(null, { status: 403 });

  const submitted = await readNote(request);
  if (!submitted.ok) return submitted.response;

  const workers = context.get(workerDataContext);
  const added = await workers.addNote(params.id, submitted.input);
  if (!added.ok) {
    if (added.failure === "notFound") throw data(null, { status: 404 });
    // Archived since the form opened: the `clientAction` says so, naming it
    // as it is now, and the page reloads without the form.
    const worker = await workers.findWorker(params.id);
    if (!worker) throw data(null, { status: 404 });
    return { archived: worker.name };
  }
  return redirect(workerPath(request, params.id));
}

/**
 * Keeps the form and what was typed, with an error toast, if adding the
 * Note fails unexpectedly. If the Worker was Archived since the form
 * opened, says so in an error toast.
 */
export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  // A clone, as the server action still has to read the body.
  const name = (await request.clone().formData()).get("name");
  const added = await toastUnexpectedFailure(
    serverAction,
    `Couldn’t add the note to ${name}`,
  );
  if (added && "archived" in added) {
    toastError(
      `Couldn’t add the note to ${added.archived}: it was archived by someone else`,
    );
  }
  return added;
}

/**
 * The Worker's Notes tab, at the Worker's own address: the add form, for a
 * User who may add a Note, then a page of its Notes, newest first, then a
 * Pager labelled "Notes pages", whose page is `notes-page`. Its section
 * keeps `id="notes"`, so `#notes` opens it. It has no heading of its own:
 * the tab already says Notes. With no Notes its Alert is a `note`, not an
 * `alert`: an empty tab is nothing to interrupt a screen reader for.
 */
export default function WorkerNotes({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { notes, page, pages, name, mayAdd } = loaderData;
  // Each Note added starts the form again, empty.
  const added = useNotesAdded();
  const { pathname, search } = useLocation();

  return (
    <section id="notes" className="flex flex-col gap-4">
      {mayAdd && (
        <NoteForm key={added} name={name} invalid={invalidIn(actionData)} />
      )}
      {notes.length === 0 ? (
        <Alert role="note" className="border-0 bg-transparent px-0">
          <InformationCircleIcon aria-hidden className="size-4" />
          <AlertTitle>No notes yet.</AlertTitle>
        </Alert>
      ) : (
        <>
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
                {/* Plain text, its line breaks kept. */}
                <p className="text-sm break-words whitespace-pre-wrap">
                  {note.text}
                </p>
              </li>
            ))}
          </ul>
          <Pager
            label="Notes pages"
            page={page}
            pages={pages}
            // Previous and Next keep the list's search, so it doesn't reset.
            href={(to) =>
              pathname + tabSearchFor(listSearchOf(search), "notes-page", to)
            }
            renderLink={({ href, ...props }) => (
              <Link to={href} preventScrollReset {...props} />
            )}
          />
        </>
      )}
    </section>
  );
}
