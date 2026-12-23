// A User's Connections, which are Auth0's grants for the gateway and nothing
// else (ADR 0102). Settings lists and ends them, and Access ends a Blocked
// User's, each through its own Management API client, so the rule for which
// grants count is here, once. It depends on nothing, so any package may import
// it.

/**
 * One External agent's Connection: its client id at Auth0, and the grants it
 * rests on, nearly always one.
 */
export interface Connection {
  clientId: string;
  grantIds: string[];
}

/**
 * A call to `/api/v2/<path>` as the caller's own Management API client, which
 * needs {@link connectionScopes}. Answers with the response's JSON, if any,
 * and throws an error with Auth0's `status` for a refusal. It must give up,
 * and throw, once `signal` aborts.
 */
export type ManagementCall = (
  method: "GET" | "DELETE",
  path: string,
  signal?: AbortSignal,
) => Promise<unknown>;

/** What a Management API client must be granted to list and end Connections. */
export const connectionScopes = ["read:grants", "delete:grants"];

/** A grant as the Management API returns one: the fields read here. */
interface Grant {
  id: string;
  /** Auth0's spelling, unlike the query's `client_id`. */
  clientID: string;
  user_id: string;
  audience: string;
}

/** The most Auth0 gives at once. */
const perPage = 100;

/**
 * The Connections of the User with `userSub`: their grants for the gateway at
 * the address `gateway`, which is its audience. Auth0 is asked for those
 * alone, and what it answers is checked again, since a grant listed here may
 * be deleted.
 */
export async function connectionsOf(
  call: ManagementCall,
  { gateway, userSub }: { gateway: string; userSub: string },
): Promise<Connection[]> {
  const grantIds = new Map<string, string[]>();
  for (let page = 0; ; page += 1) {
    const query = new URLSearchParams({
      user_id: userSub,
      audience: gateway,
      page: String(page),
      per_page: String(perPage),
    });
    const grants = (await call("GET", `grants?${query}`)) as Grant[];
    for (const { id, clientID, user_id, audience } of grants) {
      if (user_id !== userSub || audience !== gateway) continue;
      grantIds.set(clientID, [...(grantIds.get(clientID) ?? []), id]);
    }
    if (grants.length < perPage) break;
  }
  return [...grantIds].map(([clientId, ids]) => ({ clientId, grantIds: ids }));
}

/**
 * Ends a Connection {@link connectionsOf} gave, by deleting its grants. One
 * already gone counts as deleted. Throws if Auth0 refuses, when some may be
 * left.
 */
export async function endConnection(
  call: ManagementCall,
  { grantIds }: Connection,
): Promise<void> {
  for (const id of grantIds) {
    try {
      await call("DELETE", `grants/${encodeURIComponent(id)}`);
    } catch (error) {
      if ((error as { status?: number }).status !== 404) throw error;
    }
  }
}

/**
 * How long {@link endConnections} waits for Auth0 in all, in ms: usually a
 * token, a list and one deletion. It must leave time, in its callers' 30 s,
 * for the rest of what they do.
 */
const endWaitMs = 5_000;

/**
 * Ends every Connection of the User with `userSub`, as {@link connectionsOf}
 * finds them; with none, it does nothing. If Auth0 refuses one it still ends
 * the rest, then throws the first refusal, so asking again ends what's left.
 * It throws too if Auth0 takes over 5 seconds in all, since what it's part of,
 * a block or an Email change, has been done by then and mustn't look failed.
 */
export async function endConnections(
  call: ManagementCall,
  of: { gateway: string; userSub: string },
): Promise<void> {
  const signal = AbortSignal.timeout(endWaitMs);
  const timely: ManagementCall = (method, path) => call(method, path, signal);
  const refusals: unknown[] = [];
  for (const connection of await connectionsOf(timely, of)) {
    try {
      await endConnection(timely, connection);
    } catch (error) {
      refusals.push(error);
    }
  }
  if (refusals.length > 0) throw refusals[0];
}
