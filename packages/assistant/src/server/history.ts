import type { ModelToolCall, ModelToolResult, Turn } from "./model.ts";
import { contextLine } from "./prompt.ts";
import { becameOf, laterToldOf } from "./proposals.ts";
import type {
  AssistantMessage,
  Message,
  StoredProposal,
  StoredToolCall,
} from "./store.ts";
import { appLabel } from "@poc/chrome/apps";
import { offeredName } from "@poc/tools/gather";
import { sentenceFor } from "./tool-calls.ts";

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
 * that the reply's text stands alone, but for a Proposal it made. A call that made a Proposal is
 * replayed with what has become of the Proposal since. A stopped reply replays only the
 * calls an App answered, and no reply a call to a Tool the model isn't
 * offered now: of those, one its App refused the User (a 403) is told in
 * words instead, as is one that made a Proposal, whether its Tool isn't
 * offered or the call is too old to replay ({@link refusedLine},
 * {@link proposedLine}), before the reply's text, so what the reply says
 * of it still stands on something, and the model still learns what became
 * of the Proposal. Nothing else of a model call is replayed: never its
 * thinking.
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
    const inWords = [
      ...refusedApps(message, replay).map(refusedLine),
      ...proposedUnreplayed(message, replay).map((call) =>
        proposedLine(call, replay.proposals),
      ),
    ];
    if (inWords.length > 0) add({ role: "user", text: inWords.join("\n") });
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
 * The tool calls of `reply` that the model is still told of at `now`, in
 * the order made: those fetched under {@link replayForMs} ago, and for a
 * stopped reply only those an App answered.
 */
function recalled(
  reply: AssistantMessage,
  { toolCalls, now }: Replay,
): StoredToolCall[] {
  const since = now.getTime() - replayForMs;
  return toolCalls.filter(
    (call) =>
      call.replyId === reply.id &&
      new Date(call.fetched).getTime() > since &&
      // A call cut off by Stop has no answer worth telling again.
      !(reply.endReason === "stopped" && "unanswered" in call.answer),
  );
}

const isOffered = ({ app, tool }: StoredToolCall, { offered }: Replay) =>
  offered.includes(offeredName(app, tool));

/**
 * The tool calls of `reply` that the model is still shown at `now`, in the
 * order made, grouped by the model call that asked for them.
 */
function replayed(reply: AssistantMessage, replay: Replay): StoredToolCall[][] {
  const byTurn = new Map<number, StoredToolCall[]>();
  for (const call of recalled(reply, replay)) {
    if (!isOffered(call, replay)) continue;
    byTurn.set(call.turn, [...(byTurn.get(call.turn) ?? []), call]);
  }
  return [...byTurn.entries()]
    .sort(([one], [other]) => one - other)
    .map(([, calls]) => calls);
}

/**
 * The Apps that refused the User a call of `reply`'s (a 403) whose Tool
 * the model isn't offered now, so the call can't be replayed: each once,
 * in the order first asked.
 */
function refusedApps(reply: AssistantMessage, replay: Replay): string[] {
  const apps = recalled(reply, replay)
    .filter(
      (call) =>
        !isOffered(call, replay) &&
        "unanswered" in call.answer &&
        call.answer.unanswered === "not_permitted",
    )
    .map(({ app }) => app);
  return [...new Set(apps)];
}

/**
 * The line that tells the model, before a reply's text, of a call the
 * reply made that its App refused the User, in the sentence the model was
 * told then: "[You asked Time then and were told: The User doesn't have
 * access to Time.]". It says "then": the refusal was that call's.
 */
function refusedLine(app: string): string {
  return `[You asked ${appLabel(app)} then and were told: ${sentenceFor(app, { kind: "not_permitted" })}]`;
}

/**
 * The calls of `reply`'s that made a Proposal and aren't replayed, in the
 * order made: its Tool isn't offered the model now (its App refuses the
 * User, or no longer lists it), or the call is older than
 * {@link replayForMs}. However old, what became of a Proposal is still
 * told: without it the model has only the reply's own "nothing has been
 * requested yet" to go on.
 */
function proposedUnreplayed(
  reply: AssistantMessage,
  replay: Replay,
): StoredToolCall[] {
  const shown = new Set(replayed(reply, replay).flat());
  return replay.toolCalls.filter(
    (call) =>
      call.replyId === reply.id &&
      "proposalId" in call.answer &&
      !shown.has(call),
  );
}

/**
 * The line that tells the model, before a reply's text, of a Proposal the
 * reply made by a call that can't be replayed, with what has become of it
 * since: "[You proposed an action in Time then: The User cancelled this.
 * Nothing was done.]". It's in a User turn, so it holds the Shell's own
 * words alone ({@link becameOf}): never the Tool's result or the App's
 * reason, which reach the model only in a tool-result block.
 */
function proposedLine(
  call: StoredToolCall,
  proposals: StoredProposal[],
): string {
  return `[You proposed an action in ${appLabel(call.app)} then: ${becameOf(proposalOf(call, proposals))}]`;
}

/** The Proposal a stored call made, if it made one that's still kept. */
const proposalOf = ({ answer }: StoredToolCall, proposals: StoredProposal[]) =>
  "proposalId" in answer
    ? proposals.find((each) => each.id === answer.proposalId)
    : undefined;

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
  call: StoredToolCall,
  proposals: StoredProposal[],
): ModelToolResult {
  const { id, app, answer } = call;
  if ("proposalId" in answer) {
    return { id, content: laterToldOf(proposalOf(call, proposals)) };
  }
  const content =
    "unanswered" in answer
      ? { error: sentenceFor(app, { kind: answer.unanswered }) }
      : answer;
  return { id, content };
}
