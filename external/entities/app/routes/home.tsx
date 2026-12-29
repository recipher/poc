import { redirect } from "react-router";

import type { Route } from "./+types/home";

import { legalEntitiesPath } from "../lib/search";

/** Entities opens at its one live section: `/entities`, keeping any search. */
export function loader({ url }: Route.LoaderArgs) {
  return redirect(`${legalEntitiesPath}${url.search}`);
}

/**
 * Never drawn, as the loader always redirects, but it makes `/` a page, not
 * a resource route: so the App gate's refusal shows the root's error
 * boundary (Not permitted, or FGA unavailable) rather than its data as raw
 * JSON, which is how React Router answers a resource route's thrown `data()`.
 */
export default function Home() {
  return null;
}
