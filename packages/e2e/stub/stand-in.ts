// What the suite's stand-ins for External Apps share (`time-app.ts`,
// `entities-app.ts`): the credential's checks and FGA, wired as an App's
// root wires them, and an answer to a request from their routes. Loaded
// through Vite (`stand-ins.ts`).

import { appAuth } from "@poc/auth/react-router.server";
import { fgaReader, fgaReaderLink } from "@poc/fga";
import { routerFga } from "@poc/fga/react-router.server";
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

/** A stand-in has no pages: what it doesn't serve is not found. */
export const notFound: MiddlewareFunction<Response> = () =>
  new Response(null, { status: 404 });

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
