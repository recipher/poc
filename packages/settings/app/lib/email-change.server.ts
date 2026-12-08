import { toEmailKey } from "@poc/events";
import { currentRuntime, type Runtime } from "@poc/frame/isolation.server";
import type { NovuEnvironment } from "@poc/inbox/novu/api";
import { Resource } from "sst";

/**
 * Whether the Email change is off for the User with `email`, because the
 * stage signs in with the shared dev tenant (ADR 0031): unless infra says
 * the stage has its own (`SHARES_DEV_TENANT=false`, on `qa`), it's off.
 *
 * On a dev server only, `POC_EMAIL_CHANGE_FOR` (comma-separated emails)
 * turns it on for the Users it lists: e2e's flag, for its throwaway Users,
 * whom no stage has records for, at the stub that stands in for Auth0.
 */
export function sharesDevTenant(
  email: string,
  { env, dev }: Runtime = currentRuntime(),
): boolean {
  if (env.SHARES_DEV_TENANT === "false") return false;
  if (!dev) return true;
  const allowed = (env.POC_EMAIL_CHANGE_FOR ?? "")
    .split(",")
    .map(toEmailKey)
    .filter(Boolean);
  return !allowed.includes(toEmailKey(email));
}

/**
 * The `Novu` environment that emails the Email change's link: none on a
 * stage without Novu, where reading the missing link would throw.
 */
export function novuEnvironment(): NovuEnvironment | undefined {
  if (!("Novu" in Resource)) return undefined;
  const { apiUrl, secretKey } = Resource.Novu as NovuEnvironment;
  return { apiUrl, secretKey };
}

/**
 * Whether the stage's Novu sends email (the `Novu` link's `email`): off on
 * a stage without Novu, and on one infra doesn't list as sending email
 * (`infra/novu.ts`' `emailStages`). The Email change's link, and the
 * Notifications tab's Email column, need it.
 */
export function sendsEmail(): boolean {
  if (!("Novu" in Resource)) return false;
  return (Resource.Novu as { email?: boolean }).email === true;
}
