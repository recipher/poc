import { ChevronDownIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@poc/ui/components/dropdown-menu";
import { Link } from "react-router";

import type { CounterpartyPage } from "../data/files.server";
import { withRecipient } from "../lib/recipient-address";

export function NewWith({
  label,
  path,
  newWith,
  variant,
}: {
  label: string;
  path: string;
  newWith: CounterpartyPage["newWith"];
  variant?: "outline";
}) {
  const [only, ...others] = newWith;
  if (!only) return null;
  if (others.length === 0) {
    return (
      <Button variant={variant} asChild>
        <Link to={withRecipient(path, only.recipient)}>{label}</Link>
      </Button>
    );
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant={variant}>
          {label}
          <ChevronDownIcon aria-hidden className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto">
        <DropdownMenuLabel>
          {only.recipient.legalEntityId
            ? "Which Legal Entity is it about?"
            : "Which of your teams is it from?"}
        </DropdownMenuLabel>
        {newWith.map(({ name, recipient }) => (
          <DropdownMenuItem
            key={recipient.legalEntityId ?? recipient.operationsTeamId}
            asChild
          >
            <Link to={withRecipient(path, recipient)}>{name}</Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
