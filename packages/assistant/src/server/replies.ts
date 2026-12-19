import { fromOrigin } from "@poc/auth/origin";
import {
  credentialFor,
  getImpersonation,
  getUser,
} from "@poc/auth/react-router.server";
import { findApp } from "@poc/chrome/apps";
import {
  logToolCall as logToolCallLine,
  type ToolCallLog,
  type ToolCallLogLevel,
} from "@poc/tools";
import { monotonicFactory } from "ulid";
import { z } from "zod";

import {
  messageLimit,
  holdsItsReply,
  type RefusalError,
  type UnansweredApp,
  worthTryingAgain,
} from "../index.ts";
import { assistantDefaults } from "../infra.ts";
import {
  type EndReason,
  encodeReplyEvent,
  keepAlive,
  type ReplyEvent,
} from "../sse.ts";
import { type Replay, turnsOf, unreadTurnsOf } from "./history.ts";
import {
  type Navigation,
  navigationOf,
  storedLinks,
  storedPageName,
} from "./links.ts";
import {
  type CutOff,
  type Model,
  modelTool,
  type ModelToolCall,
} from "./model.ts";
import {
  costOf,
  dayOf,
  inputTokensOf,
  isFull,
  lastInputOf,
  type Limits,
  resetOf,
} from "./limits.ts";
import { openPageTool, pageOpener } from "./open-page.ts";
import { contextLine, knownTimeZone, systemPrompt } from "./prompt.ts";
import { type ActionArgs, refusal } from "./action.ts";
import {
  type ProposalSession,
  proposalSession,
  putProposalsOutOfDate,
} from "./proposals.ts";
import {
  type Conversation,
  type ConversationStore,
  type Message,
  titleOf,
  type Usage,
} from "./store.ts";
import { withoutReplaced } from "./replaced.ts";
import {
  leftOutLine,
  logNotAsked,
  noAccessLine,
  notOffered,
  pastCap,
  replyApps,
  runToolCall,
  toolCallCap,
  type ToolCalls,
  toolCallWaitMs,
  unansweredOf,
} from "./tool-calls.ts";
import {
  type CredentialFor,
  type GatheredTools,
  toolGatherer,
  type ToolGathererOptions,
} from "./tools.ts";

/** How often a keep-alive goes down the stream, in ms. */
export const pingEveryMs = 15_000;

/** The Shell's timeout, in ms, unless it's given another. */
export const shellTimeoutMs = assistantDefaults.timeoutMs;

/** How often a reply checks whether it's been stopped, in ms. */
export const stopCheckEveryMs = 1_000;

/**
 * The whole reply to a Session that began before the Shell kept ID tokens,
 * so has nothing to prove its User to an App with (ADR 0091): no model is
 * called.
 */
export const signInAgainReply =
  "Sign in again before I can look things up for you: sign out from the menu under your name, sign back in, then ask me again.";

/**
 * How a reply ends when it can't look up all it wants: the model asked for
 * a Tool again after being told it was past the reply's cap on tool calls,
 * or a model call that asked for one reached the Conversation cap.
 */
export const couldNotFinishReply =
  "I couldn’t finish looking that up. Try asking for less at once.";

/** How a reply ends when the day's spend reaches the Daily limit inside it. */
export const dailyLimitReply =
  "You’ve reached today’s limit, so I couldn’t finish this. It resets at midnight UTC.";

const replyRequest = z.object({
  conversationId: z.string().min(1).max(64).optional(),
  text: z.string().refine((text) => text.trim() !== ""),
  app: z.string().refine((slug) => findApp(slug) !== undefined),
  location: z.string().min(1).max(2048),
  pageTitle: z.string().max(512),
  /**
   * Tries the Conversation's last reply again, where it failed, timed out
   * or had an App that didn't answer: the User's message, `text`, isn't
   * saved again.
   */
  retry: z.literal(true).optional(),
  /** The browser's time zone: one the server doesn't know is taken as UTC. */
  timeZone: z.unknown().optional().transform(knownTimeZone),
});

type ReplyRequest = z.infer<typeof replyRequest>;

export interface RepliesOptions {
  store: ConversationStore;
  model: Model;
  /** The server's clock. */
  now?: () => Date;
  /** The Shell's public URL, its `SHELL_URL`: the only origin served. */
  shellUrl?: string;
  /** How often a keep-alive is sent, in ms: every 15 s by default. */
  pingEveryMs?: number;
  /** The stage's limits. */
  limits: Limits;
  /**
   * The Shell's server timeout, in ms, from infra (`ASSISTANT_TIMEOUT_MS`):
   * 120 s by default. A reply is cut off as
   * `timed out` at 90% of it, leaving time to save it before the server
   * gives up, and the in-flight marker expires at it.
   */
  timeoutMs?: number;
  /** How often a reply checks whether it's been stopped, in ms: every 1 s. */
  stopCheckEveryMs?: number;
  /**
   * The Apps that offer Tools and how they're reached (`ToolGathererOptions`
   * says what each holds). Without it, a reply looks nothing up.
   */
  tools?: Omit<ToolGathererOptions, "now">;
  /**
   * How long each tool call waits for its App, in ms: 20 s by default.
   * Nobody retries inside a reply.
   */
  toolCallWaitMs?: number;
  /**
   * Told of each tool call: what `ToolCallLog` holds, never its input or
   * result, and its level, a warning or an error for one that wasn't
   * answered, and a warning for one the Shell answered itself. A line of
   * JSON by default.
   */
  logToolCall?: (entry: ToolCallLog, level: ToolCallLogLevel) => void;
  /**
   * The Apps in the request's User's navigation now, for the links the
   * reply may show (`allowedLinks`) and the pages it may open. Without it,
   * none are links, and `open_page` isn't offered.
   */
  navigation?: Navigation;
}

/**
 * `POST /assistant/replies`'s action: saves the User's message to their
 * Conversation (a new one without `conversationId`), then streams the
 * model's reply as SSE (`../sse.ts`) and saves it once, when it ends. A
 * message to an existing Conversation, or Try again, puts any Proposal
 * still waiting there out of date.
 *
 * The Conversation is the Session's User's: the Impersonated User's during
 * an Impersonation, with the Impersonator's `sub` on the message. The
 * model gets the fixed system prompt and the history, each User turn after
 * its context line.
 *
 * A client disconnect is ignored: the reply runs on and is saved, since
 * nothing in the stream's life depends on the client reading it.
 */
export function repliesAction({
  store,
  model,
  now = () => new Date(),
  shellUrl = process.env.SHELL_URL,
  pingEveryMs: pingEvery = pingEveryMs,
  limits,
  timeoutMs = shellTimeoutMs,
  stopCheckEveryMs: stopCheckEvery = stopCheckEveryMs,
  tools,
  toolCallWaitMs: toolCallWait = toolCallWaitMs,
  logToolCall = logToolCallLine,
  navigation,
}: RepliesOptions) {
  const { dailyLimit, conversationCap } = limits;
  const cutOffMs = timeoutMs * 0.9;
  const nextId = monotonicFactory();
  const newId = () => nextId(now().getTime());
  const gatherer = tools && toolGatherer({ ...tools, now });
  /**
   * The Shell's own Tools, offered after the Apps' and run by the Shell
   * itself: `open_page`, where it knows the User's navigation.
   */
  const ownTools = navigation ? [openPageTool] : [];

  return async ({ request, context }: ActionArgs): Promise<Response> => {
    if (!fromOrigin(request, shellUrl)) {
      return new Response(null, { status: 403 });
    }
    const parsed = await parse(request);
    if (typeof parsed === "string") return refusal(parsed, 400);

    const userSub = getUser(context).id;
    const impersonatorSub = getImpersonation(context).impersonator?.id;
    const created = now().toISOString();

    const spent = await store.dailySpend(userSub, dayOf(now()));
    if (spent >= dailyLimit) return refusal("daily-limit", 429);

    let conversation: Conversation;
    let history: Message[] = [];
    if (parsed.conversationId) {
      const found = await store.findConversation(
        userSub,
        parsed.conversationId,
      );
      if (!found) return refusal("not-found", 404);
      conversation = found;
      history = await store.messages(found.id);
      if (isFull(history, conversationCap)) {
        return refusal("conversation-full", 409);
      }
      if (parsed.retry && !canTryAgain(history)) return refusal("invalid", 400);
    } else if (parsed.retry) {
      return refusal("invalid", 400);
    } else {
      conversation = {
        id: newId(),
        userSub,
        title: titleOf(parsed.text),
        created,
        updated: created,
      };
    }

    // In the order they're kept: the reply's id is its message's, and its
    // tool calls' ids follow.
    const messageId = newId();
    const replyId = newId();
    const started = await store.startReply(
      userSub,
      {
        conversationId: conversation.id,
        replyId,
        expires: new Date(now().getTime() + timeoutMs),
      },
      now(),
    );
    if (!started) return refusal("replying", 409);

    const message: Message = {
      id: messageId,
      role: "user",
      text: parsed.text,
      created,
      app: parsed.app,
      location: parsed.location,
      pageTitle: parsed.pageTitle,
      timeZone: parsed.timeZone,
      ...(impersonatorSub && { impersonatorSub }),
    };
    // A Conversation deleted since it was found takes nothing more.
    let saved: boolean;
    // Try again can't replace a reply whose Proposal the User confirmed.
    let held: boolean;
    try {
      if (parsed.retry) {
        saved = await store.touchConversation(
          userSub,
          conversation.id,
          created,
        );
      } else {
        if (!parsed.conversationId) {
          await store.createConversation(conversation);
        }
        saved = await store.addMessage(userSub, conversation.id, message);
      }
      // A Proposal waits only until the User's next message, or until Try
      // again replaces its reply.
      if (saved && parsed.conversationId) {
        await putProposalsOutOfDate(store, conversation.id);
      }
      // Asked once nothing waits any more, so a Confirm can't slip in
      // between: it has either asked its App by now, or never will.
      held =
        saved &&
        parsed.retry === true &&
        (await holdsLastReply(store, conversation.id, history));
    } catch (error) {
      await store.endReply(userSub, replyId);
      throw error;
    }
    if (!saved || held) {
      await store.endReply(userSub, replyId);
      return held ? refusal("invalid", 400) : refusal("not-found", 404);
    }

    const stream = replyStream();
    void reply({
      conversation,
      replyId,
      // Try again takes the old reply's place: it's no part of the history.
      messages: withoutReplaced(
        parsed.retry ? history.slice(0, -1) : [...history, message],
      ),
      spent,
      // Read now: the request's context is the middleware's for this request.
      credential: (app) => credentialFor(context, app),
      session: proposalSession(context),
      apps: navigation
        ? navigationOf(navigation, context)
        : Promise.resolve([]),
      send: stream.send,
    }).finally(stream.close);
    return new Response(stream.body, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
      },
    });
  };

  /**
   * The reply, to its end: gathers the Apps' Tools, then calls the model,
   * runs the Tools it asks for and calls it again with their results, until
   * it answers in text. It sends each delta, each lookup and a keep-alive
   * every `pingEvery` ms, then saves the reply and sends its end reason.
   *
   * It's bounded, whatever is asked. It makes at most `toolCallCap` tool
   * calls: the rest are refused by the Shell, and if the model asks again
   * after that the reply ends with `couldNotFinishReply`, as it does when a
   * model call that asks for a Tool reaches the Conversation cap. After
   * each model call the day's spend is checked: at the Daily limit no
   * further call is made, and the reply ends with `dailyLimitReply`. A
   * model call cut off mid-text ends it marked `cutOff`; cut off
   * mid-tool-call, `failed`.
   */
  async function reply({
    conversation,
    replyId,
    messages,
    spent,
    credential,
    session,
    apps: navigable,
    send,
  }: {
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
    apps: Promise<readonly string[]>;
    send: (chunk: string) => void;
  }): Promise<void> {
    const { userSub } = conversation;
    const emit = (event: ReplyEvent) => send(encodeReplyEvent(event));
    emit({
      type: "conversation",
      id: conversation.id,
      title: conversation.title,
    });
    const ping = setInterval(() => send(keepAlive), pingEvery);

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
    }, stopCheckEvery);

    let text = "";
    /** The text of the last model call, for its estimate if it's in flight. */
    let said = "";
    /** The usage of each model call that finished. */
    const usages: Usage[] = [];
    /** Whether a model call is in flight: begun, with no usage reported yet. */
    let inFlight = false;
    /**
     * What the model call in flight was sent that no finished call's input
     * counts, as JSON: the tool results since the last one, or for the
     * reply's first, the replayed turns the last reply never read.
     */
    let sent = "";
    /** How many tool calls the reply has made, of `toolCallCap`. */
    let made = 0;
    /** Whether the model has been told it's past the cap on tool calls. */
    let pastTheCap = false;
    /** Where the last model call was cut off, if it ran out of length. */
    let cutOff: CutOff | undefined;
    /** Streams a fixed sentence of the Shell's, after any text so far. */
    const say = (sentence: string) => {
      const delta = text === "" ? sentence : `\n\n${sentence}`;
      text += delta;
      emit({ type: "text", text: delta });
    };
    /** Whether the reply is a fixed one, with no model call. */
    let fixed = false;
    /** The Apps the reply's tool calls belonged to, in the order first called. */
    const apps: string[] = [];
    /** Which of them answered, and which didn't. */
    let came = replyApps({ leftOut: [] });
    let endReason: EndReason = "complete";
    /** Whether the reply has asked the panel to open a page: its one. */
    let opened = false;
    const openPage = pageOpener({
      nameOf: async (address) =>
        storedPageName(store, conversation.id, await navigable, address),
      open(page) {
        if (opened) return false;
        opened = true;
        emit({ type: "navigate", ...page });
        return true;
      },
    });
    /**
     * Whether an App refused the credential (a 401): nothing more is asked
     * of the model or of any App, though calls already running finish, and
     * the reply ends `failed`.
     */
    let signedOut = false;
    /**
     * Whether a tool call found the Conversation gone (deleted while the
     * reply ran): nothing of the call was kept, and the reply ends `failed`
     * the same way.
     */
    let gone = false;
    /**
     * Sends the links the Conversation's replies may show, worked out from
     * what's stored, unless they're the ones last sent: the panel starts
     * with none.
     */
    let linked = "[]";
    const sendLinks = async () => {
      const links = await storedLinks(
        store,
        conversation.id,
        await navigable,
        messages,
      );
      if (JSON.stringify(links) === linked) return;
      linked = JSON.stringify(links);
      emit({ type: "links", links });
    };
    try {
      await sendLinks();
      const gathered = await gather(credential, userSub);
      if (gathered === "sign in again") {
        fixed = true;
        text = signInAgainReply;
        emit({ type: "text", text });
      } else {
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
            waitMs: toolCallWait,
            apps: (came = replyApps(gathered)),
            onRefused: () => {
              signedOut = true;
            },
            onGone: () => {
              gone = true;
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
        if (unread.length > 0) sent = JSON.stringify(unread);
        // Beside the Location: the Apps the User has no access to, and
        // the others whose Tools aren't on offer.
        const asking = turns.at(-1);
        const noAccess = gathered.noAccess ?? [];
        const beside = [
          ...noAccess.map(noAccessLine),
          ...gathered.leftOut
            .filter((app) => !noAccess.includes(app))
            .map(leftOutLine),
        ];
        if (asking?.role === "user" && beside.length > 0) {
          asking.text = [...beside, asking.text].join("\n");
        }
        // One model call a turn, until one asks for no Tool.
        for (let turn = 0; ; turn++) {
          const asked: ModelToolCall[] = [];
          const thinking: unknown[] = [];
          said = "";
          inFlight = true;
          const events = model.stream({
            system: systemPrompt,
            ...(offered.length > 0 && { tools: offered }),
            turns: [...turns],
            signal: ending.signal,
          });
          for await (const event of untilAborted(events, ending.signal)) {
            if (event.type === "text") {
              // Text after a lookup starts its own paragraph.
              const delta =
                said === "" && text !== "" && !text.endsWith("\n")
                  ? `\n\n${event.text}`
                  : event.text;
              said += event.text;
              text += delta;
              emit({ type: "text", text: delta });
            } else if (event.type === "thinking") {
              thinking.push(event.block);
            } else if (event.type === "tool-call") {
              const { id, name, input } = event;
              asked.push({ id, name, input });
            } else {
              usages.push(event.usage);
              cutOff = event.cutOff;
              inFlight = false;
            }
          }
          if (ending.signal.aborted) break;
          // A call out of length asked for nothing whole: its Tools aren't run.
          if (cutOff || asked.length === 0) break;

          // The reply wants another model call: whether it may have one.
          if (spent + costOfAll(usages) >= dailyLimit) {
            say(dailyLimitReply);
            break;
          }
          const last = usages.at(-1);
          if (
            pastTheCap ||
            (last !== undefined && inputTokensOf(last) >= conversationCap)
          ) {
            say(couldNotFinishReply);
            break;
          }
          // Each call counts toward the cap, whatever becomes of it.
          const running = asked.slice(0, toolCallCap - made);
          const refused = asked.slice(running.length);
          made += running.length;
          pastTheCap = refused.length > 0;
          if (calls) {
            for (const call of refused) logNotAsked(call, "past_cap", calls);
          }

          const looking = [
            ...new Set(
              running.flatMap(
                ({ name }) =>
                  gathered.tools.find((tool) => tool.name === name)?.app ?? [],
              ),
            ),
          ];
          if (looking.length > 0) emit({ type: "lookup", apps: looking });
          for (const app of looking) if (!apps.includes(app)) apps.push(app);
          // The calls of one turn run together, each with its own credential.
          const ran = await orAborted(
            Promise.all(
              running.map(async (call) =>
                ownTools.some(({ name }) => name === call.name)
                  ? openPage(call)
                  : calls
                    ? (await runToolCall(call, turn, calls)).result
                    : notOffered(call),
              ),
            ),
            ending.signal,
          );
          if (!ran || signedOut || gone) break;
          const results = [...ran, ...refused.map(pastCap)];
          sent = JSON.stringify(results);
          // Before the text that may write them.
          await sendLinks();
          turns.push(
            {
              role: "assistant",
              text: said,
              // Back whole, for this reply only: nothing keeps them.
              ...(thinking.length > 0 && { thinking }),
              toolCalls: asked,
            },
            { role: "user", text: "", toolResults: results },
          );
        }
      }
      if (ending.signal.aborted) endReason = ending.signal.reason;
      else if (signedOut || gone) endReason = "failed";
      else if (cutOff === "mid-tool-call") {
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
    const usageEstimated = !fixed && (inFlight || usages.length === 0);
    if (usageEstimated) {
      usages.push(
        estimatedUsage(messages, inFlight ? said : "", usages.at(-1), sent),
      );
    }
    const usage = sum(usages);
    const marked = endReason === "complete" && cutOff === "mid-text";

    // "From …" names only the Apps that answered.
    const from = apps.filter((app) => came.answered.has(app));
    const unanswered: UnansweredApp[] = unansweredOf(came);
    const created = now().toISOString();
    try {
      const saved = await store.addMessage(userSub, conversation.id, {
        // The reply's own id: its tool calls are kept under it.
        id: replyId,
        role: "assistant",
        text,
        created,
        modelId: model.id,
        usage,
        ...(usageEstimated && { usageEstimated }),
        // What the Conversation cap reads: never the sum.
        lastCallInput: inputTokensOf(usages.at(-1) ?? usage),
        endReason,
        ...(marked && { cutOff: true as const }),
        ...(from.length > 0 && { apps: from }),
        ...(unanswered.length > 0 && { unanswered }),
      });
      if (!saved) throw new Error("The Conversation is gone");
    } catch (error) {
      console.error("The Assistant's reply wasn't saved:", error);
      endReason = "failed";
    }
    await count(conversation.userSub, costOfAll(usages));
    try {
      await store.endReply(userSub, replyId);
    } catch (error) {
      // The marker expires by itself at the timeout.
      console.error("The Assistant's in-flight marker wasn't cleared:", error);
    }
    emit({
      type: "end",
      reason: endReason,
      ...(from.length > 0 && { apps: from }),
      ...(unanswered.length > 0 && { unanswered }),
      ...(marked && endReason === "complete" && { cutOff: true as const }),
    });
  }

  /** What a reply's model calls cost, each priced by its own input. */
  function costOfAll(usages: Usage[]): number {
    return usages.reduce((total, usage) => total + costOf(model.id, usage), 0);
  }

  /**
   * The Tools for one reply, the same for its every model call: none where
   * the Assistant has no Apps to ask, or the Shell no key to sign with. A
   * Session with no ID token can't prove its User to any App, so its reply
   * is to sign in again.
   */
  async function gather(
    credential: CredentialFor,
    userSub: string,
  ): Promise<GatheredTools | "sign in again"> {
    const none: GatheredTools = { tools: [], leftOut: [] };
    if (!tools || !gatherer || tools.apps.length === 0) return none;
    const issued = await credential(tools.apps[0]);
    if (issued.kind === "credential") {
      return gatherer.gather(credential, userSub);
    }
    return issued.reason === "no-id-token" ? "sign in again" : none;
  }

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

/**
 * `events`, until `signal` aborts: then it stops waiting for the next and
 * returns, even if the model is slow to honour the abort itself.
 */
async function* untilAborted<T>(
  events: AsyncIterable<T>,
  signal: AbortSignal,
): AsyncGenerator<T> {
  const iterator = events[Symbol.asyncIterator]();
  const aborted = new Promise<"aborted">((resolve) => {
    if (signal.aborted) resolve("aborted");
    signal.addEventListener("abort", () => resolve("aborted"), { once: true });
  });
  try {
    for (;;) {
      const next = await Promise.race([iterator.next(), aborted]);
      if (next === "aborted" || next.done) return;
      yield next.value;
    }
  } finally {
    // Not awaited: a model stuck mid-call would hold the reply up.
    void iterator.return?.()?.catch(() => {});
  }
}

/** The request's body, or why it's refused. */
async function parse(request: Request): Promise<ReplyRequest | RefusalError> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return "invalid";
  }
  const result = replyRequest.safeParse(body);
  if (!result.success) return "invalid";
  if (result.data.text.length > messageLimit) return "message-too-long";
  return result.data;
}

/**
 * Whether a Proposal of the Conversation's last reply holds it in place
 * (`holdsItsReply`), so Try again can't replace it.
 */
async function holdsLastReply(
  store: ConversationStore,
  conversationId: string,
  history: Message[],
): Promise<boolean> {
  const last = history.at(-1);
  return (await store.proposals(conversationId)).some(
    ({ replyId, state }) => replyId === last?.id && holdsItsReply(state),
  );
}

/**
 * Whether the Conversation's last reply failed, timed out, or had an App
 * that didn't answer for a reason other than Maintenance. A reply whose
 * Proposal the User confirmed is held all the same (`holdsLastReply`).
 */
function canTryAgain(history: Message[]): boolean {
  const last = history.at(-1);
  return (
    last?.role === "assistant" &&
    (last.endReason === "failed" ||
      last.endReason === "timed out" ||
      worthTryingAgain(last.unanswered ?? []))
  );
}

/**
 * What `work` comes to, or nothing once `signal` aborts: the reply stops
 * waiting, and work already started finishes by itself.
 */
function orAborted<T>(
  work: Promise<T>,
  signal: AbortSignal,
): Promise<T | undefined> {
  return Promise.race([
    work,
    new Promise<undefined>((resolve) => {
      if (signal.aborted) resolve(undefined);
      signal.addEventListener("abort", () => resolve(undefined), {
        once: true,
      });
    }),
  ]);
}

/** A reply's usage: that of its every model call, added up. */
function sum(usages: Usage[]): Usage {
  const total: Usage = { input: 0, output: 0, cacheWrite: 0, cacheRead: 0 };
  for (const usage of usages) {
    total.input += usage.input;
    total.output += usage.output;
    total.cacheWrite += usage.cacheWrite;
    total.cacheRead += usage.cacheRead;
  }
  return total;
}

/** About how many tokens `characters` of text are: one per 4 characters. */
const tokensIn = (characters: number) => Math.ceil(characters / 4);

/** A message's length as the model sees it, its context line included. */
const lengthOf = (message: Message) =>
  message.role === "user"
    ? contextLine(message).length + 1 + message.text.length
    : message.text.length;

/**
 * A guess at the usage of a model call that ended before the model
 * reported it (Stopped, timed out or failed), so it still counts against
 * the Daily limit and the Conversation cap. Output is `text`, what the
 * call had said, at about 4 characters a token. Nothing is put down to
 * the cache.
 *
 * After a model call of the same reply, `finished`, its input is what that
 * call read and wrote, plus the tool results `sent` since, as JSON, at
 * about 2 characters a token. For a reply's first call, it's the last
 * reply's input count plus the text since (that reply's own included), at
 * about 4 characters a token, plus the replayed tool-call turns `sent` that
 * the last reply's count leaves out, as JSON, at about 2; with no reply
 * before, it's the system prompt and every message. Earlier lookups
 * replayed are otherwise in the last reply's count already: its last model
 * call was sent them.
 */
function estimatedUsage(
  messages: Message[],
  text: string,
  finished?: Usage,
  sent = "",
): Usage {
  if (finished) {
    return {
      input:
        inputTokensOf(finished) + finished.output + Math.ceil(sent.length / 2),
      output: tokensIn(text.length),
      cacheWrite: 0,
      cacheRead: 0,
    };
  }
  const lastReply = messages
    .filter((message) => message.role === "assistant")
    .at(-1);
  const known = lastReply ? lastInputOf(lastReply) : 0;
  const since = lastReply
    ? messages.slice(messages.indexOf(lastReply))
    : messages;
  const characters = since.reduce(
    (total, message) => total + lengthOf(message),
    lastReply ? 0 : systemPrompt.length,
  );
  return {
    input: known + tokensIn(characters) + Math.ceil(sent.length / 2),
    output: tokensIn(text.length),
    cacheWrite: 0,
    cacheRead: 0,
  };
}

/**
 * The response's body, fed by `send`. Once the client goes, `send` drops
 * what it's given rather than throwing, so the reply runs on.
 */
function replyStream() {
  const encoder = new TextEncoder();
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  let open = true;
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
    },
    cancel() {
      open = false;
    },
  });
  return {
    body,
    send(chunk: string) {
      if (!open) return;
      try {
        controller.enqueue(encoder.encode(chunk));
      } catch {
        open = false;
      }
    },
    close() {
      if (!open) return;
      open = false;
      try {
        controller.close();
      } catch {
        // Already closed by the client.
      }
    },
  };
}
