// `@poc/tools/testing`: an App's Tools as a given User, without HTTP or the
// credential, for the tests beside each Tool; and the Apps' Tools in memory,
// standing in for the Shell's client in the Shell's tests.

import { type Asker, FgaUnavailable } from "@poc/fga";

import type {
  AppToolCall,
  AppTools,
  NotAnswered,
  ToolOutcome,
  ToolsListed,
} from "./client.ts";
import {
  callStepOf,
  type ListedTool,
  type Proposed,
  type Refusal,
  resultBytes,
  type ToolCallStep,
} from "./envelope.ts";
import { mayUseTools } from "./gate.ts";
import { type AnyTool, callTool, listTools } from "./tool.ts";

/**
 * What a call answers, as the running endpoint would past the credential:
 * its status, and with 200 the result and its size in bytes, as the Shell
 * measures it, or the refusal.
 */
export type Ran =
  | { status: 200; result: unknown; bytes: number }
  | { status: 200; refusal: Refusal }
  | { status: 200; proposal: Proposed }
  | { status: 403 | 404 | 503 };

/**
 * The Tools of the App `slug` as one User: `asker` is theirs
 * (`@poc/fga/testing`'s `fakeAsker`, with their grants), and `context` what
 * the App hands its Tools for them, its data read as that User. `run` and
 * `list` go through the tool gate, the input's check and the output's
 * stripping, as the endpoints do.
 */
export function toolsAs<Context>({
  slug,
  tools,
  asker,
  context,
}: {
  slug: string;
  tools: readonly AnyTool<Context>[];
  asker: Asker;
  context: Context;
}) {
  /** `answer`'s, past the gate: 403 on its "no" and 503 on FGA's silence. */
  async function gated<T>(answer: () => Promise<T>) {
    try {
      if (!(await mayUseTools(asker, slug))) return { status: 403 as const };
      return await answer();
    } catch (error) {
      if (!(error instanceof FgaUnavailable)) throw error;
      return { status: 503 as const };
    }
  }

  return {
    /**
     * Runs the Tool `name` with `input`: one that acts, at `at`'s step,
     * with the key and fingerprint its `do` takes.
     */
    run: (name: string, input: unknown, at?: ToolCallStep): Promise<Ran> =>
      gated(async (): Promise<Ran> => {
        const called = await callTool(tools, name, input, context, at);
        if (called.kind === "no-such-tool") return { status: 404 };
        if (called.kind === "proposal") {
          return { status: 200, proposal: called.proposal };
        }
        return called.kind === "result"
          ? {
              status: 200,
              result: called.result,
              bytes: resultBytes(called.result),
            }
          : { status: 200, refusal: called.refusal };
      }),
    /** Lists the Tools. */
    list: (): Promise<
      { status: 200; tools: ListedTool[] } | { status: 403 | 503 }
    > => gated(async () => ({ status: 200 as const, ...listTools(tools) })),
  };
}

/** An App in {@link fakeAppTools}: its Tools, and what it hands them. */
export interface FakeApp {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- each App's own context
  tools: readonly AnyTool<any>[];
  context?: unknown;
}

/**
 * The Apps' Tools in memory, with no HTTP, credential check or tool gate:
 * what the Shell's tests give it in place of `httpAppTools`. Tests can read
 * what it was asked and make an App stop answering.
 */
export interface FakeAppTools extends AppTools {
  /** Every Tool run, oldest first, with the credential it came with. */
  readonly calls: (AppToolCall & { app: string; credential: string })[];
  /** Every App asked for its list, oldest first. */
  readonly lists: { app: string; credential: string }[];
  /**
   * From now on `app` answers every request with `as`: one of the ways an
   * App doesn't answer, or `"never"`, when it's silent until the caller
   * gives up. With no `as` it answers as itself again.
   */
  answer(app: string, as?: NotAnswered | "never"): void;
  /** From now on `app` lists `tools`, as they are, whatever its own. */
  listing(app: string, tools: unknown[]): void;
}

/**
 * {@link FakeAppTools} for `apps`, by slug. Each runs its Tools through the
 * input's check and the output's stripping, as its endpoint does. An App
 * that isn't among them has no address: it never answers.
 */
export function fakeAppTools(apps: Record<string, FakeApp>): FakeAppTools {
  const calls: FakeAppTools["calls"] = [];
  const lists: FakeAppTools["lists"] = [];
  const answers = new Map<string, NotAnswered | "never">();
  const listings = new Map<string, unknown[]>();

  /** What `app` answers before its Tools are looked at, if anything. */
  async function unanswered(
    app: string,
    signal: AbortSignal | undefined,
  ): Promise<NotAnswered | undefined> {
    const as = apps[app] ? answers.get(app) : noAddress;
    if (as !== "never") return as;
    await new Promise<void>((resolve) => {
      if (signal?.aborted) resolve();
      signal?.addEventListener("abort", () => resolve(), { once: true });
    });
    return { kind: "unavailable", why: "aborted" };
  }

  return {
    calls,
    lists,
    answer(app, as) {
      if (as) answers.set(app, as);
      else answers.delete(app);
    },
    listing(app, tools) {
      listings.set(app, tools);
    },

    async list(app, credential, signal): Promise<ToolsListed> {
      lists.push({ app, credential });
      const not = await unanswered(app, signal);
      if (not) return not;
      return {
        kind: "listed",
        tools: listings.get(app) ?? listTools(apps[app].tools).tools,
      };
    },

    async run(app, call, credential, signal): Promise<ToolOutcome> {
      calls.push({ ...call, app, credential });
      const not = await unanswered(app, signal);
      if (not) return not;
      const { tools, context } = apps[app];
      const called = await callTool(
        tools,
        call.name,
        call.input,
        context,
        callStepOf(call),
      );
      return called.kind === "no-such-tool" ? { kind: "no-such-tool" } : called;
    },
  };
}

const noAddress: NotAnswered = { kind: "unavailable", why: "network" };
