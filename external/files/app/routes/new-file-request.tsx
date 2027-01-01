import { UserGroupIcon } from "@heroicons/react/20/solid";
import { EmptyState } from "@poc/ui/patterns/empty-state";
import { redirect, useNavigation, useSearchParams } from "react-router";

import { BackTo } from "../components/back-to";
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
import { askedToast } from "../lib/files-toasts";
import { toastSave } from "../lib/toast-save";

import type { Route } from "./+types/new-file-request";

export function loader({ url, context }: Route.LoaderArgs) {
  return askFiles(context, (files) =>
    recipientChoices(files, url.searchParams),
  );
}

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

export async function clientAction({ serverAction }: Route.ClientActionArgs) {
  return toastSave(serverAction, askedToast);
}

export const meta = () => [{ title: "Ask for files" }];

export default function NewFileRequest({ loaderData }: Route.ComponentProps) {
  const [, setSearch] = useSearchParams();
  const navigation = useNavigation();
  if (loaderData.operationsTeams.length === 0) {
    return (
      <>
        <BackTo place="To do" to="/" />
        <EmptyState icon={UserGroupIcon}>
          Only members of a Payroll team can ask for files
        </EmptyState>
      </>
    );
  }
  return (
    <div className="flex flex-col gap-6">
      <BackTo place="To do" to="/" />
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
    </div>
  );
}
