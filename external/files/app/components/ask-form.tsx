import { Button } from "@poc/ui/components/button";
import { useState } from "react";
import { Link } from "react-router";

import {
  besideIn,
  wantedErrors,
  wantedFields,
  wantedOf,
} from "../lib/file-request-checks";
import { fileRequestRefusals } from "../lib/file-requests";
import { recipientOf } from "../lib/recipient-address";
import { recipientErrors, recipientFieldsOf } from "../lib/recipient-checks";
import { useSave } from "../lib/use-save";
import { FileRequestFields } from "./file-request-fields";
import { Problem } from "./problem";
import { type RecipientChoices, RecipientFields } from "./recipient-fields";
import { SaveForm } from "./save-form";

export function AskForm({
  onLegalEntity,
  ...choices
}: RecipientChoices & {
  /** Chooses another Legal Entity, `null` for none, or takes it back. */
  onLegalEntity: (id: string | null | undefined) => void;
}) {
  const save = useSave(fileRequestRefusals);
  const [counterparty, setCounterparty] = useState(
    choices.filledIn?.counterparty,
  );
  const [operationsTeamId, setOperationsTeam] = useState(
    choices.filledIn?.operationsTeamId,
  );
  const { legalEntityId } = choices;
  const fields = [...recipientFieldsOf(legalEntityId), ...wantedFields];
  return (
    <SaveForm
      save={save}
      label="Ask for files"
      className="flex max-w-2xl flex-col gap-6"
      fields={fields}
      check={(values) => ({
        ...recipientErrors(values, legalEntityId, "Choose who to ask"),
        ...wantedErrors(values),
      })}
      beside={besideIn(fields)}
      onSave={(values) => {
        const recipient = recipientOf({
          counterparty,
          legalEntityId,
          operationsTeamId,
        });
        if (recipient) save.post({ ...recipient, ...wantedOf(values) });
      }}
    >
      {({ field, error }) => (
        <>
          <h2 className="text-xl font-semibold">Who are you asking?</h2>
          <RecipientFields
            {...choices}
            to="ask"
            field={field}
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
          <FileRequestFields field={field} />
          <Problem title="Not asked">{error}</Problem>
          <div className="flex items-center justify-between gap-4 border-t pt-4">
            <Button variant="ghost" asChild>
              <Link to="/">Cancel</Link>
            </Button>
            <Button
              type="submit"
              className="h-auto min-h-9 max-w-xs whitespace-normal"
              disabled={save.running}
            >
              {counterparty ? `Ask ${counterparty.name}` : "Ask"}
            </Button>
          </div>
        </>
      )}
    </SaveForm>
  );
}
