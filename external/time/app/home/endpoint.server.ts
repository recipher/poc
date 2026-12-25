// What stands in front of `GET /home`, the one endpoint Home's server reads
// Time by (ADR 0107): the root's middleware wrapped at that path alone, as
// `@poc/tools`' `toolEndpoints` wraps it at the Tools'. Apart from the
// Tools', whose endpoints never take Home's credential.
import {
  type CheckedCredential,
  impersonationContext,
  sidContext,
  userContext,
} from "@poc/auth/react-router.server";
import { FgaUnavailable } from "@poc/fga";
import { credentialHeader } from "@poc/tools";
import {
  createContext,
  type MiddlewareFunction,
  type RouterContextProvider,
} from "react-router";

type Middleware = MiddlewareFunction<Response>;

/** Why `GET /home` answered nothing: what the Tools' envelope says of the same. */
interface HomeError {
  error: "credential" | "maintenance" | "unavailable";
  /** Only under Maintenance, which tells it from an outage. */
  maintenance?: true;
}

/** An answer of `GET /home`'s: JSON, never cached, as it's about one User. */
function json(body: unknown, status = 200, headers?: HeadersInit): Response {
  const all = new Headers(headers);
  all.set("Cache-Control", "no-store");
  return Response.json(body, { status, headers: all });
}

const refusedWith = (status: number, error: HomeError, headers?: HeadersInit) =>
  json(error, status, headers);
const noCredential = () => refusedWith(401, { error: "credential" });
const unavailable = () => refusedWith(503, { error: "unavailable" });

/**
 * Whether this request's User came from Home's credential. Only `signIn`
 * sets it, so one that reached the route any other way (by a Session, as
 * `/home.data`) is refused by the route itself.
 */
const homeCheckedContext = createContext(false);

/**
 * Whether `pathname`, as the request has it, is `/home` as React Router
 * matches it: in any case, percent-decoded, with or without a trailing
 * slash. Never `/home.data`, a request for a page's data.
 */
function isHomePath(pathname: string): boolean {
  const [empty, home = "", slash, ...deeper] = pathname.split("/");
  if (empty !== "" || slash || deeper.length > 0) return false;
  try {
    return decodeURIComponent(home).toLowerCase() === "home";
  } catch {
    return false;
  }
}

/** `home` at `/home`, `others` anywhere else, by the request's own path. */
const atHome =
  (home: Middleware) =>
  (others: Middleware): Middleware =>
  (args, next) =>
    isHomePath(new URL(args.request.url).pathname)
      ? home(args, next)
      : others(args, next);

/**
 * `GET /home`'s three wrappers of the root's middleware, and its loader's:
 *
 * - `maintenance` answers Maintenance (ADR 0048) as a marked 503, not the
 *   page;
 * - `signIn` checks Home's credential by `checkHomeCredential` in place of
 *   sign-in, never reading a Session cookie, and puts its User, `sid` and
 *   Impersonation in context as sign-in would;
 * - `gate` asks nothing: what a summary holds is asked of FGA as it's read,
 *   so a User with nothing in Time gets an empty answer, not a refusal;
 * - `answer` runs `read` for a request whose credential was checked, with a
 *   503 where FGA doesn't answer.
 */
export function homeEndpoint({
  slug,
  checkHomeCredential,
}: {
  slug: string;
  checkHomeCredential: (credential: string) => Promise<CheckedCredential>;
}) {
  return {
    maintenance: (others: Middleware): Middleware =>
      atHome(async (args, next) => {
        let open = false;
        const response = await others(args, () => {
          open = true;
          return next();
        });
        if (open || !response) return response;
        const retryAfter = response.headers.get("Retry-After");
        return refusedWith(
          503,
          { error: "maintenance", maintenance: true },
          retryAfter ? { "Retry-After": retryAfter } : undefined,
        );
      })(others),

    signIn: atHome(async ({ request, context }, next) => {
      const credential = request.headers.get(credentialHeader);
      if (!credential) return noCredential();
      const checked = await checkHomeCredential(credential);
      if (checked.kind === "refused") {
        // Why, and never the credential.
        console.warn(
          `${slug}'s /home refused a credential: ${checked.reason}.`,
        );
        // Time's or the platform's trouble, not the credential's.
        return checked.reason === "unavailable" ||
          checked.reason === "not-configured"
          ? unavailable()
          : noCredential();
      }
      context.set(homeCheckedContext, true);
      context.set(userContext, checked.user);
      context.set(sidContext, checked.sid ?? null);
      context.set(impersonationContext, {
        offered: false,
        impersonator: checked.impersonator,
      });
      return next();
    }),

    gate: atHome((_, next) => next()),

    async answer(
      context: Readonly<RouterContextProvider>,
      read: () => Promise<unknown>,
    ): Promise<Response> {
      if (!context.get(homeCheckedContext)) return noCredential();
      try {
        return json(await read());
      } catch (error) {
        if (!(error instanceof FgaUnavailable)) throw error;
        return unavailable();
      }
    },
  };
}
