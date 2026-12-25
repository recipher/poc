// What the suite's stand-ins for External Apps share (`time-app.ts`,
// `entities-app.ts`): the credential's checks and FGA, wired as an App's
// root wires them, and an answer to a request from their routes. Loaded
// through Vite (`stand-ins.ts`).

import {
  appAuth,
  type CheckedCredential,
  userContext,
} from "@poc/auth/react-router.server";
import { fgaReader, fgaReaderLink } from "@poc/fga";
import { routerFga } from "@poc/fga/react-router.server";
import { credentialHeader } from "@poc/tools";
import {
  createStaticHandler,
  type MiddlewareFunction,
  RouterContextProvider,
  type RouteObject,
} from "react-router";

import { auth0, signOutRecordName, urls } from "./config.ts";
import { appCredential } from "./credential.ts";
import { e2eFga } from "./fga.ts";

/**
 * Checks the credentials sent to the App `slug`, at `url`, as it does (ADRs
 * 0091 and 0107). It serves no page, so its Auth0 client is never used to
 * sign in, and it reads no Impersonation record: during one, it answers as
 * the Session's own User.
 */
export const standInAuth = (slug: string, url: string) =>
  appAuth(
    slug,
    {
      isolated: false,
      auth0,
      client: {
        clientId: `poc-e2e-${slug}`,
        clientSecret: `poc-e2e-${slug}-secret`,
        cookieSecret: `poc-e2e-${slug}-cookie-secret-long-enough-to-encrypt`,
      },
      signOutRecord: { name: signOutRecordName },
      ...appCredential(),
    },
    { APP_URL: url, SHELL_URL: urls.shell },
  );

const reader = fgaReaderLink({ Fga: e2eFga() });
/** The `e2e` store, asked as a request's User. */
export const fga = routerFga(reader && fgaReader(reader));

type Middleware = MiddlewareFunction<Response>;

/** A stand-in has no pages: what it doesn't serve is not found. */
export const notFound: Middleware = () => new Response(null, { status: 404 });

/** Whether `request` is for `GET /home`, which Home's server reads. */
const forHome = ({ url }: Request) => new URL(url).pathname === "/home";

/**
 * Signs the User in at `/home` by Home's credential alone, refusing any
 * other as the App does; anywhere else is not found.
 */
export const homeSignIn =
  (check: (credential: string) => Promise<CheckedCredential>): Middleware =>
  async (args, next) => {
    const { request, context } = args;
    if (!forHome(request)) return notFound(args, next);
    const credential = request.headers.get(credentialHeader);
    const checked = credential ? await check(credential) : undefined;
    if (checked?.kind !== "user") {
      console.warn(
        `A stand-in's /home refused a credential: ${checked?.reason ?? "none"}.`,
      );
      return Response.json({ error: "credential" }, { status: 401 });
    }
    context.set(userContext, checked.user);
    return next();
  };

/** Lets `/home` through, whose own route asks FGA; the rest is not found. */
export const homeGate: Middleware = (args, next) =>
  forHome(args.request) ? next() : notFound(args, next);

/** Answers a request from `routes`, whose loaders give whole Responses. */
export function answering(routes: RouteObject[]) {
  const handler = createStaticHandler(routes);
  return async (request: Request): Promise<Response> => {
    try {
      return (await handler.queryRoute(request, {
        requestContext: new RouterContextProvider(),
        generateMiddlewareResponse: async (queryRoute) =>
          (await queryRoute(request)) as Response,
      })) as Response;
    } catch (error) {
      // No such route, or a method a route doesn't take.
      if (error instanceof Response) return error;
      const { status } = error as { status?: unknown };
      if (typeof status === "number") return new Response(null, { status });
      throw error;
    }
  };
}
