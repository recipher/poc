// `@poc/tools/client`: how the Shell's server and the MCP gateway reach the
// Apps' Tools, over the envelope. Server-only: an App never calls a Tool.

import {
  credentialHeader,
  type Proposed,
  type Refusal,
  refusalReasons,
  type ToolAnswer,
  type ToolCall,
  type ToolError,
  toolPath,
  toolsPath,
} from "./envelope.ts";

/**
 * Why an App gave neither a result nor a refusal:
 *
 * - `credential`: a 401, the credential refused or the User signed out.
 * - `not_permitted`: a 403, the User may not use the App's Tools.
 * - `no_such_tool`: a 404.
 * - `maintenance`: a 503 with the Maintenance mark.
 * - `unavailable`: the App didn't answer, and `why`: any other `status`, a
 *   `network` failure (or an App with no address on this stage), a 200 whose
 *   body is `unreadable`, or the caller's signal ending the wait (`aborted`).
 *   The Shell's reply names its own giving up on a call as `timeout`. Only a
 *   503 in the envelope's own words, `unavailable`, is the App saying that
 *   it `ranNothing`: of any other, nobody knows what the App did.
 */
export type Unanswered =
  | { kind: "credential" }
  | { kind: "not_permitted" }
  | { kind: "no_such_tool" }
  | { kind: "maintenance" }
  | {
      kind: "unavailable";
      why: "status" | "network" | "unreadable" | "aborted" | "timeout";
      status?: number;
      ranNothing?: true;
    };

/**
 * What whoever asked is told when an App gave neither a result nor a
 * refusal: a fixed sentence about the App `name`, as the User knows it, and
 * never the App's own error.
 */
export function unansweredSentence(
  name: string,
  { kind }: Pick<Unanswered, "kind">,
): string {
  switch (kind) {
    case "maintenance":
      return `${name} is down for maintenance.`;
    case "not_permitted":
      return `The User doesn't have access to ${name}.`;
    case "no_such_tool":
      return noLongerOffered;
    case "credential":
    case "unavailable":
      return `${name} isn't answering just now.`;
  }
}

/** What whoever asked is told of a call to a Tool that isn't on offer. */
export const noLongerOffered = "That tool is no longer offered.";

/** What whoever asked is told in place of a result over `resultLimitBytes`. */
export const tooLargeSentence =
  "That result is too much to read. Narrow it down: ask for less at once.";

/** What became of asking an App for its Tools: the list as it sent it. */
export type ToolsListed = { kind: "listed"; tools: unknown[] } | Unanswered;

/** What became of running one of an App's Tools. */
export type ToolOutcome =
  | { kind: "result"; result: unknown }
  | { kind: "refusal"; refusal: Refusal }
  | { kind: "proposal"; proposal: Proposed }
  | Unanswered;

/** One call to an App's Tool, by the Tool's name within its App. */
export interface AppToolCall extends ToolCall {
  name: string;
}

/**
 * The Apps' Tools as the Shell's server reaches them, each call with a
 * credential signed for that App (ADR 0091). Neither method throws: what
 * went wrong is in what it answers. `signal` ends the wait.
 *
 * {@link httpAppTools} is the real one; `@poc/tools/testing`'s
 * `fakeAppTools` stands in for it in the Shell's tests.
 */
export interface AppTools {
  list(
    app: string,
    credential: string,
    signal?: AbortSignal,
  ): Promise<ToolsListed>;
  run(
    app: string,
    call: AppToolCall,
    credential: string,
    signal?: AbortSignal,
  ): Promise<ToolOutcome>;
}

/**
 * Where a server asks the App at `origin` for `path`. An App at a hostname
 * under `localhost`, as under `sst dev` and in e2e, is asked at `localhost`
 * itself: a browser resolves `worker.poc.localhost`, but Node may not.
 */
export function endpointUrl(path: string, origin: string): URL {
  const url = new URL(path, origin);
  if (url.hostname.endsWith(".localhost")) url.hostname = "localhost";
  return url;
}

/**
 * The Apps' Tools over HTTP, at each App's own origin: `urlOf` gives the
 * App `slug`'s, or none where it has no address on this stage. It never
 * follows a redirect, so an App that doesn't serve the endpoints (and
 * answers with its sign-in) reads as not answering.
 */
export function httpAppTools({
  urlOf,
  fetch: send = fetch,
}: {
  urlOf: (app: string) => string | undefined;
  fetch?: typeof fetch;
}): AppTools {
  async function ask(
    app: string,
    path: string,
    credential: string,
    signal: AbortSignal | undefined,
    body?: ToolCall,
  ): Promise<{ kind: "answered"; body: unknown } | Unanswered> {
    const origin = urlOf(app);
    if (!origin) return { kind: "unavailable", why: "network" };
    let response: Response;
    try {
      response = await send(endpointUrl(path, origin), {
        method: body ? "POST" : "GET",
        headers: {
          [credentialHeader]: credential,
          Accept: "application/json",
          ...(body && { "Content-Type": "application/json" }),
        },
        ...(body && { body: JSON.stringify(body) }),
        redirect: "manual",
        signal,
      });
    } catch {
      return {
        kind: "unavailable",
        why: signal?.aborted ? "aborted" : "network",
      };
    }
    if (response.status === 200) {
      try {
        return { kind: "answered", body: await response.json() };
      } catch {
        return {
          kind: "unavailable",
          why: signal?.aborted ? "aborted" : "unreadable",
        };
      }
    }
    switch (response.status) {
      case 401:
        return { kind: "credential" };
      case 403:
        return { kind: "not_permitted" };
      case 404:
        return { kind: "no_such_tool" };
      case 503: {
        const error = await errorOf(response);
        if (error?.maintenance === true) return { kind: "maintenance" };
        if (error?.error === "unavailable") {
          return {
            kind: "unavailable",
            why: "status",
            status: 503,
            ranNothing: true,
          };
        }
      }
    }
    return { kind: "unavailable", why: "status", status: response.status };
  }

  return {
    async list(app, credential, signal) {
      const answered = await ask(app, toolsPath, credential, signal);
      if (answered.kind !== "answered") return answered;
      const { tools } = (answered.body ?? {}) as { tools?: unknown };
      return Array.isArray(tools)
        ? { kind: "listed", tools }
        : { kind: "unavailable", why: "unreadable" };
    },

    async run(app, { name, ...call }, credential, signal) {
      const answered = await ask(app, toolPath(name), credential, signal, call);
      if (answered.kind !== "answered") return answered;
      const answer = (answered.body ?? {}) as Partial<
        Record<
          keyof (ToolAnswer & {
            result: unknown;
            refusal: Refusal;
            proposal: Proposed;
          }),
          unknown
        >
      >;
      const refusal = refusalFrom(answer.refusal);
      if (refusal) return { kind: "refusal", refusal };
      if ("proposal" in answer) {
        return isProposed(answer.proposal)
          ? { kind: "proposal", proposal: answer.proposal }
          : { kind: "unavailable", why: "unreadable" };
      }
      return "result" in answer
        ? { kind: "result", result: answer.result }
        : { kind: "unavailable", why: "unreadable" };
    },
  };
}

/**
 * A 503's body where it's the envelope's: with the Maintenance mark (ADR
 * 0048), or the App's own `unavailable`.
 */
async function errorOf(
  response: Response,
): Promise<Partial<ToolError> | undefined> {
  try {
    const error = (await response.json()) as Partial<ToolError> | null;
    return error !== null && typeof error === "object" ? error : undefined;
  } catch {
    return undefined;
  }
}

/**
 * A refusal as an App sent it, or undefined if it isn't one. A reason this
 * server doesn't know reads as `refused`: callers log the reason, so an App
 * can't put its own words, or a User's, in their logs.
 */
function refusalFrom(value: unknown): Refusal | undefined {
  if (value === null || typeof value !== "object") return undefined;
  const { reason, message } = value as Partial<Record<keyof Refusal, unknown>>;
  if (typeof reason !== "string" || typeof message !== "string") {
    return undefined;
  }
  const known = refusalReasons.find((each) => each === reason);
  return { reason: known ?? "refused", message };
}

function isProposed(value: unknown): value is Proposed {
  if (value === null || typeof value !== "object") return false;
  const { action, summary, fingerprint, link } = value as Partial<
    Record<keyof Proposed, unknown>
  >;
  return (
    [action, summary, fingerprint].every((each) => typeof each === "string") &&
    (link === undefined || typeof link === "string")
  );
}
