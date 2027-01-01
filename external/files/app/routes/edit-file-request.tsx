import { Button } from "@poc/ui/components/button";
import {
  data,
  Link,
  redirect,
  type ShouldRevalidateFunctionArgs,
  useLocation,
} from "react-router";

import { BackTo } from "../components/back-to";
import { FileRequestFields } from "../components/file-request-fields";
import { FileRequestNotFound } from "../components/not-found";
import { Problem } from "../components/problem";
import { SaveForm } from "../components/save-form";
import { carriedSearch } from "../lib/everything";
import {
  besideIn,
  wantedErrors,
  wantedFields,
  wantedOf,
} from "../lib/file-request-checks";
import {
  type FileRequestAnswer,
  fileRequestPath,
  fileRequestRefusals,
  wantedSchema,
} from "../lib/file-requests";
import { askFiles } from "../lib/files-data.server";
import { editedToast } from "../lib/files-toasts";
import { jsonOf } from "../lib/json-request.server";
import { toastSave } from "../lib/toast-save";
import { useSave } from "../lib/use-save";

import type { Route } from "./+types/edit-file-request";

export async function loader({ params, context }: Route.LoaderArgs) {
  const fileRequest = await askFiles(context, (files) =>
    files.readFileRequest(params.fileRequestId),
  );
  // Only its team may change one, and only while it's Open.
  if (!fileRequest?.asks || fileRequest.status !== "open") {
    throw data(null, { status: 404 });
  }
  const { id, title, kinds, dueOn } = fileRequest;
  // Only a closed one's title can be erased.
  return { id, wanted: { title: title!, kinds, dueOn } };
}

export async function action({
  params: { fileRequestId: id },
  request,
  url,
  context,
}: Route.ActionArgs): Promise<Response | FileRequestAnswer> {
  const wanted = await jsonOf(request, wantedSchema);
  const edited = await askFiles(context, (files) =>
    files.editFileRequest(id, wanted),
  );
  return edited.ok
    ? redirect(`${fileRequestPath(id)}${carriedSearch(url)}`)
    : { failure: edited.failure };
}

export const clientAction = ({ serverAction }: Route.ClientActionArgs) =>
  toastSave(serverAction, editedToast);

/** One closed meanwhile has no form, which would take the reason with it. */
export const shouldRevalidate = ({
  actionResult,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs) =>
  (actionResult as FileRequestAnswer | undefined)?.failure === undefined &&
  defaultShouldRevalidate;

/** Never its own title: the Shell passes the page's on (ADR 0117). */
export const meta = () => [{ title: "Edit File request" }];

export const ErrorBoundary = FileRequestNotFound;

export default function EditFileRequest({ loaderData }: Route.ComponentProps) {
  const { id, wanted } = loaderData;
  const save = useSave(fileRequestRefusals);
  const back = `${fileRequestPath(id)}${carriedSearch(useLocation())}`;
  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <BackTo place={wanted.title} to={back} />
      <div>
        <h2 className="text-xl font-semibold">Edit File request</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Who you asked, and the Legal Entity it’s about, can’t change. To
          change those, cancel it and ask again.
        </p>
      </div>
      <SaveForm
        save={save}
        label="Edit File request"
        className="flex flex-col gap-6"
        fields={wantedFields}
        check={wantedErrors}
        beside={besideIn(wantedFields)}
        onSave={(values) => save.post(wantedOf(values))}
      >
        {({ field, error }) => (
          <>
            <FileRequestFields field={field} wanted={wanted} />
            <Problem title="Not saved">{error}</Problem>
            <div className="flex items-center justify-between gap-4 border-t pt-4">
              <Button variant="ghost" asChild>
                <Link to={back}>Cancel</Link>
              </Button>
              <Button type="submit" disabled={save.running}>
                Save
              </Button>
            </div>
          </>
        )}
      </SaveForm>
    </div>
  );
}
