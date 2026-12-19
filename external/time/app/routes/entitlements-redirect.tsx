import { redirect } from "react-router";

import { sectionPaths } from "../lib/sections";

import type { Route } from "./+types/entitlements-redirect";

/** Keep bookmarks to the former Entitlements Section under Policies, including the chosen Worker and view. */
export function loader({ request }: Route.LoaderArgs) {
  throw redirect(sectionPaths.entitlements + new URL(request.url).search);
}
