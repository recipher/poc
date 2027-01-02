import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import { RadioGroup, RadioGroupItem } from "@poc/ui/components/radio-group";
import { EmptyState, NoMatch } from "@poc/ui/patterns/empty-state";
import { UserIcon } from "@heroicons/react/20/solid";
import { useRef, useState } from "react";

import type { Counterparty } from "../data/files.server";
import { detailOf } from "../lib/counterparties";
import { counterpartyNoun } from "../lib/nouns";
import { counterpartyKey } from "../lib/recipient-address";
import { counterpartyTypes } from "../lib/transfers";
import type { FieldProps } from "./save-form";

const shownAtOnce = 50;

/**
 * Chooses a Counterparty from a list that's searched as it grows long. A
 * `Combobox` has no room for the email and type that tell two of a name apart.
 */
export function CounterpartyPicker({
  field,
  label,
  counterparties,
  chosen,
  onChoose,
  nobody,
}: {
  field: FieldProps;
  label: string;
  counterparties: readonly Counterparty[];
  chosen?: Counterparty;
  onChoose: (counterparty: Counterparty) => void;
  nobody: string;
}) {
  const box = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState("");
  const wanted = search.trim().toLowerCase();
  const isChosen = (each: Counterparty) =>
    each.type === chosen?.type && each.id === chosen.id;
  const matching = counterparties.filter(
    (each) =>
      isChosen(each) ||
      `${each.name} ${detailOf(each)}`.toLowerCase().includes(wanted),
  );
  const shown = matching.filter((each, i) => i < shownAtOnce || isChosen(each));
  return (
    <FormField {...field} group label={label}>
      {(control) =>
        counterparties.length === 0 ? (
          <EmptyState icon={UserIcon} className="rounded-md border py-8">
            {nobody}
          </EmptyState>
        ) : (
          <div className="flex flex-col gap-2">
            <Input
              ref={box}
              type="search"
              aria-label={`${label}: search by name or email`}
              placeholder="Search by name or email"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              // Never the form's Next.
              onKeyDown={(event) =>
                event.key === "Enter" && event.preventDefault()
              }
            />
            {shown.length === 0 ? (
              <div className="rounded-md border">
                <NoMatch
                  noun={counterpartyNoun}
                  query={search}
                  onClear={() => {
                    setSearch("");
                    box.current?.focus();
                  }}
                />
              </div>
            ) : (
              <RadioGroup
                {...control}
                name={field.name}
                required
                value={chosen ? counterpartyKey(chosen) : null}
                onValueChange={(key) => {
                  const found = shown.find(
                    (each) => counterpartyKey(each) === key,
                  );
                  if (found) onChoose(found);
                }}
                className="max-h-96 gap-0 divide-y overflow-y-auto rounded-md border py-0"
              >
                {shown.map((each) => (
                  <RadioGroupItem
                    key={counterpartyKey(each)}
                    value={counterpartyKey(each)}
                    hint={[counterpartyTypes[each.type], detailOf(each)]
                      .filter(Boolean)
                      .join(" · ")}
                    className="cursor-pointer gap-3 px-3 py-2.5 wrap-anywhere hover:bg-muted has-data-[state=checked]:bg-muted"
                  >
                    <span className="font-medium">{each.name}</span>
                  </RadioGroupItem>
                ))}
              </RadioGroup>
            )}
            {shown.length < matching.length && (
              <p className="text-sm text-muted-foreground">
                Showing {shown.length} of {matching.length}. Search to find the
                rest.
              </p>
            )}
          </div>
        )
      }
    </FormField>
  );
}
