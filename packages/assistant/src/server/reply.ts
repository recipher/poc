import type { ToolCallLog, ToolCallLogLevel } from "@poc/tools";

import type { UnansweredApp } from "../index.ts";
import {
  type EndReason,
  encodeReplyEvent,
  keepAlive,
  type ReplyEvent,
} from "../sse.ts";
import { replyBounds } from "./bounds.ts";
import { type Replay, turnsOf, unreadTurnsOf } from "./history.ts";
import { dayOf, inputTokensOf, type Limits, resetOf } from "./limits.ts";
import { linksSender, storedPageName } from "./links.ts";
import { type Model, modelTool, type ModelTool } from "./model.ts";
import { pageOpener } from "./open-page.ts";
import type { ProposalSession } from "./proposals.ts";
import { replyLoop, replyProgress } from "./reply-loop.ts";
import {
  appsLookedIn,
  besideLines,
  replyTools,
  signInAgainReply,
} from "./reply-tools.ts";
import type { Conversation, ConversationStore, Message } from "./store.ts";
import {
  logNotAsked,
  notOffered,
  replyApps,
  type ReplyApps,
  runToolCall,
  type ToolCalls,
  unansweredOf,
} from "./tool-calls.ts";
import type {
  CredentialFor,
  ToolGatherer,
  ToolGathererOptions,
} from "./tools.ts";
import { costOfAll, estimatedUsage, sum } from "./usage.ts";

/** What every reply of the route is made with. */
export interface ReplierOptions {
  store: ConversationStore;
  model: Model;
  /** The server's clock. */
  now: () => Date;
  /** A new id that sorts after every one before it. */
  newId: () => string;
  limits: Limits;
  /** How often a keep-alive is sent, in ms. */
  pingEveryMs: number;
  /** When a reply is cut off as `timed out`, in ms after it began. */
  cutOffMs: number;
  /** How often a reply checks whether it's been stopped, in ms. */
  stopCheckEveryMs: number;
  /** The Apps that offer Tools and how they're reached: none without it. */
  tools: Omit<ToolGathererOptions, "now"> | undefined;
  gatherer: ToolGatherer | undefined;
  /** How long each tool call waits for its App, in ms. */
  toolCallWaitMs: number;
  logToolCall: (entry: ToolCallLog, level: ToolCallLogLevel) => void;
  /** The Shell's own Tools, offered after the Apps' and run by the Shell itself. */
  ownTools: ModelTool[];
}

/** One reply, as the route starts it. */
export interface ReplyArgs {
  conversation: Conversation;
  replyId: string;
  /** The Conversation the model replies to, ending with the User's turn. */
  messages: Message[];
  /** The User's spend today before this reply, in US dollars. */
  spent: number;
  /** Signs a credential for an App, as the request's User. */
  credential: CredentialFor;
  /** The request's Session, which a Proposal the reply makes is held to. */
  session: ProposalSession;
  /** The Apps in the User's navigation, by slug, as the reply began. */
  navigableApps: Promise<readonly string[]>;
  send: (chunk: string) => void;
}

/**
 * The replies of `repliesAction`, each to its end: it gathers the Apps'
 * Tools, then runs the reply loop (`replyLoop`) until the model answers in
 * text. It sends each delta, each lookup and a keep-alive every
 * `pingEveryMs`, then saves the reply, counts what it cost and sends its
 * end reason.
 *
 * It's bounded, whatever is asked (`replyBounds`). A reply ends `stopped`
 * when the User stops it, `timed out` at `cutOffMs`, and `failed` when the
 * model throws, is cut off mid-tool-call, an App refuses the credential or
 * the Conversation is found gone. A model call cut off mid-text ends it
 * marked `cutOff`.
 */
export function replier({
  store,
  model,
  now,
  newId,
  limits,
  pingEveryMs,
  cutOffMs,
  stopCheckEveryMs,
  tools,
  gatherer,
  toolCallWaitMs,
  logToolCall,
  ownTools,
}: ReplierOptions) {
  return async function reply({
    conversation,
    replyId,
    messages,
    spent,
    credential,
    session,
    navigableApps,
    send,
  }: ReplyArgs): Promise<void> {
    const { userSub } = conversation;
    const emit = (event: ReplyEvent) => send(encodeReplyEvent(event));
    const emitText = (text: string) => emit({ type: "text", text });
    emit({
      type: "conversation",
      id: conversation.id,
      title: conversation.title,
    });
    const ping = setInterval(() => send(keepAlive), pingEveryMs);

    // The reply ends early when the User stops it, or at the timeout.
    const ending = new AbortController();
    const end = (reason: EndReason) => {
      if (!ending.signal.aborted) ending.abort(reason);
    };
    const timeout = setTimeout(() => end("timed out"), cutOffMs);
    const stopCheck = setInterval(() => {
      store.replying(userSub, now()).then(
        (replying) => {
          if (replying?.replyId === replyId && replying.stop) end("stopped");
        },
        (error) =>
          console.error("The Assistant couldn't check for Stop:", error),
      );
    }, stopCheckEveryMs);

    const progress = replyProgress();
    /** Whether the reply is a fixed one of the Shell's, with no model call. */
    let fixedReply = false;
    /** The Apps the reply's tool calls belonged to, in the order first called. */
    const calledApps: string[] = [];
    /** What each of the reply's Apps has come to: answered, or not. */
    let appOutcomes: ReplyApps = replyApps({ leftOut: [] });
    let endReason: EndReason = "complete";
    /**
     * Why the reply is over before the model is done, though calls already
     * running finish: an App refused the credential (a 401), so nothing
     * more is asked of the model or of any App, or a tool call found the
     * Conversation deleted while the reply ran, so nothing more is kept.
     */
    let over: "credential refused" | "conversation gone" | undefined;
    /** Whether the reply has asked the panel to open a page: its one. */
    let pageOpened = false;
    const openPage = pageOpener({
      nameOf: async (address) =>
        storedPageName(store, conversation.id, await navigableApps, address),
      open(page) {
        if (pageOpened) return false;
        pageOpened = true;
        emit({ type: "navigate", ...page });
        return true;
      },
    });
    const sendLinks = linksSender({
      store,
      conversationId: conversation.id,
      apps: navigableApps,
      messages,
      send: (links) => emit({ type: "links", links }),
    });
    try {
      await sendLinks();
      const gotTools = await replyTools({
        tools,
        gatherer,
        credential,
        userSub,
      });
      if (gotTools.kind === "sign in again") {
        fixedReply = true;
        progress.text = signInAgainReply;
        emitText(signInAgainReply);
      } else {
        const { gathered } = gotTools;
        const offered = [...gathered.tools.map(modelTool), ...ownTools];
        const calls: ToolCalls | undefined = tools &&
          gatherer && {
            offered: gathered.tools,
            client: tools.client,
            gatherer,
            credentialFor: credential,
            store,
            userSub,
            conversationId: conversation.id,
            replyId,
            now,
            newId,
            log: logToolCall,
            signal: ending.signal,
            waitMs: toolCallWaitMs,
            apps: (appOutcomes = replyApps(gathered)),
            onRefused: () => {
              over = "credential refused";
            },
            onGone: () => {
              over = "conversation gone";
            },
            session,
            proposal: { claimed: false },
            // On its card at once, with nothing to confirm until the end.
            onProposed: ({ id, app, action, summary }) =>
              emit({
                type: "proposal",
                proposal: { id, app, action, summary, state: "to confirm" },
              }),
          };
        // Earlier replies' lookups are read wherever one might have made
        // any. Its `apps` and `unanswered` don't say: a reply whose only
        // call its App answered 403 has neither, and its call is replayed,
        // in words where the model is offered no Tool now.
        const lookedUp =
          calls !== undefined &&
          messages.some((message) => message.role === "assistant");
        const replay: Replay = {
          toolCalls: lookedUp ? await store.toolCalls(conversation.id) : [],
          proposals: lookedUp ? await store.proposals(conversation.id) : [],
          offered: offered.map(({ name }) => name),
          now: now(),
        };
        const turns = turnsOf(messages, replay);
        // Replayed turns the last reply's input count leaves out, for the
        // first model call's estimate.
        const unread = unreadTurnsOf(messages, replay);
        if (unread.length > 0) progress.unreadInput = JSON.stringify(unread);
        const asking = turns.at(-1);
        const beside = besideLines(gathered);
        if (asking?.role === "user" && beside.length > 0) {
          asking.text = [...beside, asking.text].join("\n");
        }
        await replyLoop({
          model,
          tools: offered,
          turns,
          signal: ending.signal,
          bounds: replyBounds({ modelId: model.id, spent, limits }),
          progress,
          emitText,
          onPastCap: (call) => {
            if (calls) logNotAsked(call, "past_cap", calls);
          },
          onLookup: (running) => {
            const looking = appsLookedIn(running, gathered);
            if (looking.length > 0) emit({ type: "lookup", apps: looking });
            for (const app of looking) {
              if (!calledApps.includes(app)) calledApps.push(app);
            }
          },
          // Each App's call with its own credential.
          runCall: async (call, turn) =>
            ownTools.some(({ name }) => name === call.name)
              ? openPage(call)
              : calls
                ? (await runToolCall(call, turn, calls)).result
                : notOffered(call),
          isOver: () => over !== undefined,
          // Before the text that may write them.
          afterTurn: sendLinks,
        });
      }
      if (ending.signal.aborted) endReason = ending.signal.reason;
      else if (over) endReason = "failed";
      else if (progress.cutOff === "mid-tool-call") {
        console.error(
          "The Assistant's model was cut off, or malformed, mid-tool-call",
        );
        endReason = "failed";
      }
    } catch (error) {
      // A model may throw when it's aborted: that's still a Stop or timeout.
      if (ending.signal.aborted) {
        endReason = ending.signal.reason;
      } else {
        console.error("The Assistant's model failed:", error);
        endReason = "failed";
      }
    } finally {
      clearInterval(ping);
      clearTimeout(timeout);
      clearInterval(stopCheck);
    }

    // Bedrock reports usage only at a model call's end, so one cut short
    // has none: it alone is estimated, and added to the calls that finished.
    const { usages } = progress;
    const usageEstimated =
      !fixedReply && (progress.inFlight || usages.length === 0);
    if (usageEstimated) {
      usages.push(
        estimatedUsage(
          messages,
          progress.inFlight ? progress.callText : "",
          usages.at(-1),
          progress.unreadInput,
        ),
      );
    }
    const usage = sum(usages);
    const marked = endReason === "complete" && progress.cutOff === "mid-text";

    // "From …" names only the Apps that answered.
    const answeredApps = calledApps.filter((app) =>
      appOutcomes.answered.has(app),
    );
    const unanswered: UnansweredApp[] = unansweredOf(appOutcomes);
    try {
      const saved = await store.addMessage(userSub, conversation.id, {
        // The reply's own id: its tool calls are kept under it.
        id: replyId,
        role: "assistant",
        text: progress.text,
        created: now().toISOString(),
        modelId: model.id,
        usage,
        ...(usageEstimated && { usageEstimated }),
        // What the Conversation cap reads: never the sum.
        lastCallInput: inputTokensOf(usages.at(-1) ?? usage),
        endReason,
        ...(marked && { cutOff: true as const }),
        ...(answeredApps.length > 0 && { apps: answeredApps }),
        ...(unanswered.length > 0 && { unanswered }),
      });
      if (!saved) throw new Error("The Conversation is gone");
    } catch (error) {
      console.error("The Assistant's reply wasn't saved:", error);
      endReason = "failed";
    }
    await count(userSub, costOfAll(model.id, usages));
    try {
      await store.endReply(userSub, replyId);
    } catch (error) {
      // The marker expires by itself at the timeout.
      console.error("The Assistant's in-flight marker wasn't cleared:", error);
    }
    emit({
      type: "end",
      reason: endReason,
      ...(answeredApps.length > 0 && { apps: answeredApps }),
      ...(unanswered.length > 0 && { unanswered }),
      ...(marked && endReason === "complete" && { cutOff: true as const }),
    });
  };

  /**
   * Adds what a reply cost (its model calls' actual usage, with an estimate
   * for one in flight when it ended early) to the User's Daily limit,
   * whatever its end reason. Counted after the reply, which is itself
   * checked after each model call, so a User can go over by at most one
   * model call's cost.
   */
  async function count(userSub: string, cost: number): Promise<void> {
    const at = now();
    const expiresAt = new Date(resetOf(at).getTime() + 24 * 60 * 60 * 1000);
    try {
      await store.addDailySpend(userSub, dayOf(at), cost, expiresAt);
    } catch (error) {
      console.error("The Assistant's use wasn't counted:", error);
    }
  }
}
