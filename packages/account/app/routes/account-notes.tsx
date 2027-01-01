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

import { accountDataContext } from "../data/accounts.server";
import { readNote } from "../lib/account-form.server";
import { accountPath } from "../lib/account-path";
import { noteToasts } from "../lib/account-toasts";
import { listSearchOf, tabPageOf, tabSearchFor } from "../lib/search";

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
 * Says it added the Note, or keeps the page and what was typed as they were,
 * with an error toast, if adding fails unexpectedly. A Note to an Account
 * Archived since the form opened is refused with an error toast, and the page
 * reloads, read-only.
 */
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

/**
 * The Account's Notes tab, at the Account's address plus `/notes`. Its
 * section keeps `id="notes"`, so `#notes` opens it. Its page is `notes-page`,
 * which only its own Pager sets.
 */
export default function AccountNotes({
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
        // A Note half written is about this Account, not the next one opened.
        key={params.id}
        notes={notes}
        page={page}
        pages={pages}
        size={size}
        total={total}
        // Previous and Next keep the list's search, so it doesn't reset.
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
