import {
  administratorCheck,
  type Asker,
  type CheckClient,
  FgaUnavailable,
  fgaAsker,
  fgaClient,
} from "@poc/fga";
import { createContext, data } from "react-router";
import { Resource } from "sst";

/**
 * The request's asker, bound to its User (ADR 0036): the Impersonated User's
 * while an Impersonation runs. The root's middleware sets it.
 */
export const fgaContext = createContext<Asker>();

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

/** Why the root answers 503: FGA didn't answer, which is never a "no". */
export const fgaUnavailableStatus = 503;

/**
 * Whether the request's User may view the App `slug`: `can_view` on
 * `app:<slug>`, part of the Shell–App contract. When FGA doesn't answer,
 * throws a 503 for the error boundary, never a "no".
 */
export async function canView(asker: Asker, slug: string): Promise<boolean> {
  try {
    return await asker.check(`app:${slug}`, "can_view");
  } catch (error) {
    if (!(error instanceof FgaUnavailable)) throw error;
    throw data(null, {
      status: fgaUnavailableStatus,
      statusText: "FGA is unavailable",
    });
  }
}
