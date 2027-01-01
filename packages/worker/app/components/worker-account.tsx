import { accountPage } from "@poc/chrome/record-pages";
import { ShellLink } from "@poc/frame/react-router";
import { ArchivedBadge } from "@poc/ui/patterns/archived-badge";
import { Flag } from "@poc/ui/components/flag";
import { isCountry } from "@poc/ui/lib/countries";

import type { WorkerWithAccount } from "../data/workers.server";
import { unknownCopy } from "../lib/copies";

export function WorkerAccount({
  accountId,
  account,
  linked,
}: {
  accountId: string;
  account: WorkerWithAccount["account"];
  linked: boolean;
}) {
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
