import { redirect, useNavigation, useSearchParams } from "react-router";

import { SendForm } from "../components/send-form";
import { askFiles } from "../lib/files-data.server";
import { sendRequestSchema } from "../lib/sending";
import type { SendAnswer } from "../lib/use-send";

import type { Route } from "./+types/new-transfer";

/** The address's search parameter for the Legal Entity chosen. */
const legalEntityParam = "legal-entity";

/**
 * The Legal Entities the User may send about, and, once the address names
 * one, who is Connected to it.
 */
export function loader({ url, context }: Route.LoaderArgs) {
  const asked = url.searchParams.get(legalEntityParam);
  return askFiles(context, async (files) => {
    const legalEntities = await files.listLegalEntities();
    const chosen = legalEntities.find(({ id }) => id === asked)?.id;
    return {
      legalEntities,
      legalEntityId: chosen,
      counterparties: chosen && (await files.listCounterparties(chosen)),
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

/** Sending files as our staff, to someone Connected to a Legal Entity. */
export default function NewTransfer({ loaderData }: Route.ComponentProps) {
  const { legalEntities, legalEntityId, counterparties } = loaderData;
  const [, setSearch] = useSearchParams();
  const navigation = useNavigation();
  if (legalEntities.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Only members of an operations team can send files.
      </p>
    );
  }
  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold">Send files</h2>
      <SendForm
        legalEntities={legalEntities}
        legalEntityId={legalEntityId}
        onLegalEntity={(id) =>
          setSearch({ [legalEntityParam]: id }, { replace: true })
        }
        counterparties={
          navigation.state === "idle" ? counterparties || undefined : undefined
        }
      />
    </section>
  );
}
