"use client";

import { accountPage, workerPage } from "@poc/chrome/record-pages";
import { CouldntLoad } from "@poc/ui/patterns/empty-state";
import { WhileLoading } from "@poc/ui/patterns/while-loading";
import { useQuery } from "@tanstack/react-query";

import { AdministratorSwitch } from "../../../components/administrator-switch";
import { FocusKept } from "../../../components/focus-kept";
import { GreyLines } from "../../../components/grey-lines";
import { OperationsTeams } from "../../../components/operations-teams";
import { RecordLinks } from "../../../components/record-links";
import { permissionsQuery, useLoadedUser } from "../../../lib/queries";
import { count, numbered } from "../../../lib/record-links";
import { useUserId } from "../../../lib/search";
import type { Permissions } from "../../../lib/users";

export default function PermissionsPage() {
  const id = useUserId();
  const { data: user } = useLoadedUser(id);
  const permissions = useQuery(permissionsQuery(id));

  // Before what it last had: who may do what must never be out of date.
  if (permissions.isError) {
    return (
      <FocusKept>
        <CouldntLoad
          noun={{ many: "their Permissions" }}
          part
          retrying={permissions.isFetching}
          onRetry={() => void permissions.refetch()}
        />
      </FocusKept>
    );
  }
  const loading = !permissions.data || !user;
  return (
    <WhileLoading
      loading={loading}
      label="Permissions"
      placeholder={loading && <GreyLines />}
      className="flex max-w-xl flex-col gap-6"
    >
      {!loading && (
        <>
          <AdministratorSwitch user={user} permissions={permissions.data} />
          <Owns permissions={permissions.data} />
          <OperationsTeams ids={permissions.data.operationsTeams} />
        </>
      )}
    </WhileLoading>
  );
}

/** Links are unnamed because Access has no Copies of these records (ADR 0017). */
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
