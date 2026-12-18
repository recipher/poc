import { appLabel } from "@poc/chrome/apps";
import {
  logToolCall,
  resultBytes,
  resultLimitBytes,
  rowCount,
  type ToolCallLog,
} from "@poc/tools";
import type { AppTools, NotAnswered, ToolOutcome } from "@poc/tools/client";

import type { ModelToolCall, ModelToolResult } from "./model.ts";
import type { ConversationStore, StoredToolCall } from "./store.ts";
import type { CredentialFor, OfferedTool, ToolGatherer } from "./tools.ts";

/** What a reply's tool calls are run with. */
export interface ToolCalls {
  /** The Tools on offer for this reply. */
  offered: OfferedTool[];
  client: AppTools;
  gatherer: ToolGatherer;
  /** Signs a fresh credential for each call (ADR 0091). */
  credentialFor: CredentialFor;
  store: ConversationStore;
  /** The reply's User, Conversation and own id, for the log and the store. */
  userSub: string;
  conversationId: string;
  replyId: string;
  now: () => Date;
  /** A new id that sorts after every one before it. */
  newId: () => string;
  /** Told of each call: what `ToolCallLog` holds, never its input or result. */
  log: (entry: ToolCallLog) => void;
  /** Ends the wait for an App when the reply ends. */
  signal: AbortSignal;
}

/** What became of one tool call of a reply. */
export interface RanToolCall {
  /** What the model is told, in the call's tool-result block. */
  result: ModelToolResult;
  /** The Tool's App, by slug: none for a Tool that isn't on offer. */
  app?: string;
}

/**
 * What the model is told when an App gave neither a result nor a refusal:
 * a fixed sentence of the Shell's, never the App's own error.
 */
export function sentenceFor(app: string, { kind }: NotAnswered): string {
  const name = appLabel(app);
  switch (kind) {
    case "maintenance":
      return `${name} is down for maintenance.`;
    case "not-permitted":
      return `The User doesn't have access to ${name}.`;
    case "no-such-tool":
      return noLongerOffered;
    case "credential":
    case "unavailable":
      return `${name} isn't answering just now.`;
  }
}

const noLongerOffered = "That tool is no longer offered.";

/**
 * What the model is told a call came to, as the JSON of its tool-result
 * block: the Tool's `result`, its `refusal`, or an `error` in the Shell's
 * own words.
 */
export function toldOf(
  app: string,
  outcome: ToolOutcome,
): Record<string, unknown> {
  if (outcome.kind === "result") return { result: outcome.result };
  if (outcome.kind === "refusal") return { refusal: outcome.refusal };
  return { error: sentenceFor(app, outcome) };
}

/** What the model is told of a call to a Tool that isn't on offer. */
export function notOffered(call: ModelToolCall): ModelToolResult {
  return { id: call.id, content: { error: noLongerOffered } };
}

/** The most tool calls a reply makes, refused tries included. */
export const toolCallCap = 10;

/**
 * What the model is told of a call past the reply's cap, which no App is
 * asked: worded so the model doesn't take the refusal for the App's.
 */
export function pastCap(call: ModelToolCall): ModelToolResult {
  return {
    id: call.id,
    content: {
      error: `Not run: this reply has made its ${toolCallCap} tool calls. That is the reply's limit, not the App's. Answer with what you have, and say what you couldn't check.`,
    },
  };
}

/** What the model is told of a result over the limit, in place of it. */
const tooMuch =
  "That result is too much to read. Narrow it down: ask for less at once.";

/** A call's outcome as the log names it. */
function loggedOutcome(outcome: ToolOutcome): string {
  if (outcome.kind === "refusal") return outcome.refusal.reason;
  return outcome.kind === "unavailable"
    ? `unavailable: ${outcome.why}`
    : outcome.kind;
}

/** A call's outcome as it's stored: in full. */
function storedAnswer(outcome: ToolOutcome): StoredToolCall["answer"] {
  if (outcome.kind === "result") return { result: outcome.result };
  if (outcome.kind === "refusal") return { refusal: outcome.refusal };
  return { unanswered: outcome.kind };
}

/**
 * Runs one tool call of a reply's model call number `turn`: asks the
 * Tool's App as the User, with a credential signed for this call alone,
 * then logs the call and stores it in full with the Conversation. A result
 * over `resultLimitBytes` is refused to the model as too much, and isn't
 * stored. It never throws for an App's trouble: the model is told a
 * sentence instead.
 */
export async function runToolCall(
  call: ModelToolCall,
  turn: number,
  calls: ToolCalls,
): Promise<RanToolCall> {
  const { offered, client, credentialFor, store, signal } = calls;
  const told = (content: Record<string, unknown>): ModelToolResult => ({
    id: call.id,
    content,
  });
  const tool = offered.find((each) => each.name === call.name);
  if (!tool) return { result: notOffered(call) };
  const { app } = tool;
  // Taken before anything is waited for, so a turn's calls are kept in the
  // order the model made them, whichever is answered first.
  const id = calls.newId();

  const started = performance.now();
  const issued = await credentialFor(app);
  const outcome: ToolOutcome =
    issued.kind === "credential"
      ? await client.run(
          app,
          {
            name: tool.tool,
            input: call.input,
            asked: {
              conversation: calls.conversationId,
              reply: calls.replyId,
            },
          },
          issued.credential,
          signal,
        )
      : { kind: "credential" };
  const tooLarge =
    outcome.kind === "result" && resultBytes(outcome.result) > resultLimitBytes;

  calls.log({
    tool: tool.tool,
    app,
    sub: calls.userSub,
    conversation: calls.conversationId,
    reply: calls.replyId,
    ms: Math.round(performance.now() - started),
    outcome: tooLarge ? "too_large" : loggedOutcome(outcome),
    ...(outcome.kind === "result" &&
      !tooLarge && { rows: rowCount(outcome.result) }),
  });
  if (outcome.kind === "no-such-tool") calls.gatherer.askAgain(app);
  if (tooLarge) return { result: told({ error: tooMuch }), app };

  await store.addToolCall(calls.conversationId, {
    id,
    replyId: calls.replyId,
    turn,
    callId: call.id,
    app,
    tool: tool.tool,
    ...(tool.holidays && { carriesHolidays: true as const }),
    input: call.input,
    answer: storedAnswer(outcome),
    fetched: calls.now().toISOString(),
  });
  return { result: told(toldOf(app, outcome)), app };
}

/** The log's default: a line of JSON for each call. */
export const logCall = (entry: ToolCallLog) => logToolCall(entry);
