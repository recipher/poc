import { accountPage } from "@poc/chrome/record-pages";
import { ShellLink } from "@poc/frame/react-router";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { Flag } from "@poc/ui/components/flag";
import { isCountry } from "@poc/ui/lib/countries";

import type { WorkerWithAccount } from "../data/workers.server";
import { unknownCopy } from "../lib/copies";

/**
 * The Account a Worker works for: its flag and its name, marked if it's
 * Archived. The name links to the Account's page in Account through the
 * Shell when `linked`, as when the User may view it. "None" without one,
 * and "Unknown account" when Worker's Copy doesn't know it.
 */
export function WorkerAccount({
  accountId,
  account,
  linked,
}: Pick<WorkerWithAccount, "accountId" | "account"> & { linked: boolean }) {
  if (!accountId) return <>None</>;
  const name = account?.name ?? unknownCopy.account;

  return (
    <span className="flex flex-wrap items-center gap-2">
      {account && isCountry(account.country) && (
        <Flag
          country={account.country}
          decorative
          className="h-4 w-auto shrink-0"
        />
      )}
      {linked ? (
        <ShellLink {...accountPage(accountId)} className="underline">
          {name}
        </ShellLink>
      ) : (
        <span>{name}</span>
      )}
      {account?.archived && <ArchivedBadge />}
    </span>
  );
}
