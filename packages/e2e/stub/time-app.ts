// A stand-in for Time, an External App the suite doesn't run: nothing but
// its two tool endpoints, with one Tool that acts, for the Assistant's
// Proposals, and one that reads and never answers. The endpoints, the credential's check and the tool gate are
// the real ones (`@poc/tools`, `@poc/auth`, the local OpenFGA's `e2e`
// store), wired as an App's root wires them; only the Tools are made up.
// Loaded through Vite (`time.ts`).

import { appAuth, withUser } from "@poc/auth/react-router.server";
import { FgaUnavailable, fgaReader, fgaReaderLink } from "@poc/fga";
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
 * What the stand-in has requested, in memory: by a call's key, as an App's
 * keys table holds it, and the days so far under each `ref`, which is all
 * that can change what it would do.
 */
const requested = {
  byKey: new Map<string, { days: number }>(),
  daysByRef: new Map<string, number>(),
  /** How often a `flaky` request has been asked what it would do, by ref. */
  flakyAsked: new Map<string, number>(),
  /** The keys a `lost` request has failed for, once each. */
  lost: new Set<string>(),
};

const days = (count: number) => `${count} ${count === 1 ? "day" : "days"}`;

/**
 * Asks for Leave: it proposes what it would ask for and writes nothing.
 * A request with a `ref` counts towards that ref's days, which its summary
 * and fingerprint then carry, so a journey can put a waiting Proposal out
 * of date by having another request made under the same ref.
 *
 * Two inputs make the first Confirm go wrong, and Try again work:
 *
 * - `flaky`, before anything is done, as an App whose FGA didn't answer:
 *   it fails the second time it's asked what it would do, which is the
 *   first Confirm's fresh look (the first is the card's).
 * - `lost`, once the request is made, as an App whose answer never came
 *   back: the Shell can't tell whether it was done, and Try again finds
 *   that it was.
 */
const requestLeave = defineTool({
  name: "request_leave",
  description: "Asks for Annual leave for the User.",
  kind: "acts",
  action: "Request Leave",
  input: z.object({
    days: z.number().int().min(1),
    ref: z.string().optional(),
    flaky: z.boolean().optional(),
    lost: z.boolean().optional(),
  }),
  output: z.object({ requested: z.boolean(), link: z.string() }),
  async propose({ days: count, ref, flaky }) {
    if (flaky) {
      const asked = (requested.flakyAsked.get(ref ?? "") ?? 0) + 1;
      requested.flakyAsked.set(ref ?? "", asked);
      if (asked === 2) throw new FgaUnavailable();
    }
    const already = ref === undefined ? 0 : (requested.daysByRef.get(ref) ?? 0);
    return {
      summary: `Annual leave, ${days(count)}${already > 0 ? `, with ${days(already)} already requested` : ""}`,
      fingerprint: `annual:${count}:${already}`,
    };
  },
  async done(key) {
    return requested.byKey.has(key) ? made : undefined;
  },
  async do({ days: count, ref, lost }, _context, key) {
    requested.byKey.set(key, { days: count });
    if (ref !== undefined) {
      requested.daysByRef.set(ref, (requested.daysByRef.get(ref) ?? 0) + count);
    }
    if (lost && !requested.lost.has(key)) {
      requested.lost.add(key);
      throw new Error("The stand-in Time lost its answer, as asked.");
    }
    return made;
  },
});

/** What a request answers once it's made: there's no page to see it on. */
const made = { requested: true, link: "/time" };

/**
 * A Tool that reads and never answers: the stand-in lists it and fails
 * each call, as an App that has gone wrong does, so the Shell says Time
 * didn't answer.
 */
const getMyTimeOff = defineTool({
  name: "get_my_time_off",
  description: "The User's own Time off, which the stand-in never gives.",
  kind: "reads",
  input: z.object({}),
  output: z.object({}),
  async run() {
    throw new Error("The stand-in Time doesn't answer this, as asked.");
  },
});

const tools = toolEndpoints({
  slug: "time",
  tools: [requestLeave, getMyTimeOff],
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
