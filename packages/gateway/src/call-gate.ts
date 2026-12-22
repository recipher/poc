import type { JWTPayload } from "jose";

import { emailClaim } from "@poc/auth/core/email-claim";
import { type Asker, platform, userObject } from "@poc/fga";

/**
 * Why a call was refused before any Tool ran.
 *
 * - `not_listed`: FGA says the User may not use External agents.
 * - `no_email`: the token carries no email, or none FGA can know a User by.
 * - `fga_unavailable`: FGA didn't answer, which is never a yes.
 */
export type CallRefusal = "not_listed" | "no_email" | "fga_unavailable";

/** What the External agent is told of each, for it to pass on to the User. */
export const refusalText: Record<CallRefusal, string> = {
  not_listed:
    "This User isn't on the list of people who may use this from an AI application yet, so the call was refused. Nothing is broken, and connecting again won't help: whoever runs the product has to add them.",
  no_email:
    "The call was refused because this connection doesn't carry the User's email, so what they may see can't be checked. If it keeps happening, the User should disconnect and connect again.",
  fga_unavailable:
    "The call was refused because what this User may see couldn't be checked just now. Nothing was looked up. Try again in a few minutes.",
};

/** The email in a token's claims, if it's one FGA can know a User by. */
function emailOf(claims: JWTPayload): string | undefined {
  const email = claims[emailClaim];
  if (typeof email !== "string") return undefined;
  try {
    userObject(email);
    return email;
  } catch {
    return undefined;
  }
}

/**
 * Asks FGA, afresh for each call, whether the User a token names may use
 * External agents (ADR 0102). Gives why not, or undefined if they may.
 * Never rejects.
 */
export function callGate(
  asker: (email: string) => Asker,
): (claims: JWTPayload) => Promise<CallRefusal | undefined> {
  return async (claims) => {
    const email = emailOf(claims);
    if (!email) return "no_email";
    try {
      const may = await asker(email).check(platform, "can_use_external_agents");
      return may ? undefined : "not_listed";
    } catch {
      // The asker logs what FGA didn't answer.
      return "fga_unavailable";
    }
  };
}
