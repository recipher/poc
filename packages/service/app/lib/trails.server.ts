import type { ServiceData } from "../data/service.server";

export async function nameOf(
  service: Pick<ServiceData, "user">,
  sub: string,
): Promise<string> {
  return (await service.user(sub))?.name ?? sub;
}
