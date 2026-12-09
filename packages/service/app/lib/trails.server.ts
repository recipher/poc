import { mayView } from "@poc/fga/react-router.server";
import { data, type RouterContextProvider } from "react-router";

import type { ServiceData } from "../data/service.server";

/**
 * Throws a 404 unless FGA says the request's User may view Service (an
 * Administrator: ADR 0036), or a 503 when FGA doesn't answer. The root
 * shows anyone else "Not permitted" in place of the page, but a data
 * request reaches a loader without it.
 */
export async function requireServiceViewer(
  context: Readonly<RouterContextProvider>,
): Promise<void> {
  if (!(await mayView(context, "service"))) {
    throw data(null, { status: 404 });
  }
}

/**
 * The User `sub`'s name, looked up through `ServiceManagement`, or the
 * `sub` if the lookup gives nothing.
 */
export async function nameOf(
  service: Pick<ServiceData, "user">,
  sub: string,
): Promise<string> {
  return (await service.user(sub))?.name ?? sub;
}
