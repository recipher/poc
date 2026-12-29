import { UsersIcon } from "@heroicons/react/20/solid";
import { AppHeader } from "@poc/chrome/components/app-header";
import { EmptyState } from "@poc/ui/components/empty-state";
import { redirect } from "react-router";

import { sectionPaths } from "../lib/sections";
import { sectionsOf } from "../lib/sections.server";

import type { Route } from "./+types/home";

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
