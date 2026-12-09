import type { ServiceData } from "../data/service.server";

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
