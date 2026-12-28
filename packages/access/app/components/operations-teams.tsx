"use client";

import { operationsTeamMembersPage } from "@poc/chrome/record-pages";
import { ShellLink } from "@poc/frame/next";
import { useQuery } from "@tanstack/react-query";

import { permissionsQuery } from "../lib/queries";
import { useShellOrigin } from "./signed-in";

/** "1 Operations team", "2 Operations teams". */
function count(n: number) {
  return `${n} Operations team${n === 1 ? "" : "s"}`;
}

/**
 * Each of the Operations teams `ids`, an unnamed link to its Members tab in
 * Entities, where a member is removed: Access has no Copies to name them
 * from (ADR 0017).
 */
function TeamLinks({ ids }: { ids: string[] }) {
  const shellOrigin = useShellOrigin();
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
      {ids.map((id, index) => (
        <li key={id}>
          <ShellLink
            shellOrigin={shellOrigin}
            {...operationsTeamMembersPage(id)}
            className="underline underline-offset-2"
          >
            {`Operations team ${index + 1}`}
          </ShellLink>
        </li>
      ))}
    </ul>
  );
}

/** On a User's Permissions tab: the Operations teams they're a member of. */
export function OperationsTeams({ ids }: { ids: string[] }) {
  return (
    <section
      aria-labelledby="operations-teams-heading"
      className="flex flex-col gap-2"
    >
      <h3 id="operations-teams-heading" className="font-medium">
        Operations teams
      </h3>
      {ids.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          They aren’t in any Operations team.
        </p>
      ) : (
        <>
          <p className="text-sm">
            {count(ids.length)}, whose files they can open
          </p>
          <TeamLinks ids={ids} />
        </>
      )}
      <p className="text-xs text-muted-foreground">
        Members are added and removed on the team’s page in Entities.
      </p>
    </section>
  );
}

/**
 * In the Block dialog: the Operations teams the User with `id` is still in,
 * which a block leaves them in (ADR 0109), read afresh as the dialog opens.
 * Nothing for someone in none. Says so if FGA couldn't say, so that isn't
 * taken for none.
 */
export function StillInOperationsTeams({ id }: { id: string }) {
  const { data: permissions, error } = useQuery(permissionsQuery(id));
  if (error) {
    return (
      <p className="text-sm">
        Couldn’t check which Operations teams they’re in. Blocking doesn’t
        remove them from any.
      </p>
    );
  }
  if (!permissions) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Checking which Operations teams they’re in…
      </p>
    );
  }
  const ids = permissions.operationsTeams;
  if (ids.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm">
        They’re still in {count(ids.length)}. Blocking doesn’t remove them: do
        that on each team’s page.
      </p>
      <TeamLinks ids={ids} />
    </div>
  );
}
