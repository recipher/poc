import { ShellLink } from "@poc/frame/react-router";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { Flag } from "@poc/ui/components/flag";
import { isCountry } from "@poc/ui/lib/countries";

import type { FoundWorker } from "../data/workers.server";

export function WorkerAccount({
  worker: { accountId, account },
  linked,
}: {
  worker: FoundWorker;
  linked: boolean;
}) {
  const name = account?.name ?? "Unknown Account";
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
        <ShellLink
          app="account"
          to={`/accounts/${accountId}`}
          className="underline"
        >
          {name}
        </ShellLink>
      ) : (
        <span>{name}</span>
      )}
      {account?.archived && <ArchivedBadge />}
    </span>
  );
}
