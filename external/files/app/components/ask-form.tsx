import { Alert, AlertDescription, AlertTitle } from "@poc/ui/components/alert";
import { Button } from "@poc/ui/components/button";
import { useState } from "react";
import { Link, useFetcher } from "react-router";

import {
  type FileRequestAnswer,
  fileRequestRefusals,
  fileRequestsPath,
  isComplete,
  type Wanted,
} from "../lib/file-requests";
import { recipientOf } from "../lib/recipient-address";
import { FileRequestFields } from "./file-request-fields";
import { type RecipientChoices, RecipientFields } from "./recipient-fields";

/** Asks a Counterparty for files, as one of our Operations teams' members. */
export function AskForm({
  onLegalEntity,
  ...choices
}: RecipientChoices & {
  /** Chooses another Legal Entity, `null` for none, or takes it back. */
  onLegalEntity: (id: string | null | undefined) => void;
}) {
  const fetcher = useFetcher<FileRequestAnswer>();
  const [counterparty, setCounterparty] = useState(
    choices.filledIn?.counterparty,
  );
  const [operationsTeamId, setOperationsTeam] = useState(
    choices.filledIn?.operationsTeamId,
  );
  const [wanted, setWanted] = useState<Wanted>({
    title: "",
    kinds: [],
    dueOn: null,
  });
  const recipient = recipientOf({
    counterparty,
    legalEntityId: choices.legalEntityId,
    operationsTeamId,
  });
  const asking = fetcher.state !== "idle";
  const ready = recipient !== undefined && isComplete(wanted);
  const failure = asking ? undefined : fetcher.data?.failure;
  return (
    <form
      aria-label="Ask for files"
      className="flex max-w-2xl flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready || asking) return;
        void fetcher.submit(JSON.stringify({ ...recipient, ...wanted }), {
          method: "post",
          encType: "application/json",
        });
      }}
    >
      <h2 className="text-xl font-semibold">Who are you asking?</h2>
      <RecipientFields
        {...choices}
        to="ask"
        onLegalEntity={(chosen) => {
          setCounterparty(undefined);
          setOperationsTeam(undefined);
          onLegalEntity(chosen);
        }}
        operationsTeamId={operationsTeamId}
        onOperationsTeam={setOperationsTeam}
        counterparty={counterparty}
        onCounterparty={setCounterparty}
      />
      <FileRequestFields wanted={wanted} onChange={setWanted} />
      {failure && (
        <Alert variant="destructive">
          <AlertTitle>Not asked</AlertTitle>
          <AlertDescription>{fileRequestRefusals[failure]}</AlertDescription>
        </Alert>
      )}
      <div className="flex items-center justify-between gap-4 border-t pt-4">
        <Button variant="ghost" asChild>
          <Link to={fileRequestsPath}>Cancel</Link>
        </Button>
        <Button
          type="submit"
          className="h-auto min-h-9 max-w-xs whitespace-normal"
          disabled={!ready || asking}
        >
          {counterparty ? `Ask ${counterparty.name}` : "Ask"}
        </Button>
      </div>
    </form>
  );
}
