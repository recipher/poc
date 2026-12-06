/**
 * `@poc/nudge`'s React Router adapter, on the server: the resource route
 * that gives a page a token to hear its App's Nudges.
 */
import { getUser } from "@poc/auth/react-router.server";
import type { RouterContextProvider } from "react-router";

import { topicFor, type NudgeGrant, type NudgingApp } from "./index.ts";
import { nudgeLinks, type NudgeLinks } from "./server/links.ts";
import { mintToken } from "./server/token.ts";

export type { NudgeLinks } from "./server/links.ts";
export type { NudgeGrant } from "./index.ts";

/**
 * The loader of an App's token route (`/nudges/token`), as a resource
 * route: `export const loader = nudgeTokenLoader("account");`.
 *
 * It answers only a live Session: the root's auth middleware runs first,
 * and answers a signed-out request (or a recorded sign-out) itself, so this
 * never runs for one. Without the `Realtime`, `Nudges` and `NudgesSecret` links there's
 * nothing to connect to, and it answers 404. Not under `/auth/`, which the
 * middleware lets through signed out.
 */
export function nudgeTokenLoader(
  app: NudgingApp,
  links: () => NudgeLinks | undefined = nudgeLinks,
) {
  return ({ context }: { context: Readonly<RouterContextProvider> }) => {
    // Throws past a middleware that let a signed-out request through.
    getUser(context);
    const linked = links();
    if (!linked) return new Response(null, { status: 404 });
    const { realtime, nudges, nudgesSecret } = linked;
    const grant: NudgeGrant = {
      token: mintToken({ app, secret: nudgesSecret.secret }),
      url: `wss://${realtime.endpoint}/mqtt?x-amz-customauthorizer-name=${encodeURIComponent(realtime.authorizer)}`,
      topic: topicFor(nudges.topicPrefix, app),
    };
    return Response.json(grant, { headers: { "Cache-Control": "no-store" } });
  };
}
