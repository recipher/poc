/**
 * A Tool: one thing an App offers the Assistant to look up or do as the
 * User. A plain object in MCP's shape, knowing nothing of how it's reached.
 */
import { z } from "zod";

import type { ListedTool, Refusal, ToolKind, ToolListing } from "./envelope.ts";

/** A refusal a Tool's function returns in place of its result. */
export class ToolRefusal {
  readonly refusal: Refusal;
  constructor(refusal: Refusal) {
    this.refusal = refusal;
  }
}

/**
 * A Tool's refusal in its own words, which reach the model: say what it
 * won't do and what would work, and nothing of a record the User may not
 * see.
 */
export function refuse(message: string): ToolRefusal {
  return new ToolRefusal({ reason: "refused", message });
}

/**
 * The one refusal for a record not found, a `what` such as "Worker". A
 * Tool answers it for a record that doesn't exist and for one the User may
 * not see alike, so the answer never says which.
 */
export function notFound(what: string): ToolRefusal {
  return new ToolRefusal({
    reason: "not_found",
    message: `No such ${what} among those the User can see.`,
  });
}

/**
 * The optional `note` at the top of a result: one sentence that depends on
 * what the call found, for the model to pass on. Declare it first in a
 * Tool's output: `z.object({ note, … })`.
 */
export const note = z
  .string()
  .optional()
  .describe("A sentence about this result, to pass on in its own words.");

/**
 * A record's id as a Tool takes one: never a name, which has spaces and
 * which FGA would refuse to be asked about, so a name is refused as
 * `invalid_input`, for the model to correct, before anything is asked.
 */
export const recordId = z
  .string()
  .trim()
  .regex(/^[\w-]{1,64}$/, "Not an id: ids have no spaces.");

/**
 * A Tool. Its function is given the validated input and whatever `Context`
 * its App hands its Tools (its data, read as the User, and their asker),
 * and returns its result or a {@link ToolRefusal}. It has no permission or
 * validation rule of its own: those sit in the App's data layer.
 */
export interface Tool<Context, Input = unknown, Output = unknown> {
  /** Its name within its App, such as `find_workers`. */
  name: string;
  /** What it answers and when to use it, for the model. */
  description: string;
  /**
   * Whether it only `reads` or `acts`. One that doesn't say counts as one
   * that acts.
   */
  kind?: ToolKind;
  /** Whether its results carry Holidays' data. */
  carriesHolidays?: boolean;
  /** What it takes. */
  input: z.ZodType<Input>;
  /**
   * What it returns. Anything it returns beyond this is removed before it
   * leaves the App.
   */
  output: z.ZodType<Output>;
  run(input: Input, context: Context): Promise<Output | ToolRefusal>;
}

/**
 * Any Tool an App with `Context` offers.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- each Tool's own input and output
export type AnyTool<Context> = Tool<Context, any, any>;

/**
 * Defines a Tool: its types come from its schemas, and its `Context` from
 * its function's second parameter.
 */
export function defineTool<Context, Input, Output>(
  tool: Tool<Context, Input, Output>,
): Tool<Context, Input, Output> {
  return tool;
}

/** A Tool's kind: `acts`, unless it says it reads. */
function kindOf(tool: AnyTool<never>): ToolKind {
  return tool.kind === "reads" ? "reads" : "acts";
}

/**
 * What the listing endpoint answers for `tools`. Throws if two share a
 * name.
 */
export function listTools(tools: readonly AnyTool<never>[]): ToolListing {
  const names = new Set<string>();
  return {
    tools: tools.map((tool): ListedTool => {
      if (names.has(tool.name)) {
        throw new Error(`Two Tools are named ${tool.name}.`);
      }
      names.add(tool.name);
      return {
        name: tool.name,
        description: tool.description,
        input: z.toJSONSchema(tool.input, { io: "input" }),
        kind: kindOf(tool),
        holidays: tool.carriesHolidays === true,
      };
    }),
  };
}

/** What became of a call to a Tool, whatever carried it. */
export type Called =
  | { kind: "result"; result: unknown }
  | { kind: "refusal"; refusal: Refusal }
  | { kind: "no-such-tool" };

/**
 * What a schema says of a value sent for a record's id that isn't one: a
 * name, most often. A field that takes an id says it in these words, so
 * {@link invalidInput} can tell the model where an id comes from.
 */
const notAnId = "Not an id: ids have no spaces.";

/** What the model is told to do about input that doesn't fit, by what's wrong. */
const hints = {
  id: "An id comes from the result of a find tool, never from a name: look the record up first, then send its id.",
  other: "Check the tool's description and send the input again, corrected.",
};

/** Whether any of `issues`, or of a union's own inside them, says `message`. */
const says = (issues: readonly z.core.$ZodIssue[], message: string): boolean =>
  issues.some(
    (issue) =>
      issue.message === message ||
      (issue.code === "invalid_union" &&
        issue.errors.some((each) => says(each, message))),
  );

/**
 * The refusal for input that doesn't fit a Tool's schema, saying which
 * fields and why, then in a sentence what to send instead, for the model
 * to correct: where an id comes from if a field refused one, and
 * otherwise to read the Tool's description.
 */
export function invalidInput(error: z.ZodError): Refusal {
  const hint = says(error.issues, notAnId) ? hints.id : hints.other;
  return {
    reason: "invalid_input",
    message: `The input doesn't fit: ${z.prettifyError(error)}\n${hint}`,
  };
}

/**
 * Runs the Tool `name` of `tools` with `input`, in `context`: checks the
 * input against the Tool's schema, runs it, and strips its result to its
 * declared output. A result that doesn't fit its output throws, so nothing
 * undeclared leaves the App. Asks nothing of who's calling: that's the
 * credential's and the gate's, before this.
 */
export async function callTool<Context>(
  tools: readonly AnyTool<Context>[],
  name: string,
  input: unknown,
  context: Context,
): Promise<Called> {
  const tool = tools.find((each) => each.name === name);
  if (!tool) return { kind: "no-such-tool" };
  if (kindOf(tool) === "acts") {
    return {
      kind: "refusal",
      refusal: {
        reason: "refused",
        message: "This tool acts, so it can't be run.",
      },
    };
  }
  const parsed = tool.input.safeParse(input ?? {});
  if (!parsed.success) {
    return { kind: "refusal", refusal: invalidInput(parsed.error) };
  }
  const returned = await tool.run(parsed.data, context);
  if (returned instanceof ToolRefusal) {
    return { kind: "refusal", refusal: returned.refusal };
  }
  const declared = tool.output.safeParse(returned);
  if (!declared.success) {
    throw new Error(
      `The Tool ${name} returned what its output doesn't declare: ${z.prettifyError(declared.error)}`,
    );
  }
  return { kind: "result", result: declared.data };
}
