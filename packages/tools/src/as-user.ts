// An App's Tools as a given User, past the credential: the tool gate, then
// the call, as the endpoints do. What `@poc/tools/testing` gives each
// Tool's test and `@poc/tools/script` runs a Tool with.

import { type Asker, FgaUnavailable } from "@poc/fga";

import {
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
        if (called.kind === "no_such_tool") return { status: 404 };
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
