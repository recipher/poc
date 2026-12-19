import type { Usage } from "./store.ts";

/** A Tool the model asks for, in one of its turns: `id` is the model's own. */
export interface ModelToolCall {
  id: string;
  /** The Tool's name as the model was offered it, its App's slug first. */
  name: string;
  input: unknown;
}

/** What the model is told a tool call came to, as JSON, by the call's `id`. */
export interface ModelToolResult {
  id: string;
  content: Record<string, unknown>;
}

/**
 * One turn of the history the model is given. An Assistant turn may ask
 * for Tools, after its text; the User turn after it then carries each
 * call's result, before any text. A result reaches the model nowhere else.
 */
export interface Turn {
  role: "user" | "assistant";
  text: string;
  /**
   * The thinking blocks of an Assistant turn that asked for Tools, whole
   * and as the model gave them, before its text: the model is owed them
   * back within the reply. Only the model that made them reads them.
   */
  thinking?: unknown[];
  toolCalls?: ModelToolCall[];
  toolResults?: ModelToolResult[];
}

/** A Tool as the model is offered it: `input` is JSON Schema. */
export interface ModelTool {
  name: string;
  description: string;
  input: Record<string, unknown>;
}

/** `tool` as the model is offered it, without whatever else it carries. */
export const modelTool = ({
  name,
  description,
  input,
}: ModelTool): ModelTool => ({ name, description, input });

export interface ModelRequest {
  /** The fixed system prompt. */
  system: string;
  /** The Tools on offer, the same for every call of a reply: none without. */
  tools?: ModelTool[];
  /** The Conversation so far, ending with the User's new turn. */
  turns: Turn[];
  /** Ends the call early: the stream then ends without usage. */
  signal: AbortSignal;
}

/**
 * Where a model call that ran out of output tokens was cut off: in its
 * thinking or text, or part-way through asking for a Tool. A tool call
 * whose input isn't JSON counts as cut off `mid-tool-call` too.
 */
export type CutOff = "mid-text" | "mid-tool-call";

/**
 * What a model call streams: text deltas, its thinking blocks and the
 * Tools it asks for, each once it's whole, then, if it finishes, its usage
 * and, read from its stop reason, whether it was cut off. A failed call
 * throws from the iterator.
 */
export type ModelEvent =
  | { type: "text"; text: string }
  | { type: "thinking"; block: unknown }
  | ({ type: "tool-call" } & ModelToolCall)
  | { type: "usage"; usage: Usage; cutOff?: CutOff };

/**
 * The Assistant's model: Bedrock on a stage and under `sst dev`, the fake
 * in tests and e2e. `id` is what's saved with each reply.
 */
export interface Model {
  readonly id: string;
  stream(request: ModelRequest): AsyncIterable<ModelEvent>;
}
