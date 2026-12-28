import { Button } from "@poc/ui/components/button";
import { Combobox } from "@poc/ui/components/combobox";
import { FormField } from "@poc/ui/components/form-field";
import { useId } from "react";

import type { Counterparty, Named } from "../data/files.server";
import { CounterpartyPicker } from "./counterparty-picker";

/** What the send form may choose from, which its page's loader reads. */
export interface RecipientChoices {
  legalEntities: readonly Named[];
  operationsTeams: readonly Named[];
  /** The Legal Entity chosen, or `null` for someone who has none. */
  legalEntityId?: string | null;
  /** Whom that leaves to choose from, or none until it's loaded. */
  counterparties?: readonly Counterparty[];
}

/**
 * Whom a Transfer is to: the Legal Entity it's about, then one of the
 * Counterparties Connected to it. Someone with no Legal Entity is found
 * another way, by the User's own Operations team. Nothing is chosen
 * beforehand.
 */
export function RecipientFields({
  legalEntities,
  operationsTeams,
  legalEntityId,
  counterparties,
  onLegalEntity,
  operationsTeamId,
  onOperationsTeam,
  counterparty,
  onCounterparty,
}: RecipientChoices & {
  onLegalEntity: (id: string | null | undefined) => void;
  operationsTeamId?: string;
  onOperationsTeam: (id: string) => void;
  counterparty?: Counterparty;
  onCounterparty: (chosen: Counterparty) => void;
}) {
  const id = useId();
  const without = legalEntityId === null;
  return (
    <>
      <div className="flex flex-col items-start gap-2 *:data-[slot=form-field]:w-full">
        {without ? (
          <FormField
            name="operations-team"
            id={`${id}-operations-team`}
            label="Your operations team"
            hint="Its members will see this transfer."
          >
            {(control) => (
              <Combobox
                key="operations-team"
                {...control}
                className="w-full"
                options={operationsTeams.map(({ id, name }) => ({
                  value: id,
                  label: name,
                }))}
                placeholder="Choose which team is sending"
                searchPlaceholder="Search your teams"
                defaultValue={operationsTeamId}
                onValueChange={onOperationsTeam}
              />
            )}
          </FormField>
        ) : (
          <FormField
            name="legal-entity"
            id={`${id}-legal-entity`}
            label="Legal entity"
          >
            {(control) => (
              <Combobox
                key="legal-entity"
                {...control}
                className="w-full"
                options={legalEntities.map(({ id, name }) => ({
                  value: id,
                  label: name,
                }))}
                placeholder="Choose which one the files are about"
                searchPlaceholder="Search legal entities"
                defaultValue={legalEntityId}
                onValueChange={onLegalEntity}
              />
            )}
          </FormField>
        )}
        <Button
          type="button"
          variant="link"
          className="h-auto p-0"
          onClick={() => onLegalEntity(without ? undefined : null)}
        >
          {without
            ? "Choose a legal entity instead"
            : "Send to a worker or account with no legal entity"}
        </Button>
      </div>
      {legalEntityId === undefined ? (
        <p className="text-sm text-muted-foreground">
          Choose a legal entity first, to see who’s connected to it.
        </p>
      ) : (
        counterparties && (
          <CounterpartyPicker
            // Another Legal Entity's are other choices.
            key={legalEntityId}
            counterparties={counterparties}
            chosen={counterparty}
            onChoose={onCounterparty}
            nobody={
              without
                ? "Every worker and account has a legal entity."
                : "Nobody is connected to this legal entity."
            }
          />
        )
      )}
    </>
  );
}
