import { InformationCircleIcon } from "@heroicons/react/16/solid";
import { recordActions } from "@poc/fga/react-router.server";
import { Alert, AlertTitle } from "@poc/ui/components/alert";
import { Pager } from "@poc/ui/components/pager";
import { toastError } from "@poc/ui/components/sonner";
import { exactTime, relativeTime } from "@poc/ui/lib/relative-time";
import { data, Link, redirect, useLocation } from "react-router";

import { NoteForm } from "../components/note-form";
import { accountDataContext } from "../data/accounts.server";
import { readNote } from "../lib/account-form.server";
import { accountPath } from "../lib/account-path";
import { listSearchOf, tabPageOf, tabSearchFor } from "../lib/search";
import { invalidIn, toastUnexpectedFailure } from "../lib/submission-toast";
import { useNotesAdded } from "../lib/use-notes-added";

import type { Route } from "./+types/account-notes";

/**
 * A page of the Account's Notes, newest first, and whether the User may add
 * one: with `can_edit`, unless it's Archived. Not found if they may not view
 * it.
 */
export async function loader({ request, params, context }: Route.LoaderArgs) {
  const { can_edit } = await recordActions(context, `account:${params.id}`, [
    "can_edit",
  ]);
  const accounts = context.get(accountDataContext);
  const account = await accounts.findAccount(params.id);
  if (!account) throw data(null, { status: 404 });
  const page = tabPageOf(new URL(request.url).search, "notes-page");
  return {
    ...(await accounts.listNotes(params.id, { page })),
    name: account.name,
    mayAdd: can_edit && !account.archived,
  };
}

/**
 * Adds a Note if FGA, asked with `HIGHER_CONSISTENCY`, says the User may
 * edit the Account, then shows the first page of its Notes, the new one on
 * top. Invalid text is a 400 with its error and what was typed; an Account
 * Archived since the form opened takes no Note.
 */
export async function action({ request, params, context }: Route.ActionArgs) {
  const { can_edit } = await recordActions(
    context,
    `account:${params.id}`,
    ["can_edit"],
    { mutation: true },
  );
  if (!can_edit) throw data(null, { status: 403 });

  const submitted = await readNote(request);
  if (!submitted.ok) return submitted.response;

  const accounts = context.get(accountDataContext);
  const added = await accounts.addNote(params.id, submitted.input);
  if (!added.ok) {
    if (added.failure === "notFound") throw data(null, { status: 404 });
    // Archived since the form opened: the `clientAction` says so, naming it
    // as it is now, and the page reloads without the form.
    const account = await accounts.findAccount(params.id);
    if (!account) throw data(null, { status: 404 });
    return { archived: account.name };
  }
  return redirect(accountPath(request, params.id, "/notes"));
}

/**
 * Keeps the page and what was typed as they were, with an error toast, if
 * adding fails unexpectedly. A Note to an Account Archived since the form
 * opened is refused with an error toast, and the page reloads, read-only.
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
 * The Account's Notes tab, at the Account's address plus `/notes`. Its
 * section keeps `id="notes"`, so `#notes` opens it. It has no heading of
 * its own: the tab already says Notes. A User who may add a Note gets the
 * form above the list. Its page is `notes-page`, which only its own Pager
 * sets.
 */
export default function AccountNotes({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { notes, page, pages, name, mayAdd } = loaderData;
  const { pathname, search } = useLocation();
  // Each Note added starts the form again, empty.
  const added = useNotesAdded();

  return (
    <section id="notes" className="flex flex-col gap-4">
      {mayAdd && (
        <NoteForm key={added} name={name} invalid={invalidIn(actionData)} />
      )}
      {notes.length === 0 ? (
        // A `note`, not an `alert`: an empty tab is nothing to interrupt a
        // screen reader for.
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
