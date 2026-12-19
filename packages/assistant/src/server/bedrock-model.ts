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
  CutOff,
  Model,
  ModelEvent,
  ModelRequest,
  ModelTool,
  Turn,
} from "./model.ts";
import type { Usage } from "./store.ts";

/** The most one model call may write, in tokens, its thinking included. */
export const maxReplyTokens = 4096;

/**
 * How the model thinks: when it judges a turn needs it (adaptive), at
 * `low` effort. Set explicitly on both models, since with no field at all
 * they think anyway, at an effort of their own choosing. Anthropic's own
 * fields, which ConverseStream passes through.
 */
const thinkingFields = {
  thinking: { type: "adaptive" },
  output_config: { effort: "low" },
};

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
 * - adaptive thinking at `low` effort, billed as output, within the
 *   `maxReplyTokens` each call may write. A thinking block is given whole,
 *   signature and all, and goes back first in its turn, as it must while
 *   the reply that made it runs;
 * - the stop reason: a call that ran out of tokens is reported cut off,
 *   mid-text or mid-tool-call, and so is one whose tool call isn't JSON;
 * - usage with the cache-write and cache-read tokens, which Bedrock counts
 *   apart from `input`.
 *
 * `npm test` runs it only against canned streams, and e2e not at all: it's
 * checked against Bedrock by the live checks (`../checks`), and by hand on
 * a personal stage.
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
    /** The thinking blocks streaming in, by their content block's index. */
    const thinking = new Map<number, ReasoningBlock>();
    let stopReason: string | undefined;
    let malformed = false;
    try {
      const response = await client.send(
        new ConverseStreamCommand({
          modelId: profileArn,
          system: systemBlocks,
          messages,
          inferenceConfig: { maxTokens: maxReplyTokens },
          additionalModelRequestFields: thinkingFields,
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
        const reasoning = event.contentBlockDelta?.delta?.reasoningContent;
        if (reasoning) {
          const index = event.contentBlockDelta?.contentBlockIndex ?? 0;
          if (reasoning.redactedContent) {
            thinking.set(index, { redactedContent: reasoning.redactedContent });
          } else {
            const block = thinking.get(index) ?? {
              reasoningText: { text: "" },
            };
            thinking.set(index, block);
            if (block.reasoningText) {
              if (reasoning.text) block.reasoningText.text += reasoning.text;
              if (reasoning.signature) {
                block.reasoningText.signature =
                  (block.reasoningText.signature ?? "") + reasoning.signature;
              }
            }
          }
        }
        const stopped = event.contentBlockStop?.contentBlockIndex;
        const thought =
          stopped === undefined ? undefined : thinking.get(stopped);
        if (thought) {
          thinking.delete(stopped!);
          yield { type: "thinking", block: { reasoningContent: thought } };
        }
        const call = stopped === undefined ? undefined : calling.get(stopped);
        if (call) {
          calling.delete(stopped!);
          const input = parsed(call.input);
          if (input === notJson) malformed = true;
          else yield { type: "tool-call", id: call.id, name: call.name, input };
        }
        if (event.messageStop) stopReason = event.messageStop.stopReason;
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
    if (!usage) return;
    // Out of tokens with a tool call still streaming, or one that isn't
    // JSON: there's no whole call to run.
    const cutOff: CutOff | undefined =
      malformed || (stopReason === "max_tokens" && calling.size > 0)
        ? "mid-tool-call"
        : stopReason === "max_tokens"
          ? "mid-text"
          : undefined;
    yield { type: "usage", usage, ...(cutOff && { cutOff }) };
  }

  return { id: modelId, stream };
}

/** A thinking block as Bedrock streams it and takes it back. */
interface ReasoningBlock {
  reasoningText?: { text: string; signature?: string };
  redactedContent?: Uint8Array;
}

const notJson = Symbol("not JSON");

/** A tool call's streamed input, or `notJson`: none at all is `{}`. */
function parsed(input: string): unknown {
  if (!input) return {};
  try {
    return JSON.parse(input);
  } catch {
    return notJson;
  }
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
 * Assistant turn's thinking blocks come first, as the model gave them, and
 * its tool calls follow its text, and the results in the User
 * turn after it come before any text, each in a tool-result block, as JSON.
 * The reply route's history already leaves out failed, timed-out and empty
 * replies and joins the turns either side, so this only guards against a
 * caller that doesn't (or a reply of only whitespace).
 */
function bedrockMessages(turns: Turn[]): BedrockMessage[] {
  const messages: BedrockMessage[] = [];
  for (const turn of turns) {
    const {
      role,
      text,
      thinking = [],
      toolCalls = [],
      toolResults = [],
    } = turn;
    const blocks: ContentBlock[] = [
      ...(thinking as ContentBlock[]),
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
