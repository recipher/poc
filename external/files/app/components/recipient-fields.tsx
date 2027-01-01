import { Button } from "@poc/ui/components/button";
import { Combobox } from "@poc/ui/components/combobox";
import { FormField } from "@poc/ui/components/form-field";

import type { Counterparty, Named } from "../data/files.server";
import type { RecipientField } from "../lib/recipient-checks";
import { CounterpartyPicker } from "./counterparty-picker";
import type { FieldOf } from "./save-form";

export interface RecipientChoices {
  legalEntities: readonly Named[];
  operationsTeams: readonly Named[];
  /** The Legal Entity chosen, or `null` for someone who has none. */
  legalEntityId?: string | null;
  counterparties?: readonly Counterparty[];
  filledIn?: { counterparty?: Counterparty; operationsTeamId?: string };
}

const wordsFor = {
  send: {
    team: "Choose which team is sending",
    teamHint: "Its members will see this Transfer.",
    without: "Send to a Worker or Account with no Legal Entity",
    who: "Who to",
  },
  ask: {
    team: "Choose which team is asking",
    teamHint: "Its members will see this File request.",
    without: "Ask a Worker or Account with no Legal Entity",
    who: "Who from",
  },
} as const;

export function RecipientFields({
  to = "send",
  field,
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
  to?: keyof typeof wordsFor;
  field: FieldOf<RecipientField>;
  onLegalEntity: (id: string | null | undefined) => void;
  operationsTeamId?: string;
  onOperationsTeam: (id: string) => void;
  counterparty?: Counterparty;
  onCounterparty: (chosen: Counterparty) => void;
}) {
  const without = legalEntityId === null;
  const words = wordsFor[to];
  return (
    <>
      <div className="flex flex-col gap-2">
        {without ? (
          <FormField
            {...field("operations-team")}
            label="Your Operations team"
            hint={words.teamHint}
          >
            {(control) => (
              <Combobox
                key="operations-team"
                {...control}
                name="operations-team"
                aria-required
                className="w-full"
                options={operationsTeams.map(({ id, name }) => ({
                  value: id,
                  label: name,
                }))}
                placeholder={words.team}
                searchPlaceholder="Search your teams"
                defaultValue={operationsTeamId}
                onValueChange={onOperationsTeam}
              />
            )}
          </FormField>
        ) : (
          <FormField {...field("legal-entity")} label="Legal Entity">
            {(control) => (
              <Combobox
                key="legal-entity"
                {...control}
                name="legal-entity"
                aria-required
                className="w-full"
                options={legalEntities.map(({ id, name }) => ({
                  value: id,
                  label: name,
                }))}
                placeholder="Choose which one the files are about"
                searchPlaceholder="Search Legal Entities"
                defaultValue={legalEntityId}
                onValueChange={onLegalEntity}
              />
            )}
          </FormField>
        )}
        <Button
          type="button"
          variant="link"
          className="h-auto self-start p-0 underline"
          onClick={() => onLegalEntity(without ? undefined : null)}
        >
          {without ? "Choose a Legal Entity instead" : words.without}
        </Button>
      </div>
      {legalEntityId === undefined ? (
        <p className="text-sm text-muted-foreground">
          Choose a Legal Entity first, to see who’s Connected to it.
        </p>
      ) : (
        counterparties && (
          <CounterpartyPicker
            // Another Legal Entity's are other choices.
            key={legalEntityId}
            field={field("counterparty")}
            counterparties={counterparties}
            label={words.who}
            chosen={counterparty}
            onChoose={onCounterparty}
            nobody={
              without
                ? "Every Worker and Account has a Legal Entity"
                : "Nobody is Connected to this Legal Entity"
            }
          />
        )
      )}
    </>
  );
}
