// `@poc/tools/client`: how the Shell's server reaches the Apps' Tools, over
// the envelope. Server-only, and the Shell's alone: an App never calls it.

import {
  credentialHeader,
  type Proposed,
  type Refusal,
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
 * - `not-permitted`: a 403, the User may not use the App's Tools.
 * - `no-such-tool`: a 404.
 * - `maintenance`: a 503 with the Maintenance mark.
 * - `unavailable`: the App didn't answer, and `why`: any other `status`, a
 *   `network` failure (or an App with no address on this stage), a 200 whose
 *   body is `unreadable`, or the caller's signal ending the wait (`aborted`).
 *   The Shell's reply names its own giving up on a call as `timeout`.
 */
export type NotAnswered =
  | { kind: "credential" }
  | { kind: "not-permitted" }
  | { kind: "no-such-tool" }
  | { kind: "maintenance" }
  | {
      kind: "unavailable";
      why: "status" | "network" | "unreadable" | "aborted" | "timeout";
      status?: number;
    };

/** What became of asking an App for its Tools: the list as it sent it. */
export type ToolsListed = { kind: "listed"; tools: unknown[] } | NotAnswered;

/** What became of running one of an App's Tools. */
export type ToolOutcome =
  | { kind: "result"; result: unknown }
  | { kind: "refusal"; refusal: Refusal }
  | { kind: "proposal"; proposal: Proposed }
  | NotAnswered;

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
 * The Apps' Tools over HTTP, at each App's own origin: `urlOf` gives the
 * App `slug`'s, or none where it has no address on this stage. It never
 * follows a redirect, so an App that doesn't serve the endpoints yet (and
 * answers with its sign-in) reads as not answering. An App at a hostname
 * under `localhost`, as under `sst dev` and in e2e, is asked at `localhost`
 * itself: a browser resolves `worker.poc.localhost`, but Node may not.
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
  ): Promise<{ kind: "answered"; body: unknown } | NotAnswered> {
    const origin = urlOf(app);
    if (!origin) return { kind: "unavailable", why: "network" };
    let response: Response;
    try {
      const url = new URL(path, origin);
      if (url.hostname.endsWith(".localhost")) url.hostname = "localhost";
      response = await send(url, {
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
        return { kind: "not-permitted" };
      case 404:
        return { kind: "no-such-tool" };
      case 503:
        if (await isMaintenance(response)) return { kind: "maintenance" };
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
      if (isRefusal(answer.refusal)) {
        return { kind: "refusal", refusal: answer.refusal };
      }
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

/** Whether a 503 carries the Maintenance mark (ADR 0048). */
async function isMaintenance(response: Response): Promise<boolean> {
  try {
    const error = (await response.json()) as Partial<ToolError> | null;
    return error?.maintenance === true;
  } catch {
    return false;
  }
}

function isRefusal(value: unknown): value is Refusal {
  if (value === null || typeof value !== "object") return false;
  const { reason, message } = value as Partial<Refusal>;
  return typeof reason === "string" && typeof message === "string";
}

function isProposed(value: unknown): value is Proposed {
  if (value === null || typeof value !== "object") return false;
  const { action, summary, fingerprint } = value as Partial<Proposed>;
  return [action, summary, fingerprint].every(
    (each) => typeof each === "string",
  );
}
