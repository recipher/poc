"use client";

import { accountPage, workerPage } from "@poc/chrome/record-pages";
import { useQuery } from "@tanstack/react-query";

import { AdministratorSwitch } from "../../../components/administrator-switch";
import { OperationsTeams } from "../../../components/operations-teams";
import { RecordLinks } from "../../../components/record-links";
import { permissionsQuery, useLoadedUser } from "../../../lib/queries";
import { count, numbered } from "../../../lib/record-links";
import { useUserId } from "../../../lib/search";
import type { Permissions } from "../../../lib/users";

/**
 * A User's Permissions tab, the page at their own address, `/users/<id>`,
 * under the header their page's layout gives them: what FGA gives them,
 * read afresh each time it opens. Whether they're an Administrator, as a
 * switch, what they own, and their Operations teams. Every Administrator can read it, on every
 * User.
 */
export default function PermissionsPage() {
  const id = useUserId();
  const { data: user } = useLoadedUser(id);
  const { data: permissions, error } = useQuery(permissionsQuery(id));

  if (error) {
    return (
      <p role="alert" className="text-destructive">
        Couldn’t load permissions: {error.message}
      </p>
    );
  }
  if (!permissions || !user) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Loading permissions…
      </p>
    );
  }
  return (
    <div className="flex max-w-xl flex-col gap-6">
      <AdministratorSwitch user={user} permissions={permissions} />
      <Owns permissions={permissions} />
      <OperationsTeams ids={permissions.operationsTeams} />
    </div>
  );
}

/**
 * What the User owns, from FGA's `owner` tuples: counts, and each record an
 * unnamed link to its page in its App, since Access has no Copies of them
 * (ADR 0017). An Account's Owner sees their Accounts' Workers too, and an
 * Administrator everything.
 */
function Owns({ permissions }: { permissions: Permissions }) {
  const { workers, accounts } = permissions.owns;
  const owned = [
    ...numbered("Worker", workers.map(workerPage)),
    ...numbered("Account", accounts.map(accountPage)),
  ];
  const counts = [
    workers.length > 0 && count(workers.length, "Worker"),
    accounts.length > 0 && count(accounts.length, "Account"),
  ].filter(Boolean);

  return (
    <section aria-labelledby="owns-heading" className="flex flex-col gap-2">
      <h3 id="owns-heading" className="font-medium">
        Owns
      </h3>
      {permissions.administrator && (
        <p className="text-sm text-muted-foreground">
          As an Administrator, they see every Worker and Account.
        </p>
      )}
      {owned.length === 0 ? (
        !permissions.administrator && (
          <p className="text-sm text-muted-foreground">
            Nothing: they see no Workers or Accounts.
          </p>
        )
      ) : (
        <>
          <p className="text-sm">
            {counts.join(", ")}
            {accounts.length > 0 && ", and their Accounts’ Workers"}
          </p>
          <RecordLinks links={owned} />
        </>
      )}
      <p className="text-xs text-muted-foreground">
        Ownership comes from the Worker’s or Account’s email, and changes there.
      </p>
    </section>
  );
}
