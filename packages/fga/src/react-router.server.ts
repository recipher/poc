// `@poc/fga/react-router.server`: the asker for a React Router App, on its
// router context (ADR 0036). Server-only.

import { createContext, data, type RouterContextProvider } from "react-router";

import {
  appsVisibleTo,
  type Asker,
  type CheckClient,
  FgaUnavailable,
  fgaAsker,
  unavailableAsker,
} from "./asker.ts";
import type { GatedApp } from "./model.ts";

/**
 * The request's asker, bound to its User: `getUser`'s, so the Impersonated
 * User's while an Impersonation runs. The App's root middleware sets it,
 * and its loaders and actions ask with `context.get(fgaContext)`. Route
 * tests set `@poc/fga/testing`'s `fakeAsker` here.
 */
export const fgaContext = createContext<Asker>();

/**
 * Asking FGA from a React Router server, through `client` (`fgaClient` of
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
export async function mayView(
  context: Readonly<RouterContextProvider>,
  slug: GatedApp,
): Promise<boolean> {
  try {
    return await context.get(fgaContext).check(`app:${slug}`, "can_view");
  } catch (error) {
    if (!(error instanceof FgaUnavailable)) throw error;
    throw data(null, {
      status: fgaUnavailableStatus,
      statusText: fgaUnavailableStatusText,
    });
  }
}

/**
 * The gated Apps the request's User sees, for the chrome's sidebar (and the
 * Inbox's folders and Settings' Notification rows), or `"unavailable"` when
 * FGA didn't answer. The sidebar accepts FGA's lag, so a "no" isn't asked
 * again.
 */
export function visibleAppsOf(
  context: Readonly<RouterContextProvider>,
): Promise<readonly GatedApp[] | "unavailable"> {
  return appsVisibleTo(context.get(fgaContext));
}
