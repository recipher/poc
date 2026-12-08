import { getUser } from "@poc/auth/react-router.server";
import { canUse } from "@poc/chrome/apps";
import { data, type RouterContextProvider } from "react-router";

import type { ServiceData } from "../data/service.server";

/**
 * Throws a 404 unless the request's User is an Administrator, who may use
 * Service. The root shows anyone else "Not permitted" in place of the page,
 * but a data request reaches a loader without it.
 */
export function requireAdministrator(
  context: Readonly<RouterContextProvider>,
): void {
  if (!canUse("service", getUser(context).roles)) {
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
