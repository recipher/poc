import {
  administratorCheck,
  type Asker,
  type CheckClient,
  fgaAsker,
  fgaReader,
  fgaReaderLink,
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
