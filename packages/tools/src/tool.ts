/**
 * A Tool: one thing an App offers the Assistant to look up or do as the
 * User. A plain object in MCP's shape, knowing nothing of how it's reached.
 */
import { z } from "zod";

import type {
  ListedTool,
  Proposed,
  Refusal,
  ToolCallStep,
  ToolListing,
} from "./envelope.ts";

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
 * A find Tool's `query`: text the records it finds contain, ignoring case.
 * The Tool describes it, for what it searches:
 * `query: searchText.describe("Text a Worker's name … contains …")`.
 */
export const searchText = z.string().trim().max(200).optional();

/**
 * A find Tool's `page`, from 1. The Tool describes it, for what it pages:
 * `page: pageNumber.describe("The page of matches, from 1.")`.
 */
export const pageNumber = z.number().int().min(1).optional();

/**
 * What a find Tool's result says of its pages: how many match, however
 * many rows it returns, the page it shows and how many there are. Spread
 * into its output: `z.object({ note, ...pageFields, … })`.
 */
export const pageFields = {
  total: z.number(),
  page: z.number(),
  pages: z.number(),
};

/**
 * What a schema says of a value sent for a record's id that isn't one: a
 * name, most often. A field that takes an id says it in these words, so
 * {@link invalidInput} can tell the model where an id comes from.
 */
const notAnId = "Not an id: ids have no spaces.";

/**
 * A record's id as a Tool takes one: never a name, which has spaces and
 * which FGA would refuse to be asked about, so a name is refused as
 * `invalid_input`, for the model to correct, before anything is asked.
 */
export const recordId = z
  .string()
  .trim()
  .regex(/^[\w-]{1,64}$/, notAnId);

/** What every Tool has, whether it reads or acts. */
interface ToolBase<Input, Output> {
  /** Its name within its App, such as `find_workers`. */
  name: string;
  /** What it answers or does and when to use it, for the model. */
  description: string;
  /** Whether its results carry Holidays' data. */
  carriesHolidays?: boolean;
  /** What it takes. */
  input: z.ZodType<Input>;
  /**
   * What it returns. Anything it returns beyond this is removed before it
   * leaves the App.
   */
  output: z.ZodType<Output>;
}

/**
 * A Tool that only looks things up. Its function is given the validated
 * input and whatever `Context` its App hands its Tools (its data, read as
 * the User, and their asker), and returns its result or a
 * {@link ToolRefusal}. It has no permission or validation rule of its own:
 * those sit in the App's data layer.
 */
export interface ReadingTool<
  Context,
  Input = unknown,
  Output = unknown,
> extends ToolBase<Input, Output> {
  kind: "reads";
  run(input: Input, context: Context): Promise<NoInfer<Output> | ToolRefusal>;
}

/** What a Tool's `propose` returns: a proposal, but for its `action`. */
type ProposedByTool = Pick<Proposed, "summary" | "fingerprint" | "link">;

/**
 * What a Tool's `do` returns in place of its result where it did nothing
 * because what it was about to do wasn't what the User confirmed.
 */
export class OutOfDate {
  /** What it would do now. */
  readonly proposed: ProposedByTool;
  constructor(proposed: ProposedByTool) {
    this.proposed = proposed;
  }
}

/**
 * For a `do` that works out what it's about to do where it writes, in its
 * own transaction, and finds it isn't what the User confirmed: it writes
 * nothing and returns this, with what it would do now. The call answers
 * it as `callTool` answers its own fresh look that differs.
 */
export function outOfDate(proposed: ProposedByTool): OutOfDate {
  return new OutOfDate(proposed);
}

/**
 * A Tool that does something, in two halves, so nothing is done that the
 * User hasn't been shown. Both are given what a {@link ReadingTool}'s
 * function is.
 */
export interface ActingTool<
  Context,
  Input = unknown,
  Output = unknown,
> extends ToolBase<Input, Output> {
  kind: "acts";
  /** What it does, as the heading the User confirms under: "Request Leave". */
  action: string;
  /**
   * Runs every check `do` would and writes nothing: what it would do with
   * this input, as a summary that states all of it, and a fingerprint of
   * what the summary was worked out from, with the `link` to where the
   * User would see it once done, if there's a page for that. Or its
   * refusal.
   */
  propose(
    input: Input,
    context: Context,
  ): Promise<ProposedByTool | ToolRefusal>;
  /**
   * What the call with `key` did, as `do` returned it then, or nothing if
   * no call with that key has done anything: read from where `do` stored
   * the key (`@poc/tools/keys`). A call with a key that has been used does
   * nothing more, and answers this.
   */
  done(key: string, context: Context): Promise<NoInfer<Output> | undefined>;
  /**
   * Does it, and returns its result. It stores `key` in the same
   * transaction as what it writes, so it happens once for a key however
   * often it's asked. `fingerprint` is the one the User confirmed, which
   * what it would do had a moment ago: a `do` whose records can change in
   * that moment works it out again where it writes, and returns
   * {@link outOfDate}, having written nothing, where it differs.
   */
  do(
    input: Input,
    context: Context,
    key: string,
    fingerprint: string,
  ): Promise<NoInfer<Output> | ToolRefusal | OutOfDate>;
}

/** A Tool: one that reads, or one that acts. */
export type Tool<Context, Input = unknown, Output = unknown> =
  ReadingTool<Context, Input, Output> | ActingTool<Context, Input, Output>;

/**
 * Any Tool an App with `Context` offers.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- each Tool's own input and output
export type AnyTool<Context> = Tool<Context, any, any>;

/**
 * Defines a Tool: its types come from its schemas, and its `Context` from
 * its function's second parameter. One that acts can't be defined without
 * its `propose`, its `do` and its `done`.
 */
export function defineTool<Context, Input, Output>(
  tool: ReadingTool<Context, Input, Output>,
): ReadingTool<Context, Input, Output>;
export function defineTool<Context, Input, Output>(
  tool: ActingTool<Context, Input, Output>,
): ActingTool<Context, Input, Output>;
export function defineTool<Context, Input, Output>(
  tool: Tool<Context, Input, Output>,
): Tool<Context, Input, Output> {
  return tool;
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
      const carriesHolidays = tool.carriesHolidays === true;
      return {
        name: tool.name,
        description: tool.description,
        input: z.toJSONSchema(tool.input, { io: "input" }),
        kind: tool.kind,
        carriesHolidays,
        holidays: carriesHolidays,
      };
    }),
  };
}

/** What became of a call to a Tool, whatever carried it. */
export type Called =
  | { kind: "result"; result: unknown }
  | { kind: "refusal"; refusal: Refusal }
  | { kind: "proposal"; proposal: Proposed }
  | { kind: "no_such_tool" };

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
 *
 * With `onlyReads`, as for the MCP gateway's credential (ADR 0101), it
 * refuses any Tool that doesn't say it reads, and any call with a step,
 * before anything of the Tool runs, its input's check included.
 *
 * A Tool that acts runs only the half `step` names, and is refused without
 * one: `propose` answers what it would do, and writes nothing. `do` takes
 * the call's `key` and `fingerprint`, and:
 *
 * - answers what the first call with that key did, doing nothing more;
 * - else works out afresh what it would do, as `propose` does, and passes
 *   on its refusal;
 * - answers that as a proposal, doing nothing, where its fingerprint isn't
 *   the call's: what the User confirmed is out of date;
 * - else does it. What `do` throws is thrown as a {@link DoFailed}, and a
 *   `do` that found it {@link outOfDate} itself is answered as a proposal
 *   too.
 *
 * Before it answers that it did nothing (a refusal, or a proposal), it
 * asks what the key did once more: another call with the same key may have
 * done it meanwhile, after which a fresh look would refuse or differ.
 *
 * A Tool that reads takes no step.
 */
export async function callTool<Context>(
  tools: readonly AnyTool<Context>[],
  name: string,
  input: unknown,
  context: Context,
  { step, key, fingerprint }: ToolCallStep = {},
  { onlyReads = false }: { onlyReads?: boolean } = {},
): Promise<Called> {
  const tool = tools.find((each) => each.name === name);
  if (!tool) return { kind: "no_such_tool" };
  if (onlyReads && (tool.kind !== "reads" || step)) {
    return miscalled("This caller can only run tools that read.");
  }
  if (tool.kind === "acts" && !step) {
    return miscalled("This tool acts, so it can't be run without a step.");
  }
  const parsed = tool.input.safeParse(input ?? {});
  if (!parsed.success) {
    return { kind: "refusal", refusal: invalidInput(parsed.error) };
  }
  /** `returned`, stripped to the Tool's declared output. */
  const result = (returned: unknown): Called => {
    const declared = tool.output.safeParse(returned);
    if (!declared.success) {
      throw new Error(
        `The Tool ${name} returned what its output doesn't declare: ${z.prettifyError(declared.error)}`,
      );
    }
    return { kind: "result", result: declared.data };
  };
  if (tool.kind === "reads") {
    const returned = await tool.run(parsed.data, context);
    return returned instanceof ToolRefusal
      ? { kind: "refusal", refusal: returned.refusal }
      : result(returned);
  }

  if (step !== "do") {
    const proposed = await tool.propose(parsed.data, context);
    return proposed instanceof ToolRefusal
      ? { kind: "refusal", refusal: proposed.refusal }
      : proposal(tool, proposed);
  }

  if (!key || fingerprint === undefined) {
    return miscalled(
      "This tool does nothing without the key and the fingerprint of what was confirmed.",
    );
  }
  /** What the call with this key did, if one has done anything by now. */
  const first = async () => {
    const made = await tool.done(key, context);
    return made === undefined ? undefined : result(made);
  };
  /**
   * `answer`, that this call did nothing, unless another with its key has
   * done it meanwhile: then what that one did, which is what became of it.
   */
  const unlessDoneMeanwhile = async (answer: Called) =>
    (await first()) ?? answer;

  const already = await first();
  if (already) return already;
  const proposed = await tool.propose(parsed.data, context);
  if (proposed instanceof ToolRefusal) {
    return unlessDoneMeanwhile({ kind: "refusal", refusal: proposed.refusal });
  }
  if (proposed.fingerprint !== fingerprint) {
    return unlessDoneMeanwhile(proposal(tool, proposed));
  }
  let returned: unknown;
  try {
    returned = await tool.do(parsed.data, context, key, fingerprint);
  } catch (error) {
    throw new DoFailed(name, error);
  }
  if (returned instanceof OutOfDate) {
    return unlessDoneMeanwhile(proposal(tool, returned.proposed));
  }
  return returned instanceof ToolRefusal
    ? unlessDoneMeanwhile({ kind: "refusal", refusal: returned.refusal })
    : result(returned);
}

/**
 * Thrown in place of whatever a Tool's `do` threw, its `cause`. Once `do`
 * has begun, nobody can say that nothing was done, whatever went wrong: so
 * it's never answered as the App's own "unavailable", which says just that.
 */
export class DoFailed extends Error {
  constructor(tool: string, cause: unknown) {
    super(`The Tool ${tool} failed once its do had begun.`, { cause });
    this.name = "DoFailed";
  }
}

/** What `tool` would do, as its call answers it. */
function proposal(
  tool: ActingTool<never>,
  { summary, fingerprint, link }: ProposedByTool,
): Called {
  return {
    kind: "proposal",
    proposal: {
      action: tool.action,
      summary,
      fingerprint,
      ...(link !== undefined && { link }),
    },
  };
}

/** A refusal in `@poc/tools`' own words, of a call it can't run as asked. */
function miscalled(message: string): Called {
  return { kind: "refusal", refusal: { reason: "invalid_call", message } };
}
