import { recordActions } from "@poc/fga/react-router.server";
import { toastError } from "@poc/ui/components/sonner";
import { Notes } from "@poc/ui/patterns/notes";
import {
  invalidIn,
  toastSubmission,
  useAddingNote,
  useOwnFormAction,
} from "@poc/ui/react-router";
import { data, Form, Link, redirect, useLocation } from "react-router";

import { workerDataContext } from "../data/workers.server";
import { listSearchOf, tabPageOf, tabSearchFor } from "../lib/search";
import { readNote } from "../lib/worker-form.server";
import { workerPath } from "../lib/worker-path";
import { noteToasts } from "../lib/worker-toasts";

import type { Route } from "./+types/worker-notes";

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

export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  const added = await toastSubmission(serverAction, request, noteToasts);
  if (added && "archived" in added) {
    toastError(
      `Couldn’t add the Note to ${added.archived}: it was Archived by someone else`,
    );
  }
  return added;
}

/** Keeps `id="notes"` so `#notes` opens this tab. */
export default function WorkerNotes({
  params,
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { notes, page, pages, size, total, name, mayAdd } = loaderData;
  const addingNote = useAddingNote();
  const action = useOwnFormAction();
  const { pathname, search } = useLocation();

  return (
    <section id="notes">
      <Notes
        // A Note half written is about this Worker, not the next one opened.
        key={params.id}
        notes={notes}
        page={page}
        pages={pages}
        size={size}
        total={total}
        href={(to) =>
          pathname + tabSearchFor(listSearchOf(search), "notes-page", to)
        }
        renderLink={({ href, ...props }) => (
          <Link to={href} preventScrollReset {...props} />
        )}
        form={
          mayAdd
            ? {
                ...addingNote,
                invalid: invalidIn(actionData),
                renderForm: ({ children, ...props }) => (
                  <Form method="post" action={action} {...props}>
                    <input type="hidden" name="name" value={name} />
                    {children}
                  </Form>
                ),
              }
            : undefined
        }
      />
    </section>
  );
}
