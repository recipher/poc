import {
  administratorCheck,
  type Asker,
  type CheckClient,
  fgaAsker,
  fgaReader,
  type AskOptions,
  fgaReaderLink,
} from "@poc/fga";
import {
  askFga,
  notPermittedStatus,
  notPermittedStatusText,
} from "@poc/fga/react-router.server";
import { data, type RouterContextProvider } from "react-router";
import { Resource } from "sst";

import { isAdministratorAs } from "../data/legal-entity-access.server";

/**
 * The request's asker, bound to its User (ADR 0036): the Impersonated User's
 * while an Impersonation runs. The root's middleware sets it, and the
 * vendored `appGate` asks it.
 */
export { fgaContext } from "@poc/fga/react-router.server";

let client: CheckClient | undefined;

/**
 * Entities' own read-only FGA client, a reader of `EntitiesFga`
 * (`infra/fga.ts`): the `entities` client's on a deployed stage, the local
 * OpenFGA's `dev` store under `sst dev`. Undefined without the link.
 */
function entitiesClient(): CheckClient | undefined {
  const link = fgaReaderLink(Resource, "EntitiesFga");
  if (!link) return undefined;
  client ??= fgaReader(link);
  return client;
}

/**
 * An asker for the User with `email`, through Entities' own client. Make
 * one per request: it remembers its answers for the request.
 */
export function entitiesAsker(email: string): Asker {
  const client = entitiesClient();
  if (!client) throw new Error("EntitiesFga isn't linked");
  return fgaAsker({ client, email });
}

/**
 * Who may start an Impersonation, for `@poc/auth`'s `isAdministrator`: an
 * Administrator, as FGA says (ADR 0036), asked through Entities' own client,
 * as the platform's Apps ask through theirs. Missing without `EntitiesFga`,
 * so Entities then starts none.
 */
export function entitiesAdministratorCheck():
  ((email: string) => Promise<boolean>) | undefined {
  const client = entitiesClient();
  return client && administratorCheck(client);
}

/**
 * Not permitted: the 403 the root's error boundary shows as `NotPermitted`,
 * for a page or write the request's User may not have.
 */
export function notPermitted(): never {
  throw data(null, {
    status: notPermittedStatus,
    statusText: notPermittedStatusText,
  });
}

/**
 * Whether the request's User is an Administrator: `administrator` on
 * `platform:poc` (ADR 0062), asked as the request's User, the Impersonated
 * one while an Impersonation runs, where `entitiesAdministratorCheck` asks
 * as the Session's own. Entities' App gate lets in more than
 * Administrators, so a page asks this itself before showing what only they
 * may see or do. Pass `{ mutation: true }` from an action. Throws a 503
 * when FGA doesn't answer, never a "no".
 */
export function isAdministrator(
  context: Readonly<RouterContextProvider>,
  options?: AskOptions,
): Promise<boolean> {
  return askFga(context, (asker) => isAdministratorAs(asker, options));
}

/**
 * Throws {@link notPermitted} unless the request's User is an
 * Administrator: for every page only an Administrator may see, by its
 * address too.
 */
export async function requireAdministrator(
  context: Readonly<RouterContextProvider>,
  options?: AskOptions,
): Promise<void> {
  if (!(await isAdministrator(context, options))) notPermitted();
}

/**
 * The same, for an action: every write in Entities is an Administrator's,
 * asked with `HIGHER_CONSISTENCY` (ADR 0036), so a former Administrator
 * can't act while FGA's reads lag.
 */
export function requireAdministratorToWrite(
  context: Readonly<RouterContextProvider>,
): Promise<void> {
  return requireAdministrator(context, { mutation: true });
}
