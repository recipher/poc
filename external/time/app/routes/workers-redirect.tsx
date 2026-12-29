import { redirect } from "react-router";

import { sectionPaths } from "../lib/sections";

import type { Route } from "./+types/workers-redirect";

/** Time's old Worker list, `/workers`, is Team's: its query comes along. */
export function loader({ request }: Route.LoaderArgs) {
  throw redirect(sectionPaths.team + new URL(request.url).search);
}
