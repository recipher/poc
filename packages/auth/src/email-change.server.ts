import { toEmailKey } from "@poc/events";
import { currentRuntime, type Runtime } from "@poc/frame/isolation.server";

/**
 * Whether saving a record's changed Owner email asks New Owner or Same
 * person (ADR 0042), for the record whose Owner is `ownerEmail`: only where
 * Settings offers the Email change, which `infra/` says with
 * `EMAIL_CHANGE_OFFERED=true` by Settings' own rule (a stage with its own
 * Auth0 tenant whose Novu sends email). Elsewhere, saving makes a New Owner.
 * Worker and Account ask it, and Settings' subscriber asks it again of each
 * request, so it starts what they asked for and drops nothing they did.
 *
 * On a dev server only, `POC_EMAIL_CHANGE_FOR` (comma-separated emails)
 * turns it on for the Owners it lists, as it does Settings' Email change:
 * e2e's flag, for the stub's throwaway Users.
 */
export function emailChangeOffered(
  ownerEmail: string,
  { env, dev }: Runtime = currentRuntime(),
): boolean {
  if (env.EMAIL_CHANGE_OFFERED === "true") return true;
  if (!dev) return false;
  const allowed = (env.POC_EMAIL_CHANGE_FOR ?? "")
    .split(",")
    .map(toEmailKey)
    .filter(Boolean);
  return allowed.includes(toEmailKey(ownerEmail));
}
