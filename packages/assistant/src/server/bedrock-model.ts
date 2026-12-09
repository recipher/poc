import {
  BedrockRuntimeClient,
  type ContentBlock,
  ConverseStreamCommand,
  type Message as BedrockMessage,
  type SystemContentBlock,
} from "@aws-sdk/client-bedrock-runtime";

import type { Model, ModelEvent, ModelRequest, Turn } from "./model.ts";
import type { Usage } from "./store.ts";

/** The most a reply may run to, in tokens. */
export const maxReplyTokens = 4096;

export interface BedrockModelOptions {
  /**
   * The stage's application inference profile, `poc-assistant-haiku` or
   * `poc-assistant-sonnet`: what's called. Its Region is the one called
   * from, and its `eu.` routing picks the Region that runs it.
   */
  profileArn: string;
  /** What's saved with each reply: the profile's underlying model. */
  modelId: string;
  /** The client to call with: one for the profile's Region by default. */
  client?: BedrockRuntimeClient;
}

/**
 * Claude on Amazon Bedrock, through the stage's application inference
 * profile, with the Shell's IAM role (or the developer's credentials under
 * `sst dev`). It streams with ConverseStream:
 *
 * - prompt caching on, with a cache point after the system prompt and one
 *   at the end of the history, so each turn reads the last one's prefix;
 * - no extended thinking, and at most `maxReplyTokens` out;
 * - usage with the cache-write and cache-read tokens, which Bedrock counts
 *   apart from `input`.
 *
 * Nothing in `npm test` or e2e uses it: it's checked by hand on a
 * personal stage.
 */
export function bedrockModel({
  profileArn,
  modelId,
  client = new BedrockRuntimeClient({ region: regionOf(profileArn) }),
}: BedrockModelOptions): Model {
  async function* stream({
    system,
    turns,
    signal,
  }: ModelRequest): AsyncGenerator<ModelEvent> {
    const cachePoint = { cachePoint: { type: "default" } } as const;
    const systemBlocks: SystemContentBlock[] = [{ text: system }, cachePoint];
    const messages = bedrockMessages(turns);
    messages.at(-1)?.content?.push(cachePoint);

    let usage: Usage | undefined;
    try {
      const response = await client.send(
        new ConverseStreamCommand({
          modelId: profileArn,
          system: systemBlocks,
          messages,
          inferenceConfig: { maxTokens: maxReplyTokens },
        }),
        { abortSignal: signal },
      );
      for await (const event of response.stream ?? []) {
        if (signal.aborted) return;
        const text = event.contentBlockDelta?.delta?.text;
        if (text) yield { type: "text", text };
        const tokens = event.metadata?.usage;
        if (tokens) {
          usage = {
            input: tokens.inputTokens ?? 0,
            output: tokens.outputTokens ?? 0,
            cacheWrite: tokens.cacheWriteInputTokens ?? 0,
            cacheRead: tokens.cacheReadInputTokens ?? 0,
          };
        }
        const failure =
          event.internalServerException ??
          event.modelStreamErrorException ??
          event.serviceUnavailableException ??
          event.throttlingException ??
          event.validationException;
        if (failure) throw failure;
      }
    } catch (error) {
      // An abort ends the stream quietly, as the interface promises.
      if (signal.aborted) return;
      throw error;
    }
    if (usage) yield { type: "usage", usage };
  }

  return { id: modelId, stream };
}

/**
 * The turns as Bedrock takes them: no blank text, which it refuses, and
 * each run of one role as one message, since roles must alternate. The
 * reply route's history already leaves out failed, timed-out and empty
 * replies and joins the turns either side, so this only guards against a
 * caller that doesn't (or a reply of only whitespace).
 */
function bedrockMessages(turns: Turn[]): BedrockMessage[] {
  const messages: BedrockMessage[] = [];
  for (const turn of turns) {
    if (turn.text.trim() === "") continue;
    const block: ContentBlock = { text: turn.text };
    const last = messages.at(-1);
    if (last?.role === turn.role) last.content?.push(block);
    else messages.push({ role: turn.role, content: [block] });
  }
  return messages;
}

/** `arn:aws:bedrock:eu-west-2:…` → `eu-west-2`. */
function regionOf(arn: string): string {
  return arn.split(":")[3] ?? "eu-west-2";
}
