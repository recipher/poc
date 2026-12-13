import { redirect } from "react-router";

import { sectionPaths } from "../lib/sections";
import { sectionsOf } from "../lib/sections.server";

import type { Route } from "./+types/worker-redirect";

/**
 * An old Worker page, `/workers/:id`, is the Worker's page in Team, or My
 * time when they're the User's own. Team answers Not found for a Worker
 * the User may not manage.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  const { myTime } = await sectionsOf(context);
  if (params.id === myTime) throw redirect(sectionPaths.myTime);
  throw redirect(`${sectionPaths.team}/${params.id}`);
}
