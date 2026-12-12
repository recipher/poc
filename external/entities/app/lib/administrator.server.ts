import { type AskOptions, platform } from "@poc/fga";
import {
  askFga,
  notPermittedStatus,
  notPermittedStatusText,
} from "@poc/fga/react-router.server";
import { data, type RouterContextProvider } from "react-router";

/**
 * Whether the request's User is an Administrator: `administrator` on
 * `platform:poc` (ADR 0062). Entities' App gate lets in more than
 * Administrators, so a page asks this itself before showing what only they
 * may see or do. Pass `{ mutation: true }` from an action. Throws a 503
 * when FGA doesn't answer, never a "no".
 */
export function isAdministrator(
  context: Readonly<RouterContextProvider>,
  options?: AskOptions,
): Promise<boolean> {
  return askFga(context, (asker) =>
    asker.check(platform, "administrator", options),
  );
}

/**
 * Throws Not permitted, the 403 the root's error boundary shows as
 * `NotPermitted`, unless the request's User is an Administrator: for every
 * write, asked with `HIGHER_CONSISTENCY` (ADR 0036), and every page only an
 * Administrator may see, by its address too.
 */
export async function requireAdministrator(
  context: Readonly<RouterContextProvider>,
  { mutation = false }: AskOptions = {},
): Promise<void> {
  if (await isAdministrator(context, { mutation })) return;
  throw data(null, {
    status: notPermittedStatus,
    statusText: notPermittedStatusText,
  });
}

/**
 * The same, for an action: every write in Entities is an Administrator's,
 * asked with `HIGHER_CONSISTENCY`, so a former Administrator can't act while
 * FGA's reads lag.
 */
export function requireAdministratorToWrite(
  context: Readonly<RouterContextProvider>,
): Promise<void> {
  return requireAdministrator(context, { mutation: true });
}
