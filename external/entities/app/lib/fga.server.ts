import {
  administratorCheck,
  fgaReader,
  type AskOptions,
  fgaReaderLink,
} from "@poc/fga";
import {
  askFga,
  notPermittedStatus,
  notPermittedStatusText,
  routerFga,
} from "@poc/fga/react-router.server";
import { data, type RouterContextProvider } from "react-router";
import { Resource } from "sst";

import { isAdministratorAs } from "../data/legal-entity-access.server";

export { fgaContext } from "@poc/fga/react-router.server";

const link = fgaReaderLink(Resource, "EntitiesFga");

const client = link && fgaReader(link);

export const fga = routerFga(client);

export const entitiesAdministratorCheck = client && administratorCheck(client);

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
