"use client";

import { operationsTeamMembersPage } from "@poc/chrome/record-pages";
import { useQuery } from "@tanstack/react-query";

import { permissionsQuery } from "../lib/queries";
import { count, numbered } from "../lib/record-links";
import { RecordLinks } from "./record-links";

const TeamLinks = ({ ids }: { ids: string[] }) => (
  <RecordLinks
    links={numbered("Operations team", ids.map(operationsTeamMembersPage))}
  />
);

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
            They’re in {count(ids.length, "Operations team")}. What{" "}
            {ids.length === 1 ? "it" : "each"} lets them do depends on its Team
            kind.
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

/** Operations teams the User is still in, which a block leaves intact (ADR 0109). */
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
        They’re still in {count(ids.length, "Operations team")}. Blocking
        doesn’t remove them: do that on each team’s page.
      </p>
      <TeamLinks ids={ids} />
    </div>
  );
}
