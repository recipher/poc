/**
 * Impersonation's `/auth/*` routes (ADR 0015), for a package that starts
 * them: the list of Users that may be impersonated, starting one, and
 * switching back. Starting and the list need the Session's own User (from
 * its cookie, never an Impersonation) to be an Administrator, as FGA says
 * (ADR 0036); switching back needs only a running Impersonation.
 */
import { impersonationRoutes } from "@poc/frame/impersonation";

import {
  type Client,
  RecordError,
  type SignedIn,
  type StartingSetup,
} from "./client";
import { newJar, withCookies } from "./cookies";
import { candidates, choosable } from "./impersonation";
import {
  administratorUnknown,
  impersonationRefused,
  lookupUnavailable,
  originRefused,
  recordUnavailable,
  redirect,
} from "./pages";
import { userOf } from "./user";

/** What each route answers with, given the Session the request is in. */
type Route = (
  client: Client,
  setup: StartingSetup,
  session: SignedIn | undefined,
  request: Request,
) => Promise<Response>;

function cantChoose() {
  return impersonationRefused(400, "That isn't a User you can sign in as.");
}

/**
 * The Session, if its own User (never the Impersonated User) is an
 * Administrator, as FGA says; otherwise the refusal: 403 for no one signed
 * in or someone who isn't one, and an error when FGA can't say.
 */
async function asAdministrator(
  setup: StartingSetup,
  session: SignedIn | undefined,
): Promise<SignedIn | Response> {
  if (session) {
    try {
      if (await setup.isAdministrator(session.user.email)) return session;
    } catch (error) {
      return administratorUnknown(error);
    }
  }
  return impersonationRefused(
    403,
    "Only an Administrator can sign in as someone else.",
  );
}

/** GET: the listed Users, each saying whether it can be chosen, as JSON. */
const list: Route = async (_client, setup, signedIn) => {
  const session = await asAdministrator(setup, signedIn);
  if (session instanceof Response) return session;
  try {
    const users = candidates(
      await setup.lookup.byEmail(setup.impersonatable),
      session.user,
    );
    return Response.json(
      { users },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return lookupUnavailable(error);
  }
};

/**
 * POST `email`: starts impersonating a listed, choosable User, and sends
 * the window to this package's `/`, since the page it was on may be one the
 * Impersonated User can't see.
 */
const start: Route = async (client, setup, signedIn, request) => {
  const session = await asAdministrator(setup, signedIn);
  if (session instanceof Response) return session;
  if (session.impersonated) {
    return impersonationRefused(
      409,
      "You're already signed in as someone else. Switch back first.",
    );
  }
  const form = await request.formData();
  const email = String(form.get("email") ?? "")
    .trim()
    .toLowerCase();
  if (!setup.impersonatable.includes(email)) {
    return cantChoose();
  }

  let found;
  try {
    [found] = await setup.lookup.byEmail([email]);
  } catch (error) {
    return lookupUnavailable(error);
  }
  const user = choosable(found, session.user);
  if (!user) return cantChoose();

  try {
    await setup.record.start(session.sid, userOf(user));
  } catch (error) {
    return recordUnavailable(error);
  }
  return redirect(client.safeReturnTo("/"), 303);
};

/**
 * POST `returnTo`: ends the running Impersonation and goes back to the page
 * it was on.
 */
const switchBack: Route = async (client, setup, session, request) => {
  if (!session?.impersonated) {
    return impersonationRefused(409, "You aren't signed in as anyone else.");
  }
  try {
    await setup.record.end(session.sid);
  } catch (error) {
    return recordUnavailable(error);
  }
  const returnTo = (await request.formData()).get("returnTo");
  return redirect(
    client.safeReturnTo(typeof returnTo === "string" ? returnTo : undefined),
    303,
  );
};

/** Each route, by its method and path. */
const routes = new Map<string, Route>([
  [`GET ${impersonationRoutes.list}`, list],
  [`POST ${impersonationRoutes.start}`, start],
  [`POST ${impersonationRoutes.switchBack}`, switchBack],
]);

/**
 * Answers a request to one of Impersonation's routes, or `undefined` if it
 * isn't one: Impersonation is off, this package only honours it, or the
 * path or method is another's.
 */
export async function handleImpersonation(
  client: Client,
  request: Request,
): Promise<Response | undefined> {
  const setup = client.startsImpersonation;
  if (!setup) return undefined;

  const { pathname } = new URL(request.url);
  const route = routes.get(`${request.method} ${pathname}`);
  if (!route) return undefined;
  if (request.method === "POST" && !client.fromOwnOrigin(request)) {
    return originRefused(request);
  }

  const jar = newJar(request);
  let session: SignedIn | undefined;
  try {
    session = await client.signedIn(jar);
  } catch (error) {
    if (error instanceof RecordError) return recordUnavailable(error.cause);
    throw error;
  }

  // An ended Session's cookie, cleared on the way.
  return withCookies(await route(client, setup, session, request), jar);
}
