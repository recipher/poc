import type { NotAnswered } from "@poc/tools/client";

import type { ModelToolCall, ModelToolResult, Turn } from "./model.ts";
import { contextLine } from "./prompt.ts";
import { laterSentenceFor } from "./proposals.ts";
import type {
  AssistantMessage,
  Message,
  StoredProposal,
  StoredToolCall,
} from "./store.ts";
import { sentenceFor } from "./tool-calls.ts";
import { offeredName } from "./tools.ts";

/** How long after it was fetched a tool call is replayed to the model, in ms. */
export const replayForMs = 24 * 60 * 60 * 1000;

/** What earlier replies' tool calls are replayed from. */
export interface Replay {
  /** The Conversation's stored tool calls, oldest first. */
  toolCalls: StoredToolCall[];
  /** The Conversation's Proposals, which some of those calls made. */
  proposals: StoredProposal[];
  /** The names of the Tools the model is offered for this reply. */
  offered: string[];
  now: Date;
}

/**
 * A Conversation's messages as the model sees them: each User message
 * after its context line. A reply that failed or timed out is left out, as
 * is an empty one, so the User's messages either side of it join into one
 * turn.
 *
 * With `replay`, a reply that's kept has its tool calls replayed before its
 * text, as the turns they were made in, each call with what the model was
 * told then, while they were fetched under {@link replayForMs} ago: after
 * that the reply's text stands alone. A call that made a Proposal is
 * replayed with what has become of the Proposal since. A stopped reply replays only the
 * calls an App answered, and no reply a call to a Tool the model isn't
 * offered now. Nothing else of a model call is replayed: never its thinking.
 */
export function turnsOf(messages: Message[], replay?: Replay): Turn[] {
  const turns: Turn[] = [];
  const add = (turn: Turn) => {
    const last = turns.at(-1);
    // Joined where the model's blocks stay in order: a turn's results come
    // before its text, and its calls after.
    if (last?.role === turn.role && !last.toolCalls && !turn.toolResults) {
      last.text = [last.text, turn.text].filter(Boolean).join("\n\n");
      if (turn.toolCalls) last.toolCalls = turn.toolCalls;
    } else {
      turns.push(turn);
    }
  };
  for (const message of messages) {
    if (message.role === "user") {
      add({ role: "user", text: `${contextLine(message)}\n${message.text}` });
      continue;
    }
    if (
      message.text === "" ||
      message.endReason === "failed" ||
      message.endReason === "timed out"
    ) {
      continue;
    }
    if (!replay) {
      add({ role: "assistant", text: message.text });
      continue;
    }
    for (const calls of replayed(message, replay)) {
      const [call, results] = turnsOfCalls(calls, replay.proposals);
      add(call);
      turns.push(results);
    }
    add({ role: "assistant", text: message.text });
  }
  return turns;
}

/** One model call's stored tool calls as the two turns they're replayed as. */
const turnsOfCalls = (
  calls: StoredToolCall[],
  proposals: StoredProposal[],
): [Turn, Turn] => [
  { role: "assistant", text: "", toolCalls: calls.map(asked) },
  {
    role: "user",
    text: "",
    toolResults: calls.map((call) => told(call, proposals)),
  },
];

/**
 * The replayed turns of the Conversation's last reply that no model call
 * has read yet, so that reply's input count leaves them out: the last of a
 * reply Stopped while its Tools ran. Every other replayed turn was sent to
 * a later model call of its own reply, whose input counted it. None for a
 * reply `turnsOf` leaves out.
 */
export function unreadTurnsOf(messages: Message[], replay: Replay): Turn[] {
  const reply = messages
    .filter((message) => message.role === "assistant")
    .at(-1);
  // Stopped with a model call in flight, the reply's estimate counted them.
  if (reply?.endReason !== "stopped" || reply.usageEstimated) return [];
  if (reply.text === "") return [];
  const last = replayed(reply, replay).at(-1);
  return last ? turnsOfCalls(last, replay.proposals) : [];
}

/**
 * The tool calls of `reply` that the model is still shown at `now`, in the
 * order made, grouped by the model call that asked for them.
 */
function replayed(
  reply: AssistantMessage,
  { toolCalls, offered, now }: Replay,
): StoredToolCall[][] {
  const since = now.getTime() - replayForMs;
  const byTurn = new Map<number, StoredToolCall[]>();
  for (const call of toolCalls) {
    if (call.replyId !== reply.id) continue;
    if (new Date(call.fetched).getTime() <= since) continue;
    // A call cut off by Stop has no answer worth telling again.
    if (reply.endReason === "stopped" && "unanswered" in call.answer) continue;
    if (!offered.includes(offeredName(call.app, call.tool))) continue;
    byTurn.set(call.turn, [...(byTurn.get(call.turn) ?? []), call]);
  }
  return [...byTurn.entries()]
    .sort(([one], [other]) => one - other)
    .map(([, calls]) => calls);
}

/**
 * A stored call as the model asked for it. Its id is the stored one, not
 * the model's own, which may repeat from one reply to the next.
 */
const asked = ({ id, app, tool, input }: StoredToolCall): ModelToolCall => ({
  id,
  name: offeredName(app, tool),
  input,
});

/**
 * What the model was told a stored call came to, to tell it again: but of
 * a Proposal, what has become of it since.
 */
function told(
  { id, app, answer }: StoredToolCall,
  proposals: StoredProposal[],
): ModelToolResult {
  if ("proposal" in answer) {
    const proposal = proposals.find((each) => each.id === answer.proposal);
    return { id, content: { proposed: laterSentenceFor(proposal) } };
  }
  const content =
    "unanswered" in answer
      ? { error: sentenceFor(app, { kind: answer.unanswered } as NotAnswered) }
      : answer;
  return { id, content };
}
