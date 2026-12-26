/**
 * The envelope: what an App's two tool endpoints take and answer, over plain
 * HTTP. Part of the Shell–App contract (ADR 0024, `@poc/frame`'s README),
 * so it changes additively. The Tools themselves are outside the contract.
 *
 * - `GET /tools` answers 200 with a {@link ToolListing}.
 * - `POST /tools/<name>`, with a {@link ToolCall} as JSON, answers 200 with
 *   a {@link ToolAnswer}: the Tool's result, a refusal the model can
 *   correct or explain, or, of a Tool that acts, what it would do: at its
 *   `propose` step, and at its `do` step where that's no longer what the
 *   call's fingerprint is of, when nothing was done.
 * - Either answers a {@link ToolError} otherwise: 401 for a refused
 *   credential or a signed-out User, 403 when the User may not use the
 *   App's Tools, 404 for no such Tool, and 503 under Maintenance, marked
 *   with `maintenance`, or when FGA or the Session's records don't answer.
 *
 * Both take only the credential (ADR 0091), in the {@link credentialHeader}.
 */

import { z } from "zod";

/** The request header that carries the credential. Never `Cookie`. */
export const credentialHeader = "X-Poc-Credential";

/** The path, at an App's own origin, that lists its Tools. */
export const toolsPath = "/tools";

/** The path, at an App's own origin, that runs the Tool `name`. */
export function toolPath(name: string): string {
  return `${toolsPath}/${encodeURIComponent(name)}`;
}

/**
 * `pathname` as React Router reads it to match a route: each segment
 * percent-decoded, an encoded `/` staying encoded, and in one case, since
 * its matching ignores case.
 */
function asMatched(pathname: string): string {
  try {
    return pathname
      .split("/")
      .map((segment) => decodeURIComponent(segment).replace(/\//g, "%2F"))
      .join("/")
      .toLowerCase();
  } catch {
    // Not valid percent-encoding: the router matches it as written.
    return pathname.toLowerCase();
  }
}

/**
 * Whether `pathname`, at an App's own origin and as the request has it, is
 * a tool endpoint's: exactly `/tools` or `/tools/<name>`, with or without a
 * trailing slash, however it's cased or encoded (`/Tools`, `/%74ools`).
 * Nothing else under `/tools/` is: a deeper path is a page's, and so is one
 * ending `.data`, which React Router reads as a request for the data of the
 * page at the path before it, the root's loader included.
 */
export function isToolPath(pathname: string): boolean {
  const [empty, tools, name, slash, ...deeper] = asMatched(pathname).split("/");
  return (
    empty === "" &&
    `/${tools}` === toolsPath &&
    !name?.endsWith(".data") &&
    !slash &&
    deeper.length === 0
  );
}

/**
 * Whether `pathname` is, in the same way, `GET /home`'s: what Home's server
 * reads of an App, by a credential of its own (ADR 0107), and no Tool.
 */
export function isHomePath(pathname: string): boolean {
  return /^\/home\/?$/.test(asMatched(pathname));
}

/**
 * Whether a Tool only looks things up or does something. One listed
 * without a kind counts as one that acts.
 */
const toolKinds = ["reads", "acts"] as const;
export type ToolKind = (typeof toolKinds)[number];

/**
 * Which half of a Tool that acts a call runs: `propose` checks the input
 * and says what would be done, writing nothing, and `do` does it, once for
 * the call's `key` and only if what it would do still has the call's
 * `fingerprint`. One that acts is refused without a step; one that reads
 * takes none.
 */
export type ToolStep = "propose" | "do";

/** The steps, for reading one off a call. */
const toolSteps: readonly ToolStep[] = ["propose", "do"];

/** `value` as a call's step, or none where it isn't one. */
export function stepOf(value: unknown): ToolStep | undefined {
  return toolSteps.find((step) => step === value);
}

/** How a call runs a Tool that acts: its step, and what `do` takes with it. */
export type ToolCallStep = Pick<ToolCall, "step" | "key" | "fingerprint">;

/**
 * How `call` runs a Tool that acts, whatever its body holds: a step that
 * is one, and a key and a fingerprint that are strings.
 */
export function callStepOf(call: ToolCall): ToolCallStep {
  const { key, fingerprint } = call as Record<string, unknown>;
  return {
    step: stepOf(call.step),
    ...(typeof key === "string" && { key }),
    ...(typeof fingerprint === "string" && { fingerprint }),
  };
}

/**
 * What a Tool that acts would do, from its `propose` step, with nothing
 * done: the App's words, never the model's.
 */
export interface Proposed {
  /** What the Tool does, as a heading: "Request Leave". */
  action: string;
  /** Everything it would do with this input, in a line. */
  summary: string;
  /**
   * What the summary was worked out from, in a form the App chooses: the
   * App compares it with a fresh one before it does anything.
   */
  fingerprint: string;
  /**
   * The Shell path where the User would see it once done, inside the
   * Tool's own App: what they're sent to check when nobody can say whether
   * it was done.
   */
  link?: string;
}

/** A Tool as the listing endpoint gives it. */
export interface ListedTool {
  name: string;
  description: string;
  /** What it takes, as JSON Schema. */
  input: Record<string, unknown>;
  kind: ToolKind;
  /** Whether its results carry Holidays' data. */
  carriesHolidays: boolean;
  /** @deprecated For Shells at Contract level 2. */
  holidays: boolean;
}

/**
 * A Tool as the Shell reads it from an App's listing, which it doesn't
 * trust to be well formed: `kind` and the Holidays mark may be left out, and a
 * Tool that doesn't say whether it reads or acts counts as one that acts.
 * The name's characters are those Bedrock takes.
 */
export const listedTool = z
  .object({
    name: z.string().regex(/^[a-zA-Z0-9_-]+$/),
    description: z.string().min(1),
    input: z
      .record(z.string(), z.unknown())
      .refine((schema) => schema.type === "object"),
    kind: z.enum(toolKinds).default("acts"),
    carriesHolidays: z.boolean().default(false),
    holidays: z.boolean().default(false),
  })
  .transform(({ holidays, ...tool }) => ({
    ...tool,
    // Level 2 Apps send only holidays. Preserve either mark for the purge.
    carriesHolidays: tool.carriesHolidays || holidays,
  })) satisfies z.ZodType<Omit<ListedTool, "holidays">>;

/** What the listing endpoint answers. */
export interface ToolListing {
  tools: ListedTool[];
}

/** What the running endpoint takes. */
export interface ToolCall {
  input?: unknown;
  /** The step of a Tool that acts. */
  step?: ToolStep;
  /**
   * With `do`: what the App does only once. A later call with the same key
   * does nothing, and is answered what the first did.
   */
  key?: string;
  /**
   * With `do`: the fingerprint of the proposal the User confirmed. The App
   * does nothing if what it would do now has another.
   */
  fingerprint?: string;
  /**
   * The Conversation and reply the call is for, by their ids, which the App
   * only logs beside the call. Optional: a call without them runs the same.
   */
  asked?: { conversation: string; reply: string };
}

/** Every reason of a {@link Refusal}'s. */
export const refusalReasons = [
  "invalid_input",
  "not_found",
  "refused",
  "invalid_call",
] as const;

/**
 * Why a Tool refused, in words for the model:
 *
 * - `invalid_input`: the input's fields don't fit, which the model can
 *   correct.
 * - `not_found`: no such record, or one the User may not see, in the one
 *   wording for both.
 * - `refused`: anything else the Tool won't do, in its own words.
 * - `invalid_call`: the call can't be run as it was made, which is its
 *   caller's mistake and never the model's: a Tool that acts called with no
 *   step, `do` without its key and fingerprint, or anything but a Tool that
 *   reads, with no step, called with the MCP gateway's credential.
 */
export interface Refusal {
  reason: (typeof refusalReasons)[number];
  message: string;
}

/** What the running endpoint answers with 200. */
export type ToolAnswer =
  { result: unknown } | { refusal: Refusal } | { proposal: Proposed };

/**
 * What either endpoint answers when it isn't 200. `maintenance` marks a 503
 * that is Maintenance (ADR 0048), not FGA's or a record's silence, which is
 * `unavailable`. Either is the App's word that the call ran nothing: an
 * endpoint never answers one once a Tool's `do` has begun.
 */
export interface ToolError {
  error:
    | "credential"
    | "not_permitted"
    | "no_such_tool"
    | "maintenance"
    | "unavailable";
  maintenance?: true;
}

/**
 * The most rows a page of any list in a result holds. Every list gives its
 * exact total beside them.
 */
export const listSize = 25;

/**
 * The most bytes of one result the Shell hands the model: a larger one is
 * refused as too much, and isn't kept.
 */
export const resultLimitBytes = 16 * 1024;

/**
 * A result's size as the Shell measures it against its limit: the bytes of
 * its JSON.
 */
export function resultBytes(result: unknown): number {
  return new TextEncoder().encode(JSON.stringify(result)).length;
}

/**
 * What the Shell and the App each log for one tool call: the Tool (by its
 * name within its App), the App, the User's `sub`, the Conversation and
 * reply it's for, how long it took in ms, what became of it and, for a
 * result, its row count. Never the input or the result.
 */
export interface ToolCallLog {
  tool: string;
  /** None only where the Shell answers a call to a Tool no App offers. */
  app?: string;
  sub: string;
  conversation?: string;
  reply?: string;
  ms: number;
  /**
   * `result`, `proposal`, `out_of_date` for a `do` whose proposal had
   * changed ({@link loggedOutOfDate}), a refusal's reason (`invalid_input`,
   * `not_found`, `refused`, `invalid_call`),
   * or why there was none of them (such as `no_such_tool` or
   * `unavailable`).
   */
  outcome: string;
  rows?: number;
}

/**
 * A call's `outcome` in the log where a `do` did nothing because what it
 * would do was no longer what the User confirmed.
 */
export const loggedOutOfDate = "out_of_date";

/**
 * A result's row count, for the log: how many rows its list holds (the
 * first list at its top), or 1 for a result that is one record.
 */
export function rowCount(result: unknown): number {
  if (Array.isArray(result)) return result.length;
  if (result === null || typeof result !== "object") return 1;
  const list = Object.values(result).find((value) => Array.isArray(value));
  return list ? (list as unknown[]).length : 1;
}

/** An id as a log may hold it: short, and nothing a log line could be forged with. */
const loggable = /^[\w-]{1,64}$/;

/** Whether `id` is fit to log: an id or a name, never free text. */
export function fitToLog(id: unknown): id is string {
  return typeof id === "string" && loggable.test(id);
}

/** What `call` says it's for, for the log: only ids fit to log. */
export function askedOf(
  call: ToolCall | null | undefined,
): Pick<ToolCallLog, "conversation" | "reply"> {
  const { conversation, reply } = call?.asked ?? {};
  return {
    ...(fitToLog(conversation) && { conversation }),
    ...(fitToLog(reply) && { reply }),
  };
}

/** How loudly a tool call is logged. */
export type ToolCallLogLevel = "info" | "warn" | "error";

/** Logs one tool call, as a line of JSON at `level`. */
export function logToolCall(
  entry: ToolCallLog,
  level: ToolCallLogLevel = "info",
): void {
  console[level](JSON.stringify({ log: "tool-call", ...entry }));
}
