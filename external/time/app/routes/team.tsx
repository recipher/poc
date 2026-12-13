import { Link } from "react-router";

import { notPermitted, sectionsOf } from "../lib/sections.server";

import type { Route } from "./+types/team";

/**
 * Team, for a User who may manage another Worker's time, or an
 * Administrator: anyone else is Not permitted.
 */
export async function loader({ context }: Route.LoaderArgs) {
  if (!(await sectionsOf(context)).team) notPermitted();
  return null;
}

export function meta() {
  return [{ title: "Team" }];
}

/**
 * Team: for now, its heading, and a way to today's Worker list until
 * Team's own list replaces it.
 */
export default function Team() {
  return (
    <main className="flex flex-1 flex-col gap-4 p-6">
      <h1 className="text-2xl font-semibold">Team</h1>
      <p className="text-sm text-muted-foreground">
        For now, your Workers are in{" "}
        <Link to="/workers" className="underline underline-offset-4">
          Workers
        </Link>
        .
      </p>
    </main>
  );
}
