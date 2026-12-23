import {
  administratorCheck,
  type Asker,
  type CheckClient,
  fgaAsker,
  fgaReader,
  fgaReaderLink,
  platform,
} from "@poc/fga";
import { askFga } from "@poc/fga/react-router.server";
import type { RouterContextProvider } from "react-router";
import { Resource } from "sst";

/**
 * The request's asker, bound to its User (ADR 0036): the Impersonated User's
 * while an Impersonation runs. The root's middleware sets it, and the
 * vendored `appGate` asks it.
 */
export { fgaContext } from "@poc/fga/react-router.server";

let client: CheckClient | undefined;

/**
 * Track's own read-only FGA client, a reader of `TrackFga`
 * (`infra/fga.ts`): the `track` client's on a deployed stage, the local
 * OpenFGA's `dev` store under `sst dev`. Undefined without the link.
 */
function trackClient(): CheckClient | undefined {
  const link = fgaReaderLink(Resource, "TrackFga");
  if (!link) return undefined;
  client ??= fgaReader(link);
  return client;
}

/**
 * An asker for the User with `email`, through Track's own client. Make
 * one per request: it remembers its answers for the request.
 */
export function trackAsker(email: string): Asker {
  const client = trackClient();
  if (!client) throw new Error("TrackFga isn't linked");
  return fgaAsker({ client, email });
}

/**
 * Who may start an Impersonation, for `@poc/auth`'s `isAdministrator`: an
 * Administrator, as FGA says (ADR 0036), asked through Track's own client,
 * as the platform's Apps ask through theirs. Missing without `TrackFga`,
 * so Track then starts none.
 */
export function trackAdministratorCheck():
  ((email: string) => Promise<boolean>) | undefined {
  const client = trackClient();
  return client && administratorCheck(client);
}

/**
 * Whether the request's User is an Administrator, `administrator` on
 * `platform:poc`, asked as the request's User: for a page to show what
 * only they may see, such as the Notes tab. Throws a 503 when FGA doesn't
 * answer, never a "no".
 */
export function isAdministrator(
  context: Readonly<RouterContextProvider>,
): Promise<boolean> {
  return askFga(context, (asker) => asker.check(platform, "administrator"));
}
