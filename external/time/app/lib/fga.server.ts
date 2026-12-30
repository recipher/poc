import {
  administratorCheck,
  fgaReader,
  fgaReaderLink,
  fgaUserLister,
  unavailableUserLister,
  type UserLister,
} from "@poc/fga";
import { routerFga } from "@poc/fga/react-router.server";
import { createContext } from "react-router";
import { Resource } from "sst";

import { rememberedUsers } from "./remembered-users";

/**
 * The request's asker, bound to its User (ADR 0036): the Impersonated User's
 * while an Impersonation runs. The root's middleware sets it, and the
 * vendored `appGate` asks it.
 */
export { fgaContext } from "@poc/fga/react-router.server";

const link = fgaReaderLink(Resource, "TimeFga");

/**
 * Time's own read-only FGA client, a reader of `TimeFga` (`infra/fga.ts`):
 * the `time` client's on a deployed stage, the local OpenFGA's `dev`
 * store under `sst dev`. Undefined without the link.
 */
const client = link && fgaReader(link);

/**
 * Time's FGA (ADR 0036), through its own client: the root's middleware puts
 * `fga.asker(email)`, for the request's User, on the router context as
 * `fgaContext`. Without `TimeFga`, every question throws `FgaUnavailable`.
 */
export const fga = routerFga(client);

/** Who holds a relation, through the same client: ListUsers only reads. */
export const userLister = client
  ? fgaUserLister({ client })
  : unavailableUserLister();

/**
 * Who holds a relation (ListUsers), each answer kept for 5 minutes: for an
 * Administrator to see which requests nobody else can decide (ADR 0126).
 */
export const usersContext = createContext<UserLister>(
  client ? rememberedUsers(fgaUserLister({ client })) : unavailableUserLister(),
);

/**
 * Who may start an Impersonation, for `@poc/auth`'s `isAdministrator`: an
 * Administrator, as FGA says (ADR 0036), asked through Time's own client,
 * as the platform's Apps ask through theirs. Missing without `TimeFga`,
 * so Time then starts none.
 */
export const timeAdministratorCheck = client && administratorCheck(client);
