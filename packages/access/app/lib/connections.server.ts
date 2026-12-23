import { endConnections } from "@poc/gateway/connections";
import { Resource } from "sst";

import type { ManagementClient } from "./management-client.server";

/**
 * Ends every Connection of the Blocked User with `userSub`, so unblocking
 * them brings none back (ADR 0102), answering whether it could: true with
 * none left, and on a stage without the gateway, which has no
 * `Connections` link. If Auth0 fails or stalls, it logs why, and some may be
 * left.
 */
export async function endBlockedUsersConnections(
  management: ManagementClient,
  userSub: string,
): Promise<boolean> {
  if (!("Connections" in Resource)) return true;
  const { gateway } = Resource.Connections;
  try {
    await endConnections(management.call, { gateway, userSub });
    return true;
  } catch (error) {
    console.error("Couldn't end a Blocked User's Connections", error);
    return false;
  }
}
