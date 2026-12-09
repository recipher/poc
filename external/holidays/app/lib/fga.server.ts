import {
  administratorCheck,
  type Asker,
  type CheckClient,
  fgaAsker,
  fgaClient,
} from "@poc/fga";
import { Resource } from "sst";

/**
 * The request's asker, bound to its User (ADR 0036): the Impersonated User's
 * while an Impersonation runs. The root's middleware sets it, and the
 * vendored `appGate` asks it.
 */
export { fgaContext } from "@poc/fga/react-router.server";

let client: CheckClient | undefined;

/**
 * An asker for the User with `email`, through Holidays' own read-only FGA
 * client, `HolidaysFga` (`infra/fga.ts`): the `holidays` client's on a
 * deployed stage, the local OpenFGA's `dev` store under `sst dev`. Make one
 * per request: it remembers its answers for the request.
 */
export function holidaysAsker(email: string): Asker {
  client ??= fgaClient(Resource.HolidaysFga);
  return fgaAsker({ client, email });
}

/**
 * Who may start an Impersonation, for `@poc/auth`'s `isAdministrator`: an
 * Administrator, as FGA says (ADR 0036), asked through Holidays' own client,
 * as the platform's Apps ask through theirs. Missing without `HolidaysFga`,
 * so Holidays then starts none.
 */
export function holidaysAdministratorCheck():
  ((email: string) => Promise<boolean>) | undefined {
  if (!("HolidaysFga" in Resource)) return undefined;
  client ??= fgaClient(Resource.HolidaysFga);
  return administratorCheck(client);
}
