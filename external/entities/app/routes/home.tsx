import { redirect } from "react-router";

import type { Route } from "./+types/home";

/** Entities opens at its one live section: `/entities`, keeping any search. */
export function loader({ url }: Route.LoaderArgs) {
  return redirect(`/entities${url.search}`);
}
