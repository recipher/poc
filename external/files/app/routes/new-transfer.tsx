import { redirect, useNavigation, useSearchParams } from "react-router";

import { SendForm } from "../components/send-form";
import { askFiles } from "../lib/files-data.server";
import { postedJson } from "../lib/json-request.server";
import { legalEntityParam, noLegalEntity } from "../lib/recipient-address";
import { recipientChoices } from "../lib/recipient-choices.server";
import { sendRequestSchema } from "../lib/sending";
import { transferPath } from "../lib/transfers";
import type { SendAnswer } from "../lib/use-send";

import type { Route } from "./+types/new-transfer";

/**
 * Whom the User may send to, with whoever the address names filled in, and
 * whether they're an Administrator.
 */
export function loader({ url, context }: Route.LoaderArgs) {
  return askFiles(context, async (files) => ({
    administrator: await files.isAdministrator(),
    ...(await recipientChoices(files, url.searchParams)),
  }));
}

/** Sends the files the form uploaded, and opens the Transfer it made. */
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

export const meta = () => [{ title: "Send files" }];

/** Sending files as our staff, to a Counterparty. */
export default function NewTransfer({ loaderData }: Route.ComponentProps) {
  const [, setSearch] = useSearchParams();
  const navigation = useNavigation();
  if (loaderData.operationsTeams.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Only members of an operations team can send files.
      </p>
    );
  }
  return (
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
  );
}
