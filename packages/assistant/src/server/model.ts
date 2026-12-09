import type { Usage } from "./store.ts";

/** One turn of the history the model is given. */
export interface Turn {
  role: "user" | "assistant";
  text: string;
}

export interface ModelRequest {
  /** The fixed system prompt. */
  system: string;
  /** The Conversation so far, ending with the User's new turn. */
  turns: Turn[];
  /** Ends the call early: the stream then ends without usage. */
  signal: AbortSignal;
}

/**
 * What a model call streams: text deltas, then, if it finishes, its usage.
 * A failed call throws from the iterator.
 */
export type ModelEvent =
  { type: "text"; text: string } | { type: "usage"; usage: Usage };

/**
 * The Assistant's model: Bedrock on a stage and under `sst dev`, the fake
 * in tests and e2e. `id` is what's saved with each reply.
 */
export interface Model {
  readonly id: string;
  stream(request: ModelRequest): AsyncIterable<ModelEvent>;
}
