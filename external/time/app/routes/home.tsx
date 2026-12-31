import { UsersIcon } from "@heroicons/react/20/solid";
import { AppHeader } from "@poc/chrome/components/app-header";
import { askFga } from "@poc/fga/react-router.server";
import { EmptyState } from "@poc/ui/components/empty-state";
import { redirect } from "react-router";

import { hasApprovals } from "../lib/approval-access.server";
import { sectionPaths } from "../lib/sections";
import { sectionsOf } from "../lib/sections.server";

import type { Route } from "./+types/home";

export async function loader({ context }: Route.LoaderArgs) {
  const sections = await sectionsOf(context);
  if (sections.myTime) throw redirect(sectionPaths.myTime);
  if (sections.team) throw redirect(sectionPaths.team);
  if (sections.policies) throw redirect(sectionPaths.policies);
  if (await hasApprovals(context)) throw redirect(sectionPaths.approvals);
  return {
    hrTeamMember: await askFga(context, (asker) =>
      asker.check("app:worker", "hr_team_member"),
    ),
  };
}

export function meta() {
  return [{ title: "Time" }];
}

export default function Home({ loaderData }: Route.ComponentProps) {
  return (
    <div className="flex min-h-svh flex-col">
      <AppHeader label="Time" />
      <main className="flex flex-1 flex-col p-6">
        <EmptyState icon={UsersIcon}>
          {loaderData.hrTeamMember
            ? "Your HR teams cover no Workers yet."
            : "No Workers on your Accounts yet."}
        </EmptyState>
      </main>
    </div>
  );
}
