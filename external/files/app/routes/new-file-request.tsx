import { redirect, useNavigation, useSearchParams } from "react-router";

import { AskForm } from "../components/ask-form";
import {
  askSchema,
  type FileRequestAnswer,
  fileRequestPath,
} from "../lib/file-requests";
import { askFiles } from "../lib/files-data.server";
import { jsonOf } from "../lib/json-request.server";
import { legalEntityParam, noLegalEntity } from "../lib/recipient-address";
import { recipientChoices } from "../lib/recipient-choices.server";

import type { Route } from "./+types/new-file-request";

/** Whom the User may ask, with whoever the address names filled in. */
export function loader({ url, context }: Route.LoaderArgs) {
  return askFiles(context, (files) =>
    recipientChoices(files, url.searchParams),
  );
}

/** Asks, and opens the File request it made. */
export async function action({
  request,
  context,
}: Route.ActionArgs): Promise<Response | FileRequestAnswer> {
  const asked = await jsonOf(request, askSchema);
  const made = await askFiles(context, (files) => files.askForFiles(asked));
  return made.ok
    ? redirect(fileRequestPath(made.value))
    : { failure: made.failure };
}

export const meta = () => [{ title: "Ask for files" }];

/** Asking a Counterparty for files, as our staff. */
export default function NewFileRequest({ loaderData }: Route.ComponentProps) {
  const [, setSearch] = useSearchParams();
  const navigation = useNavigation();
  if (loaderData.operationsTeams.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Only members of an operations team can ask for files.
      </p>
    );
  }
  return (
    <AskForm
      {...loaderData}
      // Another Legal Entity's, until it has loaded.
      counterparties={
        navigation.state === "idle" ? loaderData.counterparties : undefined
      }
      onLegalEntity={(id) =>
        setSearch(
          id === undefined ? {} : { [legalEntityParam]: id ?? noLegalEntity },
          { replace: true, preventScrollReset: true },
        )
      }
    />
  );
}
