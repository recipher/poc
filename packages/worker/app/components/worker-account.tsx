import { ShellLink } from "@poc/frame/react-router";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { Flag } from "@poc/ui/components/flag";
import { countries, type Country } from "@poc/ui/lib/countries";

import type { WorkerWithAccount } from "../data/workers.server";

const isCountry = (code: string): code is Country =>
  (countries as readonly string[]).includes(code);

/**
 * The Account a Worker works for: its flag and its name, linked to its page
 * in Account through the Shell, marked if it's Archived. "None" without
 * one, and "Unknown account", still linked, when Worker's Copy doesn't know
 * it.
 */
export function WorkerAccount({
  accountId,
  account,
}: Pick<WorkerWithAccount, "accountId" | "account">) {
  if (!accountId) return <>None</>;

  return (
    <span className="flex flex-wrap items-center gap-2">
      {account && isCountry(account.country) && (
        <Flag
          country={account.country}
          decorative
          className="h-4 w-auto shrink-0"
        />
      )}
      <ShellLink
        app="account"
        to={`/accounts/${accountId}`}
        className="underline"
      >
        {account?.name ?? "Unknown account"}
      </ShellLink>
      {account?.archived && <ArchivedBadge />}
    </span>
  );
}
