import {
  impersonationContext,
  sidContext,
  userContext,
} from "@poc/auth/react-router.server";
import { FgaUnavailable } from "@poc/fga";
import { credentialHeader, type ToolError } from "@poc/tools";
import {
  createContext,
  matchPath,
  type MiddlewareFunction,
  type RouterContextProvider,
} from "react-router";

import { entitiesDataContext } from "../data/legal-entities.server";
import { isAdministratorAs } from "../data/legal-entity-access.server";
import { auth } from "./auth.server";
import { fgaContext } from "./fga.server";
import { slug } from "./pages";

type Middleware = MiddlewareFunction<Response>;

/** What `GET /home` answers with 200: what Home shows an Administrator. */
export interface HomeSummary {
  /** The Drafts awaiting approval, and how many of them are Out of date. */
  draftSchedules: { drafts: number; outOfDate: number };
}

/** What it answers otherwise: the tool endpoints' errors, but for a Tool's. */
type HomeError = ToolError & {
  error: Exclude<ToolError["error"], "no_such_tool">;
};

/** The endpoint's answer: JSON, never cached. */
function json(
  body: HomeSummary | HomeError,
  status = 200,
  headers?: Record<string, string>,
): Response {
  return Response.json(body, {
    status,
    headers: { ...headers, "Cache-Control": "no-store" },
  });
}

const noCredential = () => json({ error: "credential" }, 401);
const unavailable = () => json({ error: "unavailable" }, 503);

/**
 * Whether this request may read the summary: Home's credential was checked
 * and its User is an Administrator. Only `home.gate` sets it, so a request
 * that reached the route any other way is refused by the route itself.
 */
const mayReadContext = createContext(false);

/** `endpoint` at `/home`, `pages` anywhere else, `/home.data` included. */
const atHome =
  (endpoint: Middleware, pages: Middleware): Middleware =>
  (args, next) =>
    matchPath("/home", new URL(args.request.url).pathname)
      ? endpoint(args, next)
      : pages(args, next);

/**
 * `GET /home`: what Home's server reads for an Administrator, with Home's
 * own credential alone (ADR 0107). As the tool endpoints do, it wraps three
 * of the root's middleware, answering at `/home` in JSON where they answer
 * with a page. The tool endpoints never take Home's credential, nor this
 * the Shell's.
 */
export const home = {
  /** Wraps the Maintenance middleware: its 503, marked, not the page. */
  maintenance: (pages: Middleware): Middleware =>
    atHome(async (args, next) => {
      let open = false;
      const response = await pages(args, () => {
        open = true;
        return next();
      });
      if (open || !response) return response;
      const retryAfter = response.headers.get("Retry-After");
      return json(
        { error: "maintenance", maintenance: true },
        503,
        retryAfter ? { "Retry-After": retryAfter } : undefined,
      );
    }, pages),

  /**
   * Wraps the sign-in middleware: Home's credential in place of sign-in,
   * its User in context as sign-in would put them. No Session is read.
   */
  signIn: (pages: Middleware): Middleware =>
    atHome(async ({ request, context }, next) => {
      const credential = request.headers.get(credentialHeader);
      if (!credential) return noCredential();
      const checked = await auth.checkHomeCredential(credential);
      if (checked.kind === "refused") {
        console.warn(
          `${slug}'s /home refused a credential: ${checked.reason}.`,
        );
        // Entities' or the platform's trouble, not the credential's.
        return checked.reason === "unavailable" ||
          checked.reason === "not-configured"
          ? unavailable()
          : noCredential();
      }
      context.set(userContext, checked.user);
      context.set(sidContext, checked.sid ?? null);
      context.set(impersonationContext, {
        offered: false,
        impersonator: checked.impersonator,
      });
      return next();
    }, pages),

  /** Wraps the App gate: only an Administrator, asked live, gets through. */
  gate: (pages: Middleware): Middleware =>
    atHome(async ({ context }, next) => {
      let administrator: boolean;
      try {
        administrator = await isAdministratorAs(context.get(fgaContext));
      } catch (error) {
        if (!(error instanceof FgaUnavailable)) throw error;
        return unavailable();
      }
      if (!administrator) return json({ error: "not_permitted" }, 403);
      context.set(mayReadContext, true);
      return next();
    }, pages),

  /** The endpoint's route module. */
  loader: async ({
    context,
  }: {
    context: Readonly<RouterContextProvider>;
  }): Promise<Response> => {
    if (!context.get(mayReadContext)) return noCredential();
    const entities = context.get(entitiesDataContext);
    return json({ draftSchedules: await entities.countAllDrafts() });
  },
};
