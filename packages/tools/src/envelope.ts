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

/** The request header that carries the credential. Never `Cookie`. */
export const credentialHeader = "X-Poc-Credential";

/** The path, at an App's own origin, that lists its Tools. */
export const toolsPath = "/tools";

/** The path, at an App's own origin, that runs the Tool `name`. */
export function toolPath(name: string): string {
  return `${toolsPath}/${encodeURIComponent(name)}`;
}

/** Whether `pathname`, at an App's own origin, is a tool endpoint's. */
export function isToolPath(pathname: string): boolean {
  return pathname === toolsPath || pathname.startsWith(`${toolsPath}/`);
}

/**
 * Whether a Tool only looks things up or does something. A Tool that
 * doesn't say is listed as one that acts.
 */
export type ToolKind = "reads" | "acts";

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

/** What the listing endpoint answers. */
export interface ToolListing {
  tools: ListedTool[];
}

/** What the running endpoint takes. */
export interface ToolCall {
  input?: unknown;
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
 * A result's size as the Shell measures it against its limit: the bytes of
 * its JSON.
 */
export function resultBytes(result: unknown): number {
  return new TextEncoder().encode(JSON.stringify(result)).length;
}
