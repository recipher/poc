import {
  administratorCheck,
  fgaReader,
  fgaReaderLink,
  fgaUserLister,
  unavailableUserLister,
} from "@poc/fga";
import { routerFga } from "@poc/fga/react-router.server";
import { Resource } from "sst";

/**
 * The request's asker, bound to its User (ADR 0036): the Impersonated User's
 * while an Impersonation runs. The root's middleware sets it, and the
 * vendored `appGate` asks it.
 */
export { fgaContext } from "@poc/fga/react-router.server";

const link = fgaReaderLink(Resource, "FilesFga");

/**
 * Files' own read-only FGA client, a reader of `FilesFga` (`infra/fga.ts`):
 * the `files` client's on a deployed stage, the local OpenFGA's `dev`
 * store under `sst dev`. Undefined without the link.
 */
const client = link && fgaReader(link);

/**
 * Files' FGA (ADR 0036), through its own client: the root's middleware puts
 * `fga.asker(email)`, for the request's User, on the router context as
 * `fgaContext`. Without `FilesFga`, every question throws `FgaUnavailable`.
 */
export const fga = routerFga(client);

/** Who can open a Counterparty's files, or a Transfer, asked through the same client. */
export const filesUserLister = client
  ? fgaUserLister({ client })
  : unavailableUserLister();

/**
 * Who may start an Impersonation, for `@poc/auth`'s `isAdministrator`: an
 * Administrator, as FGA says (ADR 0036), asked through Files' own client,
 * as the platform's Apps ask through theirs. Missing without `FilesFga`,
 * so Files then starts none.
 */
export const filesAdministratorCheck = client && administratorCheck(client);
