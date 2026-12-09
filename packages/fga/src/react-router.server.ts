// `@poc/fga/react-router.server`: the asker for a React Router App, on its
// router context (ADR 0036). Server-only.

import {
  createContext,
  data,
  type MiddlewareFunction,
  type RouterContextProvider,
} from "react-router";

import {
  appsVisibleTo,
  type AskOptions,
  type Asker,
  type CheckClient,
  FgaUnavailable,
  fgaAsker,
  unavailableAsker,
} from "./asker.ts";
import type { Gated, GatedApp } from "./model.ts";

/**
 * The request's asker, bound to its User: `getUser`'s, so the Impersonated
 * User's while an Impersonation runs. The App's root middleware sets it,
 * and its loaders and actions ask with `context.get(fgaContext)`. Route
 * tests set `@poc/fga/testing`'s `fakeAsker` here.
 */
export const fgaContext = createContext<Asker>();

/**
 * Asking FGA from a React Router server, through `client` (`fgaReader` of
 * the App's `Fga` link), or none on a stage without FGA, where every
 * question throws `FgaUnavailable`: FGA's silence is never a "no".
 */
export function routerFga(
  client: CheckClient | undefined,
  { log = console.error }: { log?: (message: string) => void } = {},
) {
  return {
    /**
     * A new asker bound to `email`, the request's User. Make one per
     * request, in the root's middleware: it remembers its answers for the
     * request only.
     */
    asker(email: string): Asker {
      return client ? fgaAsker({ client, email, log }) : unavailableAsker(log);
    },
  };
}

/** The status a gate answers with when FGA didn't answer. */
export const fgaUnavailableStatus = 503;

/**
 * The status text a gate answers with when FGA didn't answer, which
 * `@poc/chrome`'s `isFgaUnavailable` recognises in an error boundary.
 */
export const fgaUnavailableStatusText = "FGA is unavailable";

/**
 * Whether the request's User may view the App `slug`: `can_view` on
 * `app:<slug>` (part of the Shell–App contract), asked of `fgaContext`'s
 * asker, a "no" asked again with `HIGHER_CONSISTENCY`. When FGA doesn't
 * answer, throws a 503 for the error boundary, never a "no".
 */
export function mayView(
  context: Readonly<RouterContextProvider>,
  slug: GatedApp,
): Promise<boolean> {
  return askFga(context, (asker) => asker.check(`app:${slug}`, "can_view"));
}

/**
 * `ask`'s answer, asked of `fgaContext`'s asker, for a loader or action.
 * When FGA doesn't answer, throws a 503 for the error boundary, never a
 * "no".
 */
export async function askFga<T>(
  context: Readonly<RouterContextProvider>,
  ask: (asker: Asker) => Promise<T>,
): Promise<T> {
  try {
    return await ask(context.get(fgaContext));
  } catch (error) {
    if (!(error instanceof FgaUnavailable)) throw error;
    throw data(null, {
      status: fgaUnavailableStatus,
      statusText: fgaUnavailableStatusText,
    });
  }
}

/**
 * What the request's User may do with the record `object` (e.g.
 * `account:<id>`): each of `relations`, by name, from one BatchCheck that
 * also asks `can_view`. A record the User may not view is Not found, a 404
 * thrown, never the App gate's 403: it doesn't say the record exists. Pass
 * `{ mutation: true }` from an action, so a former Owner can't act while
 * FGA's reads lag. When FGA doesn't answer, throws a 503.
 */
export async function recordActions<R extends string>(
  context: Readonly<RouterContextProvider>,
  object: string,
  relations: readonly R[],
  options: AskOptions = {},
): Promise<Record<R, boolean>> {
  const answers = await askFga(context, (asker) =>
    asker.can(object, ["can_view", ...relations], options),
  );
  if (!answers.can_view) throw data(null, { status: 404 });
  return Object.fromEntries(
    relations.map((relation) => [relation, answers[relation]]),
  ) as Record<R, boolean>;
}

/**
 * Throws Not found unless the request's User may view the record `object`:
 * a tab's loader checks its record itself, as a tab's data can be asked for
 * without the page's (`?_routes=`). A 503 when FGA doesn't answer.
 */
export async function viewableRecord(
  context: Readonly<RouterContextProvider>,
  object: string,
): Promise<void> {
  await recordActions(context, object, []);
}

/**
 * Whether the request's User may add the App `app`'s records: `can_create`
 * on `app:<app>`. Pass `{ mutation: true }` from an action. Throws a 503
 * when FGA doesn't answer.
 */
export function mayCreate(
  context: Readonly<RouterContextProvider>,
  app: GatedApp,
  options?: AskOptions,
): Promise<boolean> {
  return askFga(context, (asker) =>
    asker.check(`app:${app}`, "can_create", options),
  );
}

/** The status the App gate refuses a User with who may not view the App. */
export const notPermittedStatus = 403;

/**
 * The status text the App gate refuses with, which `@poc/chrome`'s
 * `isNotPermitted` recognises in an error boundary.
 */
export const notPermittedStatusText = "Not permitted";

/**
 * The App gate (ADR 0036), in a gated App's root middleware after the one
 * that sets {@link fgaContext}: only a User who may view the App `slug`
 * (`can_view` on `app:<slug>`, a "no" asked again with `HIGHER_CONSISTENCY`)
 * gets any loader or action run, a single-fetch request for one page's data
 * (`?_routes=`) and every action included.
 *
 * Anyone else gets a 403 ({@link notPermittedStatus}), and FGA's silence a
 * 503 ({@link fgaUnavailableStatus}), never a "no". Both are thrown before
 * any loader runs, so each carries `rootData(args)`, what the root loader
 * would have given (the frame's data, the User, Isolation's chrome), for the
 * root's `Layout` and error boundary to read through `@poc/frame`'s
 * `useRootData`. `/auth/*`, which has no User, goes through.
 */
export function appGate(
  slug: GatedApp,
  rootData: (args: {
    request: Request;
    context: Readonly<RouterContextProvider>;
  }) => unknown,
): MiddlewareFunction<Response> {
  return async (args, next) => {
    if (args.url.pathname.startsWith("/auth/")) return next();
    let permitted: boolean;
    try {
      permitted = await args.context
        .get(fgaContext)
        .check(`app:${slug}`, "can_view");
    } catch (error) {
      if (!(error instanceof FgaUnavailable)) throw error;
      throw data(await rootData(args), {
        status: fgaUnavailableStatus,
        statusText: fgaUnavailableStatusText,
      });
    }
    if (!permitted) {
      throw data(await rootData(args), {
        status: notPermittedStatus,
        statusText: notPermittedStatusText,
      });
    }
    return next();
  };
}

/**
 * The gated Apps and Unmigrated Applications the request's User sees, for
 * the chrome's sidebar (and the
 * Inbox's folders and Settings' Notification rows), or `"unavailable"` when
 * FGA didn't answer. The sidebar accepts FGA's lag, so a "no" isn't asked
 * again.
 */
export function visibleAppsOf(
  context: Readonly<RouterContextProvider>,
): Promise<readonly Gated[] | "unavailable"> {
  return appsVisibleTo(context.get(fgaContext));
}
