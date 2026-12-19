import { UsersIcon } from "@heroicons/react/20/solid";
import { AppHeader } from "@poc/chrome/components/app-header";
import { EmptyState } from "@poc/ui/components/empty-state";
import { redirect } from "react-router";

import { sectionPaths } from "../lib/sections";
import { sectionsOf } from "../lib/sections.server";

import type { Route } from "./+types/home";

/**
 * `/` opens the first Section the User has, in the App header's order: My time off,
 * Team, Policies. A User with none, such as a Payroll manager, stays, to
 * the empty state.
 */
export async function loader({ context }: Route.LoaderArgs) {
  const sections = await sectionsOf(context);
  if (sections.myTime) throw redirect(sectionPaths.myTime);
  if (sections.team) throw redirect(sectionPaths.team);
  if (sections.policies) throw redirect(sectionPaths.policies);
  return null;
}

export function meta() {
  return [{ title: "Time" }];
}

/** Time for a User with no Section: its App header, and nothing of theirs to show. */
export default function Home() {
  return (
    <div className="flex min-h-svh flex-col">
      <AppHeader label="Time" />
      <main className="flex flex-1 flex-col p-6">
        <EmptyState icon={UsersIcon}>
          No workers on your accounts yet.
        </EmptyState>
      </main>
    </div>
  );
}
