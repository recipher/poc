import { credentialFor } from "@poc/auth/react-router.server";
import { credentialHeader } from "@poc/tools";
import { endpointUrl } from "@poc/tools/client";
import {
  createContext,
  type MiddlewareFunction,
  type RouterContextProvider,
} from "react-router";
import { Resource } from "sst";

import type { AppAnswer } from "./app-answer.ts";
import { auth } from "./auth.server.ts";

/**
 * How long an App has to answer, in milliseconds from the start of the
 * request to Home: longer than its paused
 * cluster takes to resume (ADR 0011), and inside the 30 s Home's own server
 * has. `entry.server.tsx` keeps the page's stream open for longer than this.
 */
export const answerTimeout = 25_000;

const limitContext = createContext<AbortSignal | null>(null);

/**
 * Starts `answerTimeout`. The root's first middleware, so that what Home
 * itself does before it asks counts too.
 */
export const limitAnswers: MiddlewareFunction<Response> = ({ context }) => {
  context.set(limitContext, AbortSignal.timeout(answerTimeout));
};

/**
 * Each App Home asks, and its URL: none on a deployed stage without a
 * domain, nor where Home runs without the link, as in e2e.
 */
const urls = {
  entities: () => ("Entities" in Resource ? Resource.Entities.url : ""),
  files: () => ("Files" in Resource ? Resource.Files.url : ""),
  time: () => ("Time" in Resource ? Resource.Time.url : ""),
} as const;

/**
 * Asks `app`'s `GET /home` as the request's User (ADR 0107), with `query`,
 * and `read`s its JSON: undefined, or a throw, for what isn't its answer.
 *
 * A loader returns the promise without awaiting it, so the page doesn't wait
 * for the App (ADR 0108). It never rejects: what went wrong is logged here,
 * and is in the answer.
 */
export async function askApp<T>(
  context: Readonly<RouterContextProvider>,
  app: keyof typeof urls,
  read: (body: unknown) => T | undefined,
  { query = {} }: { query?: Record<string, string | undefined> } = {},
): Promise<AppAnswer<T>> {
  const failed = (why: string): AppAnswer<T> => {
    console.warn(`Home got nothing from ${app}: ${why}.`);
    return { kind: "failed" };
  };
  try {
    const signal =
      context.get(limitContext) ?? AbortSignal.timeout(answerTimeout);
    const origin = urls[app]();
    if (!origin) return { kind: "absent" };

    const shut = (await auth.maintenance.apps())[app];
    if (shut) {
      const { message, until } = shut;
      return {
        kind: "maintenance",
        ...(message && { message }),
        ...(until && { until }),
      };
    }

    const issued = await credentialFor(context, app);
    if (issued.kind === "unavailable") {
      // A Session from before Home kept ID tokens has none until its User
      // signs in again, within the hour.
      console.warn(`Home asked ${app} for nothing: ${issued.reason}.`);
      return { kind: "absent" };
    }

    const url = endpointUrl("/home", origin);
    for (const [name, value] of Object.entries(query)) {
      if (value !== undefined) url.searchParams.set(name, value);
    }
    const response = await fetch(url, {
      headers: {
        [credentialHeader]: issued.credential,
        Accept: "application/json",
      },
      redirect: "manual",
      signal,
    });
    if (hasNoEndpoint(response)) {
      console.warn(`${app} has no GET /home for Home.`);
      return { kind: "absent" };
    }
    if (response.status === 503 && (await saysMaintenance(response))) {
      return { kind: "maintenance" };
    }
    if (response.status !== 200) return failed(`status ${response.status}`);
    const data = read(await response.json());
    return data === undefined
      ? failed("an answer it can’t read")
      : { kind: "data", data };
  } catch (error) {
    // Only its name: its message may hold what the App sent.
    return failed(error instanceof Error ? error.name : "unknown");
  }
}

/**
 * Whether the App is a deploy behind, without the endpoint. It rarely says
 * 404: its root asks a request with no Session to sign in first, with a page
 * or a redirect, which the endpoint never answers.
 */
function hasNoEndpoint({ status, headers }: Response): boolean {
  if (status === 404 || (status >= 300 && status < 400)) return true;
  return (
    status === 200 && !!headers.get("Content-Type")?.startsWith("text/html")
  );
}

/** Whether a 503 is the App's own word that it's under Maintenance. */
async function saysMaintenance(response: Response): Promise<boolean> {
  try {
    const body = (await response.json()) as { maintenance?: unknown } | null;
    return body?.maintenance === true;
  } catch {
    return false;
  }
}
