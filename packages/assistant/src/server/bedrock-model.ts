import {
  BedrockRuntimeClient,
  type ContentBlock,
  ConverseStreamCommand,
  type Message as BedrockMessage,
  type SystemContentBlock,
  type Tool as BedrockTool,
  type ToolUseBlock,
} from "@aws-sdk/client-bedrock-runtime";

import type {
  Model,
  ModelEvent,
  ModelRequest,
  ModelTool,
  Turn,
} from "./model.ts";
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
 * - the request's Tools, with strict mode off: any App's deploy can change
 *   them, and the App checks a call's input anyway. A tool call is given
 *   once its input has streamed whole, and results go back in tool-result
 *   blocks, as JSON;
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
    tools = [],
    turns,
    signal,
  }: ModelRequest): AsyncGenerator<ModelEvent> {
    const cachePoint = { cachePoint: { type: "default" } } as const;
    const systemBlocks: SystemContentBlock[] = [{ text: system }, cachePoint];
    const messages = bedrockMessages(turns);
    messages.at(-1)?.content?.push(cachePoint);

    let usage: Usage | undefined;
    /** The tool calls streaming in, by their content block's index. */
    const calling = new Map<
      number,
      { id: string; name: string; input: string }
    >();
    try {
      const response = await client.send(
        new ConverseStreamCommand({
          modelId: profileArn,
          system: systemBlocks,
          messages,
          inferenceConfig: { maxTokens: maxReplyTokens },
          ...(tools.length > 0 && {
            toolConfig: { tools: tools.map(bedrockTool) },
          }),
        }),
        { abortSignal: signal },
      );
      for await (const event of response.stream ?? []) {
        if (signal.aborted) return;
        const text = event.contentBlockDelta?.delta?.text;
        if (text) yield { type: "text", text };
        const starting = event.contentBlockStart?.start?.toolUse;
        if (starting) {
          calling.set(event.contentBlockStart?.contentBlockIndex ?? 0, {
            id: starting.toolUseId ?? "",
            name: starting.name ?? "",
            input: "",
          });
        }
        const more = event.contentBlockDelta?.delta?.toolUse?.input;
        if (more) {
          const call = calling.get(
            event.contentBlockDelta?.contentBlockIndex ?? 0,
          );
          if (call) call.input += more;
        }
        const stopped = event.contentBlockStop?.contentBlockIndex;
        const call = stopped === undefined ? undefined : calling.get(stopped);
        if (call) {
          calling.delete(stopped!);
          // Input that isn't JSON throws: the call was malformed.
          const input: unknown = call.input ? JSON.parse(call.input) : {};
          yield { type: "tool-call", id: call.id, name: call.name, input };
        }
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

/** JSON as the SDK types it. */
type DocumentType = NonNullable<ToolUseBlock["input"]>;

/** A Tool as Bedrock takes it, with `strict` left unset, so off. */
function bedrockTool({ name, description, input }: ModelTool): BedrockTool {
  return {
    toolSpec: {
      name,
      description,
      inputSchema: { json: input as DocumentType },
    },
  };
}

/**
 * The turns as Bedrock takes them: no blank text, which it refuses, and
 * each run of one role as one message, since roles must alternate. An
 * Assistant turn's tool calls follow its text, and the results in the User
 * turn after it come before any text, each in a tool-result block, as JSON.
 * The reply route's history already leaves out failed, timed-out and empty
 * replies and joins the turns either side, so this only guards against a
 * caller that doesn't (or a reply of only whitespace).
 */
function bedrockMessages(turns: Turn[]): BedrockMessage[] {
  const messages: BedrockMessage[] = [];
  for (const { role, text, toolCalls = [], toolResults = [] } of turns) {
    const blocks: ContentBlock[] = [
      ...toolResults.map(({ id, content }): ContentBlock => ({
        toolResult: {
          toolUseId: id,
          content: [{ json: content as DocumentType }],
        },
      })),
      ...(text.trim() === "" ? [] : [{ text }]),
      ...toolCalls.map(({ id, name, input }): ContentBlock => ({
        toolUse: { toolUseId: id, name, input: input as DocumentType },
      })),
    ];
    if (blocks.length === 0) continue;
    const last = messages.at(-1);
    if (last?.role === role) last.content?.push(...blocks);
    else messages.push({ role, content: blocks });
  }
  return messages;
}

/** `arn:aws:bedrock:eu-west-2:…` → `eu-west-2`. */
function regionOf(arn: string): string {
  return arn.split(":")[3] ?? "eu-west-2";
}
