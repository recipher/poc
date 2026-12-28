import { Combobox } from "@poc/ui/components/combobox";
import { FormField } from "@poc/ui/components/form-field";
import { useId } from "react";

import type { Counterparty, Named } from "../data/files.server";
import { type CounterpartyRef, counterpartyTypes } from "../lib/transfers";

/** A Counterparty as one choice's value: ids are only unique by type. */
const valueOf = ({ type, id }: CounterpartyRef) => `${type}:${id}`;

/**
 * Whom a Transfer is to: the Legal Entity it's about, then one of the
 * Counterparties Connected to it, neither chosen beforehand.
 */
export function RecipientFields({
  legalEntities,
  legalEntityId,
  onLegalEntity,
  counterparties,
  counterparty,
  onCounterparty,
  disabled,
}: {
  legalEntities: readonly Named[];
  legalEntityId?: string;
  onLegalEntity: (id: string) => void;
  /** Those of the chosen Legal Entity, or none while they load. */
  counterparties?: readonly Counterparty[];
  counterparty?: CounterpartyRef;
  onCounterparty: (chosen: CounterpartyRef | undefined) => void;
  disabled: boolean;
}) {
  const id = useId();
  return (
    <>
      <FormField
        name="legal-entity"
        id={`${id}-legal-entity`}
        label="Legal entity"
        hint="Which one the files are about."
      >
        {(control) => (
          <Combobox
            {...control}
            options={legalEntities.map(({ id, name }) => ({
              value: id,
              label: name,
            }))}
            placeholder="Choose a legal entity"
            searchPlaceholder="Search legal entities"
            defaultValue={legalEntityId}
            onValueChange={onLegalEntity}
            disabled={disabled}
          />
        )}
      </FormField>
      <FormField
        name="counterparty"
        id={`${id}-counterparty`}
        label="Send to"
        hint={
          legalEntityId
            ? counterparties?.length === 0
              ? "Nobody is connected to this legal entity."
              : "Everyone connected to this legal entity."
            : "Choose a legal entity first, to see who’s connected to it."
        }
      >
        {(control) => (
          <Combobox
            // Another Legal Entity's are other choices, with none made.
            key={`${legalEntityId}:${counterparties !== undefined}`}
            {...control}
            options={(counterparties ?? []).map((each) => ({
              value: valueOf(each),
              label: `${each.name} (${counterpartyTypes[each.type].toLowerCase()})`,
            }))}
            placeholder="Choose who to send to"
            searchPlaceholder="Search by name"
            defaultValue={counterparty && valueOf(counterparty)}
            onValueChange={(value) =>
              onCounterparty(
                counterparties?.find((each) => valueOf(each) === value),
              )
            }
            disabled={disabled || !counterparties?.length}
          />
        )}
      </FormField>
    </>
  );
}
