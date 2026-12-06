import { realtime } from "sst/aws/realtime";

import { topicFor } from "../index.ts";
import { verifyToken } from "./token.ts";

/** IoT drops each connection after an hour; the page then fetches a new token. */
const connectionLifetime = 3600;

/**
 * What a connection with `token` may do: subscribe to (and receive) its
 * App's topic and nothing else, never publish. Throws for an expired,
 * forged or other-App token, so IoT refuses the connection: returning no
 * grants would still let it connect.
 *
 * IoT asks again after `refreshAfterInSeconds` with the same token, long
 * expired by then, so that's set past the connection's hour: no refresh
 * happens in it.
 */
export function authorise(
  token: string,
  {
    secret,
    prefix,
    now = Date.now(),
  }: { secret: string; prefix: string; now?: number },
): realtime.AuthResult {
  const app = verifyToken(token, { secret, now });
  return {
    // Alphanumeric only, as IoT requires.
    principalId: app,
    disconnectAfterInSeconds: connectionLifetime,
    refreshAfterInSeconds: 86400,
    subscribe: [topicFor(prefix, app)],
    // No `publish`: SST's helper would add a statement for even an empty one.
  };
}

/** The `Nudges` link's parts the authoriser reads. */
export interface NudgesSecret {
  secret: string;
  topicPrefix: string;
}

/**
 * The `Realtime` authoriser's Lambda handler, on SST's helper. `link` is
 * read on each connection: `() => Resource.Nudges`.
 */
export function authorizerHandler(link: () => NudgesSecret) {
  return realtime.authorizer(async (token) => {
    const { secret, topicPrefix } = link();
    return authorise(token, { secret, prefix: topicPrefix });
  });
}
