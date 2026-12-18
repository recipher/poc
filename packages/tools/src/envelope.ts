/**
 * The envelope: what an App's two tool endpoints take and answer, over plain
 * HTTP. Part of the Shell–App contract (ADR 0024, `@poc/frame`'s README),
 * so it changes additively. The Tools themselves are outside the contract.
 *
 * - `GET /tools` answers 200 with a {@link ToolListing}.
 * - `POST /tools/<name>`, with a {@link ToolCall} as JSON, answers 200 with
 *   a {@link ToolAnswer}: the Tool's result, or a refusal the model can
 *   correct or explain.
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
 * Whether a Tool only looks things up or does something. A Tool that
 * doesn't say is listed as one that acts.
 */
const toolKinds = ["reads", "acts"] as const;
export type ToolKind = (typeof toolKinds)[number];

/** A Tool as the listing endpoint gives it. */
export interface ListedTool {
  name: string;
  description: string;
  /** What it takes, as JSON Schema. */
  input: Record<string, unknown>;
  kind: ToolKind;
  /** Whether its results carry Holidays' data. */
  holidays: boolean;
}

/**
 * A Tool as the Shell reads it from an App's listing, which it doesn't
 * trust to be well formed: `kind` and `holidays` may be left out, and a
 * Tool that doesn't say whether it reads or acts counts as one that acts.
 * The name's characters are those Bedrock takes.
 */
export const listedTool = z.object({
  name: z.string().regex(/^[a-zA-Z0-9_-]+$/),
  description: z.string().min(1),
  input: z
    .record(z.string(), z.unknown())
    .refine((schema) => schema.type === "object"),
  kind: z.enum(toolKinds).default("acts"),
  holidays: z.boolean().default(false),
}) satisfies z.ZodType<ListedTool>;

/** What the listing endpoint answers. */
export interface ToolListing {
  tools: ListedTool[];
}

/** What the running endpoint takes. */
export interface ToolCall {
  input?: unknown;
  /**
   * The Conversation and reply the call is for, by their ids, which the App
   * only logs beside the call. Optional: a call without them runs the same.
   */
  asked?: { conversation: string; reply: string };
}

/**
 * Why a Tool refused, in words for the model:
 *
 * - `invalid_input`: the input's fields don't fit, which the model can
 *   correct.
 * - `not_found`: no such record, or one the User may not see, in the one
 *   wording for both.
 * - `refused`: anything else the Tool won't do, in its own words.
 */
export interface Refusal {
  reason: "invalid_input" | "not_found" | "refused";
  message: string;
}

/** What the running endpoint answers with 200. */
export type ToolAnswer = { result: unknown } | { refusal: Refusal };

/**
 * What either endpoint answers when it isn't 200. `maintenance` marks a 503
 * that is Maintenance (ADR 0048), not FGA's or a record's silence.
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
   * `result`, a refusal's reason (`invalid_input`, `not_found`, `refused`),
   * or why there was neither (such as `no_such_tool` or `unavailable`).
   */
  outcome: string;
  rows?: number;
}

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
