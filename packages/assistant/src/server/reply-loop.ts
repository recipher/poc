import { orAborted, untilAborted } from "./abort.ts";
import type { ReplyBounds } from "./bounds.ts";
import type {
  CutOff,
  Model,
  ModelTool,
  ModelToolCall,
  ModelToolResult,
  Turn,
} from "./model.ts";
import { systemPrompt } from "./prompt.ts";
import type { Usage } from "./store.ts";
import { pastCap } from "./tool-calls.ts";

/**
 * What a reply's model calls have come to so far: read when the reply
 * ends, however it ended, for what's saved and what it cost.
 */
export interface ReplyProgress {
  /** The reply's text, streamed so far. */
  text: string;
  /** The text of the latest model call alone, for its estimate if it's in flight. */
  callText: string;
  /** The usage of each model call that finished. */
  usages: Usage[];
  /** Whether a model call is in flight: begun, with no usage reported yet. */
  inFlight: boolean;
  /**
   * What the model call in flight was sent that no finished call's input
   * counts, as JSON: the tool results since the last one, or for the
   * reply's first, the replayed turns the last reply never read.
   */
  unreadInput: string;
  /** Where the last model call was cut off, if it ran out of length. */
  cutOff?: CutOff;
}

/** A reply's progress before its first model call. */
export function replyProgress(unreadInput = ""): ReplyProgress {
  return { text: "", callText: "", usages: [], inFlight: false, unreadInput };
}

/** Streams a fixed sentence of the Shell's, after any text so far. */
export function say(
  progress: ReplyProgress,
  sentence: string,
  emitText: (delta: string) => void,
): void {
  const delta = progress.text === "" ? sentence : `\n\n${sentence}`;
  progress.text += delta;
  emitText(delta);
}

export interface ReplyLoopOptions {
  model: Model;
  /** The Tools on offer, the same for every model call of the reply. */
  tools: ModelTool[];
  /** The Conversation so far, ending with the User's turn: each turn adds two. */
  turns: Turn[];
  /** Ends the reply: the loop stops waiting on the model, or the turn's calls. */
  signal: AbortSignal;
  bounds: ReplyBounds;
  progress: ReplyProgress;
  /** Streams a delta of the reply's text. */
  emitText: (delta: string) => void;
  /** Told of the calls of a turn that run, before they do. */
  onLookup: (running: ModelToolCall[]) => void;
  /** Told of each call refused as past the cap, which no App is asked. */
  onPastCap: (call: ModelToolCall) => void;
  /** Runs one call of model call number `turn`, never throwing for an App's trouble. */
  runCall: (call: ModelToolCall, turn: number) => Promise<ModelToolResult>;
  /**
   * Whether the reply is over once a turn's calls have run: an App refused
   * the credential, or the Conversation was found gone.
   */
  isOver: () => boolean;
  /** Told once a turn's calls have run, before the next model call. */
  afterTurn: () => Promise<void>;
}

/**
 * The reply loop: one model call a turn, each either answering in text or
 * asking for Tools, whose calls run together before the model is called
 * again with the Assistant's turn (its text and calls) and a User turn
 * holding each result. It ends at a model call that asks for none, one cut
 * off, the reply's `bounds`, `isOver`, or `signal`, and records what came
 * of it in `progress` as it goes, so it's there however the loop ends,
 * thrown included.
 */
export async function replyLoop({
  model,
  tools,
  turns,
  signal,
  bounds,
  progress,
  emitText,
  onLookup,
  onPastCap,
  runCall,
  isOver,
  afterTurn,
}: ReplyLoopOptions): Promise<void> {
  for (let turn = 0; ; turn++) {
    const asked: ModelToolCall[] = [];
    const thinking: unknown[] = [];
    progress.callText = "";
    progress.inFlight = true;
    const events = model.stream({
      system: systemPrompt,
      ...(tools.length > 0 && { tools }),
      turns: [...turns],
      signal,
    });
    for await (const event of untilAborted(events, signal)) {
      if (event.type === "text") {
        // Text after a lookup starts its own paragraph.
        const delta =
          progress.callText === "" &&
          progress.text !== "" &&
          !progress.text.endsWith("\n")
            ? `\n\n${event.text}`
            : event.text;
        progress.callText += event.text;
        progress.text += delta;
        emitText(delta);
      } else if (event.type === "thinking") {
        thinking.push(event.block);
      } else if (event.type === "tool-call") {
        const { id, name, input } = event;
        asked.push({ id, name, input });
      } else {
        progress.usages.push(event.usage);
        progress.cutOff = event.cutOff;
        progress.inFlight = false;
      }
    }
    if (signal.aborted) return;
    // A call out of length asked for nothing whole: its Tools aren't run.
    if (progress.cutOff || asked.length === 0) return;

    // The reply wants another model call: whether it may have one.
    const ending = bounds.endsBefore(progress.usages);
    if (ending) {
      say(progress, ending, emitText);
      return;
    }
    const { running, refused } = bounds.take(asked);
    for (const call of refused) onPastCap(call);
    onLookup(running);
    // The calls of one turn run together.
    const ran = await orAborted(
      Promise.all(running.map((call) => runCall(call, turn))),
      signal,
      () => undefined,
    );
    if (!ran || isOver()) return;
    const results = [...ran, ...refused.map(pastCap)];
    progress.unreadInput = JSON.stringify(results);
    await afterTurn();
    turns.push(
      {
        role: "assistant",
        text: progress.callText,
        // Back whole, for this reply only: nothing keeps them.
        ...(thinking.length > 0 && { thinking }),
        toolCalls: asked,
      },
      { role: "user", text: "", toolResults: results },
    );
  }
}
