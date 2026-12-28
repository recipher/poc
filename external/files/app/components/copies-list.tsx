import { Badge } from "@poc/ui/components/badge";
import type { ComponentProps } from "react";

import type { ReachableHolder } from "../data/files.server";
import { type CopiesState, copiesStateOf, copiesStates } from "../lib/copies";
import { ukTimeText } from "../lib/uk-time";
import { SettleCopies } from "./mistakes";

const variants: Record<CopiesState, ComponentProps<typeof Badge>["variant"]> = {
  deleted: "secondary",
  settled: "secondary",
  left: "destructive",
  cannotConfirm: "destructive",
  unanswered: "outline",
};

/**
 * Who downloaded the Misdelivery `id`, what's become of their copies, and
 * whom to contact outside Files. `settles` when the User may settle them.
 */
export function CopiesList({
  id,
  copies,
  settles,
  erased,
}: {
  id: string;
  /** Whether the Transfer was Erased. */
  erased: boolean;
  copies: readonly ReachableHolder[];
  settles: boolean;
}) {
  if (copies.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Nobody downloaded it, but they could have seen its title and file names.
      </p>
    );
  }
  return (
    <ul className="divide-y rounded-md border text-sm">
      {copies.map((holder) => (
        <Holder
          key={holder.person.id}
          id={id}
          holder={holder}
          settles={settles}
          erased={erased}
        />
      ))}
    </ul>
  );
}

function Holder({
  id,
  holder,
  settles,
  erased,
}: {
  id: string;
  erased: boolean;
  holder: ReachableHolder;
  settles: boolean;
}) {
  const { person, answer, settled, contact } = holder;
  const state = copiesStateOf(holder);
  const at =
    state === "settled"
      ? settled?.at
      : state === "left"
        ? undefined
        : answer?.at;
  return (
    <li className="flex flex-wrap items-center gap-3 px-3 py-2.5">
      <span className="min-w-0 flex-1 break-words">
        <span className="block font-medium">{person.name}</span>
        <span className="block text-muted-foreground">
          {contact ?? person.email}
        </span>
        {contact !== null && (
          <span className="block">
            No longer has access, so can’t answer in Files.
          </span>
        )}
        {answer?.note && (
          <span className="block whitespace-pre-wrap">{answer.note}</span>
        )}
        {state === "settled" && settled && (
          <span className="block whitespace-pre-wrap">
            Settled by {settled.by.name}
            {settled.note && `: ${settled.note}`}
          </span>
        )}
      </span>
      {at && <span className="text-muted-foreground">{ukTimeText(at)}</span>}
      <Badge variant={variants[state]}>{copiesStates[state]}</Badge>
      {settles && state !== "deleted" && state !== "settled" && (
        <SettleCopies id={id} person={person} erased={erased} />
      )}
    </li>
  );
}
