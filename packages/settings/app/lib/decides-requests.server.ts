import { type Asker, FgaUnavailable, platform } from "@poc/fga";

/** Whoever holds one of these may decide some Worker's requests (ADR 0126). */
const deciders = [
  // Told of a request nobody else can decide.
  { object: platform, relation: "administrator" },
  // An Account Owner.
  { object: "app:account", relation: "member" },
  { object: "app:worker", relation: "workforce_manager" },
  { object: "app:worker", relation: "hr_manager" },
  { object: "app:worker", relation: "hr_team_member" },
];

/**
 * Whether `asker`'s User may decide some requests for Time off, by the roles
 * they hold: whether they're offered the Notification preference for those.
 * One BatchCheck, not a list of the Workers they decide for, so an Account
 * Owner counts before their Account has any. False when FGA doesn't answer:
 * the root loader never fails for it.
 */
export async function decidesRequests(asker: Asker): Promise<boolean> {
  try {
    return (await asker.checkEach(deciders)).includes(true);
  } catch (error) {
    if (error instanceof FgaUnavailable) return false;
    throw error;
  }
}
