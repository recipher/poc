import { checkNote, type NoteField } from "@poc/ui/lib/note";
import type { FieldErrors } from "@poc/ui/hooks/use-inline-checks";
import { Notes } from "@poc/ui/patterns/notes";
import {
  invalidIn,
  toastSubmission,
  useAddingNote,
  useOwnFormAction,
} from "@poc/ui/react-router";
import {
  data,
  Form,
  Link,
  redirect,
  useLocation,
  useOutletContext,
} from "react-router";

import { askedPageOf, searchForPage } from "../lib/list-page";
import { noteToasts } from "../lib/track-toasts";
import { readTrack } from "../lib/track-data.server";
import type { PayRunContext } from "./pay-run";

import type { Route } from "./+types/pay-run-notes";

export async function loader({ url, params, context }: Route.LoaderArgs) {
  const page = await readTrack(context, (track) =>
    track.listPayRunNotes(params.payRunId, {
      page: askedPageOf(url.search, "notes-page"),
    }),
  );
  if (!page) throw data(null, { status: 404 });
  return page;
}

export async function action({
  request,
  url,
  params,
  context,
}: Route.ActionArgs) {
  const form = await request.formData();
  const values = { text: String(form.get("text") ?? "") };
  const errors = checkNote(values);
  if (Object.keys(errors).length > 0) {
    return data<{ errors: FieldErrors<NoteField>; values: typeof values }>(
      { errors, values },
      { status: 400 },
    );
  }
  const added = await readTrack(context, (track) =>
    track.addPayRunNote(params.payRunId, { text: values.text.trim() }),
  );
  if (!added.ok) {
    throw data(null, { status: added.failure === "notFound" ? 404 : 403 });
  }
  // Newest first, so the first page shows it.
  return redirect(url.pathname + searchForPage(url.search, 1, "notes-page"));
}

export function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  return toastSubmission(serverAction, request, noteToasts);
}

export default function PayRunNotes({
  params,
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { name, manages } = useOutletContext<PayRunContext>();
  const addingNote = useAddingNote();
  const action = useOwnFormAction();
  const { pathname, search } = useLocation();

  return (
    <Notes
      // A Note half written is about this Pay run, not the next one opened.
      key={params.payRunId}
      {...loaderData}
      href={(to) => pathname + searchForPage(search, to, "notes-page")}
      renderLink={({ href, ...props }) => (
        <Link to={href} preventScrollReset {...props} />
      )}
      form={
        manages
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
  );
}
