import { Badge } from "@poc/ui/components/badge";
import { Input } from "@poc/ui/components/input";
import { Label } from "@poc/ui/components/label";
import { useId, useState } from "react";

import type { Counterparty } from "../data/files.server";
import { detailOf } from "../lib/counterparties";
import { counterpartyTypes } from "../lib/transfers";

/** The most it lists at once, before a search has to narrow them. */
const shownAtOnce = 50;

/**
 * Picks one of `counterparties`, each told apart by its email, Account and
 * Country, with none chosen beforehand. The one chosen stays listed whatever
 * is searched for, so it's never out of sight.
 */
export function CounterpartyPicker({
  label,
  counterparties,
  chosen,
  onChoose,
  nobody,
}: {
  /** What choosing one says, as "Who to". */
  label: string;
  counterparties: readonly Counterparty[];
  chosen?: Counterparty;
  onChoose: (counterparty: Counterparty) => void;
  /** What to say when there's nobody to choose from. */
  nobody: string;
}) {
  const id = useId();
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
  if (counterparties.length === 0) {
    return <p className="text-sm text-muted-foreground">{nobody}</p>;
  }
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="search"
        placeholder="Search by name or email"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        // Never the form's Next.
        onKeyDown={(event) => event.key === "Enter" && event.preventDefault()}
      />
      <div
        role="radiogroup"
        aria-label={label}
        className="max-h-96 divide-y overflow-y-auto rounded-md border"
      >
        {shown.map((each) => (
          <label
            key={`${each.type}:${each.id}`}
            className="flex cursor-pointer items-start gap-3 px-3 py-2.5 text-sm hover:bg-muted has-checked:bg-muted"
          >
            <input
              type="radio"
              name={`${id}-counterparty`}
              className="mt-1 accent-primary"
              checked={isChosen(each)}
              onChange={() => onChoose(each)}
            />
            <span className="min-w-0 flex-1">
              <span className="font-medium">{each.name}</span>
              <span className="block break-words text-muted-foreground">
                {detailOf(each)}
              </span>
            </span>
            <Badge variant="outline">{counterpartyTypes[each.type]}</Badge>
          </label>
        ))}
        {shown.length === 0 && (
          <p className="p-3 text-sm text-muted-foreground">Nobody matches.</p>
        )}
      </div>
      {shown.length < matching.length && (
        <p className="text-sm text-muted-foreground">
          Showing {shown.length} of {matching.length}. Search to find the rest.
        </p>
      )}
    </div>
  );
}
