import type { ToolListLog } from "@poc/tools/gather";

import type { TokenRefusal } from "./token.ts";

/**
 * What the gateway logs. No line ever holds a token, or any part of one, a
 * Tool's input or its result.
 */
export type LogLine =
  | { event: "token_refused"; reason: TokenRefusal }
  | { event: "token_unchecked"; reason: "keys_unavailable" }
  /** A swap at Auth0, how long it took in ms, and what failed, if it did. */
  | { event: "token_swap"; ms: number; failure?: string }
  /** A credential that couldn't be signed, by its error's name alone. */
  | { event: "credential_unsigned"; app: string; error: string }
  /** A call that couldn't be counted, and went on, by the error's name alone. */
  | { event: "call_uncounted"; error: string }
  /** An authenticated request refused for exceeding the per-User request limit. */
  | { event: "request_over_limit"; sub: string; agent: string }
  /** An authenticated request that couldn't be counted, and went on. */
  | { event: "request_uncounted"; error: string }
  | ToolCallLine
  /** An App's list of Tools that didn't come. */
  | ({ event: "tool_list" } & ToolListLog)
  /** Something wrong in a list that did. */
  | { event: "tool_dropped"; message: string }
  /** The MCP SDK's own refusal or failure, by its error's name alone. */
  | { event: "mcp_error"; error: string };

/** One call to a Tool, whether or not it was run. */
export interface ToolCallLine {
  event: "tool_call";
  /** The User's. */
  sub: string;
  /** The External agent, by its client id at Auth0. */
  agent: string;
  /** None for a name that isn't an App's Tool. */
  app?: string;
  /** By its name within its App. */
  tool: string;
  ms: number;
  /** `result`, a refusal's reason, or why there was neither. */
  outcome: string;
  /** How many rows a result had. */
  rows?: number;
}
