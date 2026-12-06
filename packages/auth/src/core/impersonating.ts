/**
 * Impersonation's `/auth/*` routes (ADR 0015), for a package that starts
 * them: the list of Users that may be impersonated, starting one, and
 * switching back. Starting and the list need the Session's own User (from
 * its cookie, never an Impersonation) to be an Administrator; switching back
 * needs only a running Impersonation.
 */
import {
  type Client,
  type Impersonation,
  RecordError,
  type SignedIn,
} from "./client";
import { newJar, withCookies } from "./cookies";
import { candidates, impersonatorRole } from "./impersonation";
import {
  impersonationRefused,
  lookupUnavailable,
  recordUnavailable,
  redirect,
} from "./pages";

/** `GET` lists, `POST` starts. */
const impersonationPath = "/auth/impersonation";
/** `POST` switches back. */
const switchBackPath = "/auth/impersonation/end";

/** Impersonation, if it's on and this package starts them. */
function startable(client: Client): Impersonation | undefined {
  return client.can.impersonation === "starts"
    ? client.impersonation
    : undefined;
}

/**
 * Whether a signed-in Session is offered "Sign in as…": Impersonation is on,
 * this package starts them, none is running, and the Session's own User is
 * an Administrator.
 */
export function offersImpersonation(client: Client, session: SignedIn) {
  return (
    startable(client) !== undefined &&
    !session.impersonated &&
    isImpersonator(session)
  );
}

/** Whether a Session's own User may start an Impersonation. */
function isImpersonator(session: SignedIn | undefined): session is SignedIn {
  return session?.user.roles.includes(impersonatorRole) === true;
}

function cantChoose() {
  return impersonationRefused(400, "That isn't a User you can sign in as.");
}

function notAnImpersonator() {
  return impersonationRefused(
    403,
    "Only an Administrator can sign in as someone else.",
  );
}

/** GET: the listed Users, each saying whether it can be chosen, as JSON. */
async function list(
  impersonation: Impersonation,
  session: SignedIn | undefined,
) {
  if (!isImpersonator(session)) {
    return notAnImpersonator();
  }
  try {
    const users = candidates(
      await impersonation.users.byEmail(impersonation.emails),
      session.user,
    );
    return Response.json(
      { users },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return lookupUnavailable(error);
  }
}

/**
 * POST `email`: starts impersonating a listed, choosable User, and sends
 * the window to this package's `/`, since the page it was on may be one the
 * Impersonated User can't see.
 */
async function start(
  client: Client,
  impersonation: Impersonation,
  session: SignedIn | undefined,
  form: FormData,
) {
  if (!isImpersonator(session)) {
    return notAnImpersonator();
  }
  if (session.impersonated) {
    return impersonationRefused(
      409,
      "You're already signed in as someone else. Switch back first.",
    );
  }
  const email = String(form.get("email") ?? "")
    .trim()
    .toLowerCase();
  if (!impersonation.emails.includes(email)) {
    return cantChoose();
  }

  let found;
  try {
    [found] = await impersonation.users.byEmail([email]);
  } catch (error) {
    return lookupUnavailable(error);
  }
  // None for the Impersonator's own, which isn't offered.
  const candidate = candidates([found], session.user).at(0);
  if (!found.user || !candidate?.choosable) return cantChoose();

  const { id, name, email: own, roles } = found.user;
  try {
    await impersonation.record.start(session.sid, {
      id,
      name,
      email: own,
      roles,
    });
  } catch (error) {
    return recordUnavailable(error);
  }
  return redirect(client.safeReturnTo("/"), 303);
}

/**
 * POST `returnTo`: ends the running Impersonation, whatever the Impersonated
 * User's roles, and goes back to the page it was on.
 */
async function switchBack(
  client: Client,
  impersonation: Impersonation,
  session: SignedIn | undefined,
  form: FormData,
) {
  if (!session?.impersonated) {
    return impersonationRefused(409, "You aren't signed in as anyone else.");
  }
  try {
    await impersonation.record.end(session.sid);
  } catch (error) {
    return recordUnavailable(error);
  }
  const returnTo = form.get("returnTo");
  return redirect(
    client.safeReturnTo(typeof returnTo === "string" ? returnTo : undefined),
    303,
  );
}

/**
 * Answers a request to one of Impersonation's routes, or `undefined` if it
 * isn't one: Impersonation is off, this package only honours it, or the
 * path or method is another's.
 */
export async function handleImpersonation(
  client: Client,
  request: Request,
): Promise<Response | undefined> {
  const impersonation = startable(client);
  if (!impersonation) return undefined;

  const { pathname } = new URL(request.url);
  const route =
    pathname === impersonationPath
      ? request.method === "GET"
        ? "list"
        : request.method === "POST"
          ? "start"
          : undefined
      : pathname === switchBackPath && request.method === "POST"
        ? "switch-back"
        : undefined;
  if (!route) return undefined;

  const jar = newJar(request);
  let session: SignedIn | undefined;
  try {
    session = await client.signedIn(jar);
  } catch (error) {
    if (error instanceof RecordError) return recordUnavailable(error.cause);
    throw error;
  }

  const response =
    route === "list"
      ? await list(impersonation, session)
      : route === "start"
        ? await start(client, impersonation, session, await request.formData())
        : await switchBack(
            client,
            impersonation,
            session,
            await request.formData(),
          );
  // An ended Session's cookie, cleared on the way.
  return withCookies(response, jar);
}
