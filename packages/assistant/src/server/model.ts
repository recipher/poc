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
  toolCalls?: ModelToolCall[];
  toolResults?: ModelToolResult[];
}

/** A Tool as the model is offered it: `input` is JSON Schema. */
export interface ModelTool {
  name: string;
  description: string;
  input: Record<string, unknown>;
}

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
 * What a model call streams: text deltas and the Tools it asks for, each
 * once it's whole, then, if it finishes, its usage. A failed call throws
 * from the iterator.
 */
export type ModelEvent =
  | { type: "text"; text: string }
  | ({ type: "tool-call" } & ModelToolCall)
  | { type: "usage"; usage: Usage };

/**
 * The Assistant's model: Bedrock on a stage and under `sst dev`, the fake
 * in tests and e2e. `id` is what's saved with each reply.
 */
export interface Model {
  readonly id: string;
  stream(request: ModelRequest): AsyncIterable<ModelEvent>;
}
