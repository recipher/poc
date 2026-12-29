import {
  connectionsOf,
  endConnections,
  type ManagementCall,
} from "@poc/gateway/connections";
import { Resource } from "sst";

import type { ManagementClient } from "./management-client.server";

/** How long checking a Blocked User's Connections waits for Auth0, in ms. */
const checkWaitMs = 5_000;

/**
 * Whether the Blocked User with `userSub` still has any Connections at Auth0
 * (ADR 0102): false on a stage without the gateway, which has no
 * `Connections` link, and undefined if Auth0 fails or stalls, logging why.
 */
export async function blockedUsersConnectionsRemaining(
  management: ManagementClient,
  userSub: string,
): Promise<boolean | undefined> {
  if (!("Connections" in Resource)) return false;
  const { gateway } = Resource.Connections;
  const signal = AbortSignal.timeout(checkWaitMs);
  const timely: ManagementCall = (method, path) =>
    management.call(method, path, signal);
  try {
    return (await connectionsOf(timely, { gateway, userSub })).length > 0;
  } catch (error) {
    console.error("Couldn't check a Blocked User's Connections", error);
    return undefined;
  }
}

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
