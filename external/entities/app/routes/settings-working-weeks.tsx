import { WorkingWeeksGrid } from "../components/working-weeks-grid";
import { entitiesDataContext } from "../data/legal-entities.server";

import type { Route } from "./+types/settings-working-weeks";

/** The Working weeks listed, by the Country's name. */
export async function loader({ context }: Route.LoaderArgs) {
  return {
    workingWeeks: await context.get(entitiesDataContext).listWorkingWeeks(),
  };
}

/**
 * Settings' Working weeks tab: the grid of the Countries an Administrator
 * has set. Any Country not listed works Monday to Friday (ADR 0053).
 */
export default function SettingsWorkingWeeks({
  loaderData,
}: Route.ComponentProps) {
  return <WorkingWeeksGrid workingWeeks={loaderData.workingWeeks} />;
}
