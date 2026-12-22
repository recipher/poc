import { appLabel } from "@poc/chrome/apps";
import type { UnansweredApp } from "../index.ts";
import {
  fitToLog,
  resultBytes,
  resultLimitBytes,
  rowCount,
  type ToolCallLog,
  type ToolCallLogLevel,
} from "@poc/tools";
import type {
  AppToolCall,
  AppTools,
  ToolOutcome,
  Unanswered,
} from "@poc/tools/client";
import {
  loggedAs,
  offeredName,
  type OfferedTool,
  type ToolGatherer,
} from "@poc/tools/gather";

import { deadline, orAborted } from "./abort.ts";
import type { ModelToolCall, ModelToolResult } from "./model.ts";
import {
  oneAtATime,
  proposedSentence,
  type ProposalSession,
} from "./proposals.ts";
import type {
  ConversationStore,
  StoredProposal,
  StoredToolCall,
} from "./store.ts";
import type { CredentialFor } from "./tools.ts";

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
  /**
   * Told of each call: what `ToolCallLog` holds, never its input or result,
   * and at which level.
   */
  log: (entry: ToolCallLog, level: ToolCallLogLevel) => void;
  /** Ends the wait for an App when the reply ends. */
  signal: AbortSignal;
  /** How long each call waits for its App, in ms. */
  waitMs: number;
  /** What the reply's Apps have come to so far: each call adds to it. */
  apps: ReplyApps;
  /**
   * Told when an App refuses the credential (a 401), which ends the reply
   * once the turn's calls already running have finished.
   */
  onRefused: () => void;
  /**
   * Told when the Conversation is found gone (deleted while the reply
   * ran), which ends the reply as a refused credential does.
   */
  onGone: () => void;
  /** The request's Session, which a Proposal is held to. */
  session: ProposalSession;
  /**
   * Whether the reply has a Proposal, made or being asked for: it makes
   * one at most.
   */
  proposal: { claimed: boolean };
  /** Told of the Proposal the reply made, once it's kept. */
  onProposed: (proposal: StoredProposal) => void;
}

/** How long a tool call waits for its App, in ms, unless it's given another. */
export const toolCallWaitMs = 20_000;

/**
 * What a reply's Apps have come to, for the reply to keep and for its
 * later calls: nobody retries inside a reply.
 */
export interface ReplyApps {
  /** The Apps that answered a call, with a result or a refusal. */
  answered: Set<string>;
  /**
   * The Apps the Shell answers for from now on, and why: one that didn't
   * answer a call, was in Maintenance, or answered 403.
   */
  unanswered: Map<string, Unanswered>;
  /**
   * The Apps left out of the reply, none of their Tools on offer, and why:
   * one with no known list, a call to which counts as the App not
   * answering, or one that refused the User its list, a call to which
   * counts as the User having no access to it.
   */
  leftOut: ReadonlyMap<string, Unanswered>;
}

/** A reply's Apps before its first call, given those left out of it. */
export function replyApps({
  leftOut,
  inMaintenance = [],
  noAccess = [],
}: {
  leftOut: string[];
  inMaintenance?: string[];
  noAccess?: string[];
}): ReplyApps {
  return {
    answered: new Set(),
    unanswered: new Map(),
    leftOut: new Map<string, Unanswered>([
      ...leftOut.map((app): [string, Unanswered] => [
        app,
        inMaintenance.includes(app)
          ? { kind: "maintenance" }
          : { kind: "unavailable", why: "network" },
      ]),
      // Last, so it stands for an App with no known list too.
      ...noAccess.map((app): [string, Unanswered] => [
        app,
        { kind: "not_permitted" },
      ]),
    ]),
  };
}

/**
 * The Apps that didn't answer, as the reply keeps them. One that answered
 * 403 did answer: the User just has no access to it.
 */
export function unansweredOf({ unanswered }: ReplyApps): UnansweredApp[] {
  return [...unanswered].flatMap(([app, { kind }]): UnansweredApp[] =>
    kind === "not_permitted"
      ? []
      : [{ app, ...(kind === "maintenance" && { maintenance: true }) }],
  );
}

/**
 * The line that tells the model, beside the Location, that an App's Tools
 * aren't on offer in this reply: "[Time's tools aren't available just now]".
 */
export function leftOutLine(app: string): string {
  const name = appLabel(app);
  return `[${name}${name.endsWith("s") ? "'" : "'s"} tools aren't available just now]`;
}

/**
 * The line that tells the model, beside the Location, that the User has no
 * access to an App, in the sentence a call to it is answered with: "[The
 * User doesn't have access to Time.]".
 */
export function noAccessLine(app: string): string {
  return `[${sentenceFor(app, { kind: "not_permitted" })}]`;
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
export function sentenceFor(
  app: string,
  { kind }: Pick<Unanswered, "kind">,
): string {
  const name = appLabel(app);
  switch (kind) {
    case "maintenance":
      return `${name} is down for maintenance.`;
    case "not_permitted":
      return `The User doesn't have access to ${name}.`;
    case "no_such_tool":
      return noLongerOffered;
    case "credential":
    case "unavailable":
      return `${name} isn't answering just now.`;
  }
}

const noLongerOffered = "That tool is no longer offered.";

/**
 * What the model is told a call came to, as the JSON of its tool-result
 * block: the Tool's `result`, its `refusal`, an `error` in the Shell's own
 * words, or, of a Proposal, only that it's `proposed` and waits.
 */
export function toldOf(
  app: string,
  outcome: ToolOutcome,
): Record<string, unknown> {
  if (outcome.kind === "result") return { result: outcome.result };
  if (outcome.kind === "refusal") return { refusal: outcome.refusal };
  if (outcome.kind === "proposal") return { proposed: proposedSentence };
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
export function loggedOutcome(outcome: ToolOutcome): string {
  if (outcome.kind === "refusal") return outcome.refusal.reason;
  return answered(outcome) ? outcome.kind : loggedAs(outcome);
}

/**
 * How loudly a call is logged: one that wasn't answered is a warning, and
 * an error where the App refused the credential (a 401) or its answer
 * couldn't be read. A wait the reply's own end cut short is neither.
 */
export function levelOf(outcome: ToolOutcome): ToolCallLogLevel {
  if (answered(outcome)) return "info";
  if (outcome.kind === "credential") return "error";
  if (outcome.kind !== "unavailable") return "warn";
  if (outcome.why === "aborted") return "info";
  return outcome.why === "unreadable" ? "error" : "warn";
}

/** Whether the App answered: with a result, a refusal or a proposal. */
function answered(
  outcome: ToolOutcome,
): outcome is Exclude<ToolOutcome, Unanswered> {
  return (
    outcome.kind === "result" ||
    outcome.kind === "refusal" ||
    outcome.kind === "proposal"
  );
}

/**
 * `outcome`, unless it's an answer of the wrong kind for the step asked,
 * which counts as unreadable: a Tool asked to propose never has a result
 * taken from it, and one that reads never makes a Proposal.
 */
function fitting(tool: OfferedTool, outcome: ToolOutcome): ToolOutcome {
  const unfit = tool.acts
    ? outcome.kind === "result"
    : outcome.kind === "proposal";
  return unfit ? { kind: "unavailable", why: "unreadable" } : outcome;
}

/** Whether the Shell answers the App's later calls in the reply itself. */
function marksUnanswered(outcome: ToolOutcome): outcome is Unanswered {
  return (
    outcome.kind === "maintenance" ||
    outcome.kind === "not_permitted" ||
    (outcome.kind === "unavailable" && outcome.why !== "aborted")
  );
}

/**
 * `ask`'s outcome, given up on after `waitMs`, a `timeout`, or when
 * `signal` ends the reply: no moment longer, even for a client slow to
 * give up.
 */
export async function within(
  waitMs: number,
  signal: AbortSignal,
  ask: (signal: AbortSignal) => Promise<ToolOutcome>,
): Promise<ToolOutcome> {
  const waiting = deadline(waitMs, signal);
  try {
    const outcome = await orAborted(
      ask(waiting.signal),
      waiting.signal,
      (): ToolOutcome => ({ kind: "unavailable", why: "aborted" }),
    );
    return waiting.timedOut() &&
      outcome.kind === "unavailable" &&
      outcome.why === "aborted"
      ? { kind: "unavailable", why: "timeout" }
      : outcome;
  } finally {
    waiting.clear();
  }
}

/** What asking an App takes, besides the call. */
export interface AskOptions {
  client: AppTools;
  /** Signs a fresh credential for each call (ADR 0091). */
  credentialFor: CredentialFor;
  /** How long the call waits for its App, in ms. */
  waitMs: number;
  /** Ends the wait early, as when the reply ends. */
  signal?: AbortSignal;
  /**
   * Told of the call: what `ToolCallLog` holds, never its input or result,
   * and at which level.
   */
  log: (entry: ToolCallLog, level: ToolCallLogLevel) => void;
}

/** Who asked, for the log: its entry but the call and what came of it. */
export type AskedBy = Omit<
  ToolCallLog,
  "app" | "tool" | "ms" | "outcome" | "rows"
>;

/**
 * Asks `app` to run `call` as the User, with a credential signed for this
 * call alone, waiting `waitMs` at most ({@link within}), then logs it: by
 * `asked`, with how long the Shell waited and what `logged` makes of the
 * outcome, at its {@link levelOf}. A credential that can't be signed is
 * `credential`, with no App asked. `fit` reads the App's answer first, so
 * the log has what the caller makes of it.
 */
export async function askApp(
  { client, credentialFor, waitMs, signal, log }: AskOptions,
  app: string,
  call: AppToolCall,
  asked: AskedBy,
  {
    fit = (outcome) => outcome,
    logged = (outcome) => ({ outcome: loggedOutcome(outcome) }),
  }: {
    fit?: (outcome: ToolOutcome) => ToolOutcome;
    logged?: (outcome: ToolOutcome) => Pick<ToolCallLog, "outcome" | "rows">;
  } = {},
): Promise<ToolOutcome> {
  const started = performance.now();
  const issued = await credentialFor(app);
  const outcome: ToolOutcome =
    issued.kind === "credential"
      ? fit(
          await within(
            waitMs,
            signal ?? new AbortController().signal,
            (waiting) => client.run(app, call, issued.credential, waiting),
          ),
        )
      : { kind: "credential" };
  log(
    {
      tool: call.name,
      app,
      ...asked,
      // For a call that wasn't answered, how long the Shell waited.
      ms: Math.round(performance.now() - started),
      ...logged(outcome),
    },
    levelOf(outcome),
  );
  return outcome;
}

/**
 * Why the Shell answered a call itself, asking no App, as the log names
 * it: the call was past the reply's cap, for a Tool that isn't on offer,
 * a second one to act in a reply, or to an App that hadn't answered, by
 * how.
 */
type NotAsked = "past_cap" | "not_offered" | "one_at_a_time" | Unanswered;

/**
 * Logs a call the Shell answers itself, as a warning: the Tool, its App
 * where the Shell knows it, and why nobody was asked. Such a call isn't
 * stored, since no App gave it an answer to keep.
 */
export function logNotAsked(
  call: ModelToolCall,
  why: NotAsked,
  calls: Pick<
    ToolCalls,
    "offered" | "log" | "userSub" | "conversationId" | "replyId"
  >,
  app = calls.offered.find((each) => each.name === call.name)?.app,
): void {
  // The model's own word for a Tool nobody offers: logged only if it's a name.
  const named = fitToLog(call.name) ? call.name : "unnamed";
  calls.log(
    {
      tool: app ? named.slice(offeredName(app, "").length) : named,
      ...(app && { app }),
      sub: calls.userSub,
      conversation: calls.conversationId,
      reply: calls.replyId,
      ms: 0,
      outcome: `not_asked: ${typeof why === "string" ? why : loggedOutcome(why)}`,
    },
    "warn",
  );
}

/**
 * A call's outcome as it's stored: in full, but for a Proposal, kept
 * beside it under the call's own id, `id`.
 */
function storedAnswer(
  outcome: ToolOutcome,
  id: string,
): StoredToolCall["answer"] {
  if (outcome.kind === "result") return { result: outcome.result };
  if (outcome.kind === "refusal") return { refusal: outcome.refusal };
  if (outcome.kind === "proposal") return { proposalId: id };
  return { unanswered: outcome.kind };
}

/**
 * Runs one tool call of a reply's model call number `turn`: asks the
 * Tool's App as the User, with a credential signed for this call alone,
 * waiting `waitMs` at most, then logs the call and stores it in full with
 * the Conversation. A result over `resultLimitBytes` is refused to the
 * model as too much, and isn't stored. It never throws for an App's
 * trouble: the model is told a sentence instead.
 *
 * An App is asked nothing once it hasn't answered in the reply, or when it was
 * left out of it: the Shell answers for it, logging that it did
 * (`logNotAsked`) and storing nothing.
 *
 * A Tool that acts is only ever asked to propose: nothing here asks an App
 * to do anything. What it proposes is kept as the reply's Proposal, `to
 * confirm`, and the model is told only that it waits. A reply makes one at
 * most: a further call to a Tool that acts is answered by the Shell, "one
 * at a time", unless the first came to no Proposal.
 */
export async function runToolCall(
  call: ModelToolCall,
  turn: number,
  calls: ToolCalls,
): Promise<RanToolCall> {
  const { offered, client, credentialFor, store, signal, apps } = calls;
  const told = (content: Record<string, unknown>): ModelToolResult => ({
    id: call.id,
    content,
  });
  const tool = offered.find((each) => each.name === call.name);
  if (!tool) {
    const leftOut = [...apps.leftOut].find(([app]) =>
      call.name.startsWith(offeredName(app, "")),
    );
    if (!leftOut) {
      logNotAsked(call, "not_offered", calls);
      return { result: notOffered(call) };
    }
    const [app, why] = leftOut;
    logNotAsked(call, why, calls, app);
    if (!apps.unanswered.has(app)) apps.unanswered.set(app, why);
    return { result: told({ error: sentenceFor(app, why) }) };
  }
  const { app } = tool;
  const unanswered = apps.unanswered.get(app);
  if (unanswered) {
    logNotAsked(call, unanswered, calls);
    return { result: told(toldOf(app, unanswered)), app };
  }
  /** The Conversation was deleted while the reply ran: the reply is over. */
  const gone = (): RanToolCall => {
    calls.onGone();
    return { result: told({ error: "This Conversation is gone." }), app };
  };
  const { proposal } = calls;
  if (tool.acts) {
    if (proposal.claimed) {
      logNotAsked(call, "one_at_a_time", calls);
      return { result: told({ error: oneAtATime }), app };
    }
    // Before anything is waited for, so of a turn's calls only one proposes.
    proposal.claimed = true;
  }
  // Taken before anything is waited for, so a turn's calls are kept in the
  // order the model made them, whichever is answered first.
  const id = calls.newId();

  /** Too much to keep, or to tell the model. */
  const tooLargeIn = (outcome: ToolOutcome) =>
    (outcome.kind === "result" &&
      resultBytes(outcome.result) > resultLimitBytes) ||
    (outcome.kind === "proposal" &&
      resultBytes(outcome.proposal) > resultLimitBytes);
  const outcome = await askApp(
    { client, credentialFor, waitMs: calls.waitMs, signal, log: calls.log },
    app,
    {
      name: tool.tool,
      input: call.input,
      ...(tool.acts && { step: "propose" as const }),
      asked: { conversation: calls.conversationId, reply: calls.replyId },
    },
    {
      sub: calls.userSub,
      conversation: calls.conversationId,
      reply: calls.replyId,
    },
    {
      fit: (answer) => fitting(tool, answer),
      logged: (answer) =>
        tooLargeIn(answer)
          ? { outcome: "too_large" }
          : {
              outcome: loggedOutcome(answer),
              ...(answer.kind === "result" && {
                rows: rowCount(answer.result),
              }),
            },
    },
  );
  if (answered(outcome)) {
    apps.answered.add(app);
  } else if (marksUnanswered(outcome) && !apps.unanswered.has(app)) {
    apps.unanswered.set(app, outcome);
  }
  const tooLarge = tooLargeIn(outcome);
  // A call that came to no Proposal leaves the reply free to make one.
  if (tool.acts && (outcome.kind !== "proposal" || tooLarge)) {
    proposal.claimed = false;
  }
  if (outcome.kind === "no_such_tool") calls.gatherer.askAgain(app);
  if (tooLarge) return { result: told({ error: tooMuch }), app };

  const kept = await store.addToolCall(calls.userSub, calls.conversationId, {
    id,
    replyId: calls.replyId,
    turn,
    callId: call.id,
    app,
    tool: tool.tool,
    ...(tool.carriesHolidays && { carriesHolidays: true as const }),
    input: call.input,
    answer: storedAnswer(outcome, id),
    fetched: calls.now().toISOString(),
  });
  // The Conversation was deleted while the App answered: nothing of the
  // call is kept, and nothing of it is told.
  if (!kept) return gone();
  if (outcome.kind === "proposal") {
    const { action, summary, fingerprint, link } = outcome.proposal;
    const made: StoredProposal = {
      id,
      replyId: calls.replyId,
      app,
      tool: tool.tool,
      action,
      input: call.input,
      summary,
      fingerprint,
      ...(link !== undefined && { link }),
      state: "to confirm",
      ...calls.session,
      created: calls.now().toISOString(),
    };
    const waiting = await store.addProposal(
      calls.userSub,
      calls.conversationId,
      made,
    );
    if (!waiting) return gone();
    calls.onProposed(made);
  }
  // The User has signed out, or the credential is refused: nothing more
  // is asked of anyone in their name.
  if (outcome.kind === "credential") calls.onRefused();
  return { result: told(toldOf(app, outcome)), app };
}
