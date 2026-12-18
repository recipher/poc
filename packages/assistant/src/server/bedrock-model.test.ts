import type {
  BedrockRuntimeClient,
  ConverseStreamCommandInput,
  ConverseStreamOutput,
} from "@aws-sdk/client-bedrock-runtime";
import { describe, expect, it } from "vitest";

import { bedrockModel } from "./bedrock-model.ts";
import type { ModelEvent, Turn } from "./model.ts";

// What the Bedrock model sends and reads, against a client that streams
// canned ConverseStream events: nothing here calls AWS.

const usage = { inputTokens: 10, outputTokens: 20 };
const reported = { input: 10, output: 20, cacheWrite: 0, cacheRead: 0 };

/** Runs one model call whose stream is `events`: what was sent and came back. */
async function call(
  events: ConverseStreamOutput[],
  turns: Turn[] = [{ role: "user", text: "How many Workers?" }],
) {
  const sent: ConverseStreamCommandInput[] = [];
  const client = {
    send: async (command: { input: ConverseStreamCommandInput }) => {
      sent.push(command.input);
      return {
        stream: (async function* () {
          yield* events;
        })(),
      };
    },
  } as unknown as BedrockRuntimeClient;
  const model = bedrockModel({
    profileArn:
      "arn:aws:bedrock:eu-west-2:000000000000:application-inference-profile/x",
    modelId: "claude-haiku",
    client,
  });
  const got: ModelEvent[] = [];
  const stream = model.stream({
    system: "Be brief.",
    turns,
    signal: new AbortController().signal,
  });
  for await (const event of stream) got.push(event);
  return { sent: sent[0], got };
}

const text = (index: number, words: string): ConverseStreamOutput => ({
  contentBlockDelta: { contentBlockIndex: index, delta: { text: words } },
});
const stop = (index: number): ConverseStreamOutput => ({
  contentBlockStop: { contentBlockIndex: index },
});
const toolStart = (index: number): ConverseStreamOutput => ({
  contentBlockStart: {
    contentBlockIndex: index,
    start: { toolUse: { toolUseId: "t1", name: "worker_find_workers" } },
  },
});
const toolInput = (index: number, input: string): ConverseStreamOutput => ({
  contentBlockDelta: {
    contentBlockIndex: index,
    delta: { toolUse: { input } },
  },
});
const ended = (
  stopReason: "end_turn" | "tool_use" | "max_tokens",
): ConverseStreamOutput[] => [
  { messageStop: { stopReason } },
  { metadata: { usage: { ...usage, totalTokens: 30 }, metrics: undefined } },
];

describe("the Bedrock model", () => {
  it("asks for adaptive thinking at low effort, explicitly, within 4,096 tokens out", async () => {
    const { sent } = await call([
      text(0, "Two."),
      stop(0),
      ...ended("end_turn"),
    ]);

    expect(sent.additionalModelRequestFields).toEqual({
      thinking: { type: "adaptive" },
      output_config: { effort: "low" },
    });
    expect(sent.inferenceConfig).toEqual({ maxTokens: 4096 });
  });

  it("reports a call that ended by itself, or to ask for a Tool, as not cut off", async () => {
    const { got } = await call([
      toolStart(0),
      toolInput(0, '{"query":'),
      toolInput(0, '"kenji"}'),
      stop(0),
      ...ended("tool_use"),
    ]);

    expect(got).toEqual([
      {
        type: "tool-call",
        id: "t1",
        name: "worker_find_workers",
        input: { query: "kenji" },
      },
      { type: "usage", usage: reported },
    ]);
  });

  it("reads the stop reason: a call out of tokens mid-text is cut off mid-text, with its usage", async () => {
    const { got } = await call([
      text(0, "The Workers are"),
      ...ended("max_tokens"),
    ]);

    expect(got).toEqual([
      { type: "text", text: "The Workers are" },
      { type: "usage", usage: reported, cutOff: "mid-text" },
    ]);
  });

  it("gives no part of a tool call it was cut off in, and says so with its usage", async () => {
    const { got } = await call([
      text(0, "Let me look."),
      stop(0),
      toolStart(1),
      toolInput(1, '{"que'),
      ...ended("max_tokens"),
    ]);

    expect(got).toEqual([
      { type: "text", text: "Let me look." },
      { type: "usage", usage: reported, cutOff: "mid-tool-call" },
    ]);
  });

  it("counts a tool call whose input isn't JSON as cut off mid-tool-call, with its usage", async () => {
    const { got } = await call([
      toolStart(0),
      toolInput(0, '{"query": kenji'),
      stop(0),
      ...ended("tool_use"),
    ]);

    expect(got).toEqual([
      { type: "usage", usage: reported, cutOff: "mid-tool-call" },
    ]);
  });

  it("gives each thinking block whole, and sends it back first in its turn", async () => {
    const redacted = new Uint8Array([1, 2, 3]);
    const { got } = await call([
      {
        contentBlockDelta: {
          contentBlockIndex: 0,
          delta: { reasoningContent: { text: "Count " } },
        },
      },
      {
        contentBlockDelta: {
          contentBlockIndex: 0,
          delta: { reasoningContent: { text: "them." } },
        },
      },
      {
        contentBlockDelta: {
          contentBlockIndex: 0,
          delta: { reasoningContent: { signature: "sig-1" } },
        },
      },
      stop(0),
      {
        contentBlockDelta: {
          contentBlockIndex: 1,
          delta: { reasoningContent: { redactedContent: redacted } },
        },
      },
      stop(1),
      toolStart(2),
      stop(2),
      ...ended("tool_use"),
    ]);

    const thinking = [
      {
        reasoningContent: {
          reasoningText: { text: "Count them.", signature: "sig-1" },
        },
      },
      { reasoningContent: { redactedContent: redacted } },
    ];
    expect(got.slice(0, 2)).toEqual([
      { type: "thinking", block: thinking[0] },
      { type: "thinking", block: thinking[1] },
    ]);

    const toolCalls = [{ id: "t1", name: "worker_find_workers", input: {} }];
    const { sent } = await call(
      [text(0, "Two."), stop(0), ...ended("end_turn")],
      [
        { role: "user", text: "How many Workers?" },
        { role: "assistant", text: "Let me look.", thinking, toolCalls },
        {
          role: "user",
          text: "",
          toolResults: [{ id: "t1", content: { result: { total: 2 } } }],
        },
      ],
    );
    expect(sent.messages?.[1].content).toEqual([
      ...thinking,
      { text: "Let me look." },
      { toolUse: { toolUseId: "t1", name: "worker_find_workers", input: {} } },
    ]);
  });
});
