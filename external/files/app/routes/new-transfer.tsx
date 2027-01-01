import { UserGroupIcon } from "@heroicons/react/20/solid";
import { EmptyState } from "@poc/ui/patterns/empty-state";
import { redirect, useNavigation, useSearchParams } from "react-router";

import { BackTo } from "../components/back-to";
import { SendForm } from "../components/send-form";
import { askFiles } from "../lib/files-data.server";
import { postedJson } from "../lib/json-request.server";
import { legalEntityParam, noLegalEntity } from "../lib/recipient-address";
import { recipientChoices } from "../lib/recipient-choices.server";
import { sendRequestSchema } from "../lib/sending";
import { transferPath } from "../lib/transfers";
import type { SendAnswer } from "../lib/use-send";
import { sentToast } from "../lib/files-toasts";
import { toastSave } from "../lib/toast-save";

import type { Route } from "./+types/new-transfer";

export function loader({ url, context }: Route.LoaderArgs) {
  return askFiles(context, async (files) => ({
    administrator: await files.isAdministrator(),
    ...(await recipientChoices(files, url.searchParams)),
  }));
}

export async function action({
  request,
  context,
}: Route.ActionArgs): Promise<Response | SendAnswer> {
  const asked = sendRequestSchema.safeParse(await postedJson(request));
  if (!asked.success) return { failure: "invalid" };
  const sent = await askFiles(context, (files) => files.send(asked.data));
  return sent.ok
    ? redirect(transferPath(sent.value))
    : { failure: sent.failure };
}

export async function clientAction({ serverAction }: Route.ClientActionArgs) {
  return toastSave(serverAction, sentToast);
}

export const meta = () => [{ title: "Send files" }];

export default function NewTransfer({ loaderData }: Route.ComponentProps) {
  const [, setSearch] = useSearchParams();
  const navigation = useNavigation();
  if (loaderData.operationsTeams.length === 0) {
    return (
      <>
        <BackTo place="To do" to="/" />
        <EmptyState icon={UserGroupIcon}>
          Only members of a Payroll team can send files
        </EmptyState>
      </>
    );
  }
  return (
    <div className="flex flex-col gap-6">
      <BackTo place="To do" to="/" />
      <SendForm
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
