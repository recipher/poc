import { administratorCheck, fgaReader, fgaReaderLink } from "@poc/fga";
import { routerFga } from "@poc/fga/react-router.server";
import { Resource } from "sst";

/**
 * The request's asker, bound to its User (ADR 0036): the Impersonated User's
 * while an Impersonation runs. The root's middleware sets it, and the
 * vendored `appGate` asks it.
 */
export { fgaContext } from "@poc/fga/react-router.server";

const link = fgaReaderLink(Resource, "TrackFga");

/**
 * Track's own read-only FGA client, a reader of `TrackFga` (`infra/fga.ts`):
 * the `track` client's on a deployed stage, the local OpenFGA's `dev`
 * store under `sst dev`. Undefined without the link.
 */
const client = link && fgaReader(link);

/**
 * Track's FGA (ADR 0036), through its own client: the root's middleware puts
 * `fga.asker(email)`, for the request's User, on the router context as
 * `fgaContext`. Without `TrackFga`, every question throws `FgaUnavailable`.
 */
export const fga = routerFga(client);

/**
 * Who may start an Impersonation, for `@poc/auth`'s `isAdministrator`: an
 * Administrator, as FGA says (ADR 0036), asked through Track's own client,
 * as the platform's Apps ask through theirs. Missing without `TrackFga`,
 * so Track then starts none.
 */
export const trackAdministratorCheck = client && administratorCheck(client);
