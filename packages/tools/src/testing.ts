// `@poc/tools/testing`: an App's Tools as a given User, without HTTP or the
// credential, for the tests beside each Tool; and the Apps' Tools in memory,
// standing in for the Shell's client in the Shell's tests; and the check of
// the examples an App commits for the Assistant's live checks.

import { isDeepStrictEqual } from "node:util";

import { FgaUnavailable } from "@poc/fga";

import { z } from "zod";

import type {
  AppToolCall,
  AppTools,
  NotAnswered,
  ToolOutcome,
  ToolsListed,
} from "./client.ts";
import { callStepOf, resultBytes, resultLimitBytes } from "./envelope.ts";
import { type AnyTool, callTool, DoFailed, listTools } from "./tool.ts";

export { type Ran, toolsAs } from "./as-user.ts";

/** The User an App's tests run its Tools as, where a test names no other. */
export const alice = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
};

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
 * input's check and the output's stripping, as its endpoint does, and
 * answers a Tool that throws as its endpoint would. An App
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
      try {
        const called = await callTool(
          tools,
          call.name,
          call.input,
          context,
          callStepOf(call),
        );
        return called.kind === "no-such-tool"
          ? { kind: "no-such-tool" }
          : called;
      } catch (error) {
        // As the running endpoint answers them: FGA's silence before a
        // `do`, its own 503; a `do` that failed, a 500.
        if (error instanceof FgaUnavailable) {
          return { ...failed, status: 503, ranNothing: true };
        }
        if (error instanceof DoFailed) return { ...failed, status: 500 };
        throw error;
      }
    },
  };
}

const noAddress: NotAnswered = { kind: "unavailable", why: "network" };

/** An App's answer with a status that says it failed. */
const failed = { kind: "unavailable", why: "status" } as const;

/** An App's committed examples: each Tool's results, by a name of their own. */
const committedExamples = z.record(
  z.string(),
  z.record(z.string(), z.unknown()),
);

/**
 * What's wrong with the example results an App commits beside its tool
 * list (`examples.json`), a sentence each: none when every one of `tools`
 * has an example, and every example is a result its Tool could return,
 * whole (it passes the declared output, with no field that would be
 * stripped) and within the limit the Shell holds a result to. The
 * Assistant's live checks hand these to the real models as the Tools'
 * results, so one that drifts from its Tool tests nothing.
 */
export function exampleProblems(
  tools: readonly AnyTool<never>[],
  examples: unknown,
): string[] {
  const committed = committedExamples.safeParse(examples);
  if (!committed.success) {
    return ["The examples aren't results by name, by Tool."];
  }
  const problems: string[] = [];
  for (const tool of tools) {
    const results = Object.entries(committed.data[tool.name] ?? {});
    if (results.length === 0) problems.push(`${tool.name} has no example.`);
    for (const [name, result] of results) {
      const example = `${tool.name}'s example ${name}`;
      const declared = tool.output.safeParse(result);
      if (!declared.success) {
        problems.push(`${example} isn't its declared output.`);
      } else if (!isDeepStrictEqual(declared.data, result)) {
        problems.push(`${example} has a field its declared output leaves out.`);
      } else if (resultBytes(result) > resultLimitBytes) {
        problems.push(`${example} is over ${resultLimitBytes} bytes.`);
      }
    }
  }
  for (const name of Object.keys(committed.data)) {
    if (!tools.some((tool) => tool.name === name)) {
      problems.push(`${name} isn't one of the Tools.`);
    }
  }
  return problems;
}
