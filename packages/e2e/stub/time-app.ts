// A stand-in for Time, an External App the suite doesn't run: nothing but
// its two tool endpoints, with one Tool that acts, for the Assistant's
// Proposals. The endpoints, the credential's check and the tool gate are
// the real ones (`@poc/tools`, `@poc/auth`, the local OpenFGA's `e2e`
// store), wired as an App's root wires them; only the Tool is made up.
// Loaded through Vite (`time.ts`).

import { appAuth, withUser } from "@poc/auth/react-router.server";
import { fgaReader, fgaReaderLink } from "@poc/fga";
import { fgaContext, routerFga } from "@poc/fga/react-router.server";
import { defineTool } from "@poc/tools";
import { toolEndpoints } from "@poc/tools/react-router.server";
import {
  createStaticHandler,
  type MiddlewareFunction,
  RouterContextProvider,
} from "react-router";
import { z } from "zod";

import { auth0, signOutRecordName, timeUrl, urls } from "./config.ts";
import { appCredential } from "./credential.ts";
import { e2eFga } from "./fga.ts";

/**
 * Checks the credential as an App does (ADR 0091). It serves no page, so
 * its Auth0 client is never used to sign in, and it reads no Impersonation
 * record: during one, it answers as the Session's own User.
 */
const auth = appAuth(
  "time",
  {
    isolated: false,
    auth0,
    client: {
      clientId: "poc-e2e-time",
      clientSecret: "poc-e2e-time-secret",
      cookieSecret: "poc-e2e-time-cookie-secret-long-enough-to-encrypt",
    },
    signOutRecord: { name: signOutRecordName },
    ...appCredential(),
  },
  { APP_URL: timeUrl, SHELL_URL: urls.shell },
);

const reader = fgaReaderLink({ Fga: e2eFga() });
const fga = routerFga(reader && fgaReader(reader));

/**
 * Asks for Leave: it proposes what it would ask for and writes nothing,
 * and has nowhere to keep a request once it's done.
 */
const requestLeave = defineTool({
  name: "request_leave",
  description: "Asks for Annual leave for the User.",
  kind: "acts",
  action: "Request Leave",
  input: z.object({ days: z.number().int().min(1) }),
  output: z.object({ requested: z.boolean() }),
  async propose({ days }) {
    return {
      summary: `Annual leave, ${days} ${days === 1 ? "day" : "days"}`,
      fingerprint: `annual:${days}`,
    };
  },
  async do() {
    return { requested: true };
  },
});

const tools = toolEndpoints({
  slug: "time",
  tools: [requestLeave],
  checkCredential: auth.checkCredential,
  context: () => undefined,
});

/** The stand-in has no pages: anything but a tool endpoint is not found. */
const noPage: MiddlewareFunction<Response> = () =>
  new Response(null, { status: 404 });

const handler = createStaticHandler([
  {
    id: "root",
    path: "/",
    middleware: [
      tools.signIn(noPage),
      // Asks FGA as the credential's User, for the tool gate.
      withUser((user, context) =>
        context.set(fgaContext, fga.asker(user.email)),
      ),
      tools.gate(noPage),
    ] as MiddlewareFunction[],
    children: [
      { id: "tools", path: "tools", loader: tools.list.loader },
      { id: "tool", path: "tools/:name", action: tools.run.action },
    ],
  },
]);

/** The stand-in Time's answer to `request`. */
export async function answer(request: Request): Promise<Response> {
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
}
