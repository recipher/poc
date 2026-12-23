import type { GatheredTools, ToolGatherer } from "@poc/tools/gather";

import type { ModelToolCall } from "./model.ts";
import { leftOutLine, noAccessLine } from "./tool-calls.ts";
import type { CredentialFor, ToolGathererOptions } from "./tools.ts";

/**
 * The whole reply to a Session that began before the Shell kept ID tokens,
 * so has nothing to prove its User to an App with (ADR 0091): no model is
 * called.
 */
export const signInAgainReply =
  "Sign in again before I can look things up for you: sign out from the menu under your name, sign back in, then ask me again.";

/**
 * The Tools for one reply: those gathered, the same for its every model
 * call, or, for a Session with no ID token, that its User must sign in
 * again first.
 */
export type ReplyTools =
  { kind: "gathered"; gathered: GatheredTools } | { kind: "sign in again" };

/** No Tools: the Assistant has no Apps to ask, or the Shell no key to sign with. */
const none: ReplyTools = {
  kind: "gathered",
  gathered: { tools: [], leftOut: [] },
};

/**
 * The Tools for one reply, asked of `gatherer` with the reply's User's
 * credential: none where there are no Apps to ask, or the Shell no key to
 * sign with. A Session with no ID token can't prove its User to any App,
 * so its reply is to sign in again.
 */
export async function replyTools({
  tools,
  gatherer,
  credential,
  userSub,
}: {
  tools: Omit<ToolGathererOptions, "now"> | undefined;
  gatherer: ToolGatherer | undefined;
  credential: CredentialFor;
  userSub: string;
}): Promise<ReplyTools> {
  if (!tools || !gatherer || tools.apps.length === 0) return none;
  const issued = await credential(tools.apps[0]);
  if (issued.kind === "credential") {
    return {
      kind: "gathered",
      gathered: await gatherer.gather(credential, userSub),
    };
  }
  return issued.reason === "no-id-token" ? { kind: "sign in again" } : none;
}

/**
 * The lines that go beside the Location of the User's latest turn: the
 * Apps the User has no access to, then the others whose Tools aren't on
 * offer.
 */
export function besideLines(gathered: GatheredTools): string[] {
  const noAccess = gathered.noAccess ?? [];
  return [
    ...noAccess.map(noAccessLine),
    ...gathered.leftOut
      .filter((app) => !noAccess.includes(app))
      .map(leftOutLine),
  ];
}

/** The Apps a turn's calls look in, each once, in the order first called. */
export function appsLookedIn(
  calls: ModelToolCall[],
  gathered: GatheredTools,
): string[] {
  return [
    ...new Set(
      calls.flatMap(
        ({ name }) =>
          gathered.tools.find((tool) => tool.name === name)?.app ?? [],
      ),
    ),
  ];
}
