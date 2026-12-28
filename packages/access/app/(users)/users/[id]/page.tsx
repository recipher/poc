"use client";

import { accountPage, workerPage } from "@poc/chrome/record-pages";
import { ShellLink } from "@poc/frame/next";
import { useQuery } from "@tanstack/react-query";

import { AdministratorSwitch } from "../../../components/administrator-switch";
import { OperationsTeams } from "../../../components/operations-teams";
import { useShellOrigin } from "../../../components/signed-in";
import { permissionsQuery, useLoadedUser } from "../../../lib/queries";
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

/** "1 Worker", "2 Accounts": how many of `noun` there are. */
function count(n: number, noun: string) {
  return `${n} ${noun}${n === 1 ? "" : "s"}`;
}

/**
 * What the User owns, from FGA's `owner` tuples: counts, and each record an
 * unnamed link to its page in its App, since Access has no Copies of them
 * (ADR 0017). An Account's Owner sees their Accounts' Workers too, and an
 * Administrator everything.
 */
function Owns({ permissions }: { permissions: Permissions }) {
  const shellOrigin = useShellOrigin();
  const { workers, accounts } = permissions.owns;
  const owned = [
    ...workers.map((id, index) => ({
      key: `worker:${id}`,
      ...workerPage(id),
      label: `Worker ${index + 1}`,
    })),
    ...accounts.map((id, index) => ({
      key: `account:${id}`,
      ...accountPage(id),
      label: `Account ${index + 1}`,
    })),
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
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {owned.map(({ key, app, to, label }) => (
              <li key={key}>
                <ShellLink
                  shellOrigin={shellOrigin}
                  app={app}
                  to={to}
                  className="underline underline-offset-2"
                >
                  {label}
                </ShellLink>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="text-xs text-muted-foreground">
        Ownership comes from the Worker’s or Account’s email, and changes there.
      </p>
    </section>
  );
}
