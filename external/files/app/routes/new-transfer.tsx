import { redirect, useNavigation, useSearchParams } from "react-router";

import { SendForm } from "../components/send-form";
import { askFiles } from "../lib/files-data.server";
import { sendRequestSchema } from "../lib/sending";
import type { SendAnswer } from "../lib/use-send";

import type { Route } from "./+types/new-transfer";

/**
 * The address's search parameter for the Legal Entity chosen, and what it
 * holds for someone who has none.
 */
const legalEntityParam = "legal-entity";
const noLegalEntity = "none";

/**
 * What the User may send about and as, whether they're an Administrator, and, once the address says which
 * Legal Entity, or none, whom they may send to.
 */
export function loader({ url, context }: Route.LoaderArgs) {
  const asked = url.searchParams.get(legalEntityParam);
  return askFiles(context, async (files) => {
    const operationsTeams = await files.listOperationsTeams();
    const legalEntities = await files.listLegalEntities();
    const choices = {
      administrator: await files.isAdministrator(),
      operationsTeams,
      legalEntities,
      legalEntityId: undefined,
      counterparties: undefined,
    };
    if (asked === noLegalEntity) {
      return {
        ...choices,
        legalEntityId: null,
        counterparties: await files.listWithoutLegalEntity(),
      };
    }
    const chosen = legalEntities.find(({ id }) => id === asked)?.id;
    return chosen === undefined
      ? choices
      : {
          ...choices,
          legalEntityId: chosen,
          counterparties: await files.listCounterparties(chosen),
        };
  });
}

/** Sends the files the form uploaded, and opens the Transfer it made. */
export async function action({
  request,
  context,
}: Route.ActionArgs): Promise<Response | SendAnswer> {
  const asked = sendRequestSchema.safeParse(
    await request.json().catch(() => undefined),
  );
  if (!asked.success) return { failure: "invalid" };
  const sent = await askFiles(context, (files) => files.send(asked.data));
  return sent.ok
    ? redirect(`/transfers/${sent.value}`)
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
