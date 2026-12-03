import { redirect } from "react-router";

import type { Route } from "./+types/accounts-redirect";

/** The list lives at `/`: send `/accounts` there, keeping any search. */
export function loader({ request }: Route.LoaderArgs) {
  return redirect(`/${new URL(request.url).search}`);
}
