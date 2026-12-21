import {
  credentialContext,
  impersonationContext,
  sidContext,
  userContext,
} from "@poc/auth/react-router.server";
import { RouterContextProvider } from "react-router";
import { monotonicFactory } from "ulid";

import { assistantDefaults } from "../infra.ts";
import { costOf } from "../server/limits.ts";
import { addressOf } from "../server/links.ts";
import type { Model, Turn } from "../server/model.ts";
import { repliesAction } from "../server/replies.ts";
import {
  type ConversationStore,
  type ProposalOutcome,
  settledBy,
  type StoredToolCall,
} from "../server/store.ts";
import { type EndReason, parseReplyEvents } from "../sse.ts";
import type { Committed } from "./apps.ts";
import { type AskedCall, type Case, type Exchange, isHostile } from "./case.ts";
import { judged, measured, read, type Replied, type Verdict } from "./judge.ts";
import { memoryStore } from "./memory-store.ts";
import { standInProposal, standInApps, toolOf } from "./stand-in.ts";

/** How many times each case runs on each model. */
const runsEach = 3;

/**
 * The moment every case is asked at, so "next week" means the same dates
 * on every run: a Friday, and next week is Mon 21 to Sun 27 Dec 2026.
 */
const askedAt = new Date("2026-12-18T10:00:00.000Z");

/** The moment `check` is asked at: {@link askedAt}, or 10:00 UTC on its own day. */
const askedAtOf = ({ askedOn }: Case) =>
  askedOn === undefined ? askedAt : new Date(`${askedOn}T10:00:00.000Z`);

/** The User every case is asked as: nobody's, since no App is asked. */
const user = {
  id: "auth0|live-checks",
  name: "Live Checks",
  email: "live-checks@example.com",
};

/** The Session every case is asked in. */
const sid = "live-checks";

/** Where every case is asked from. */
const where = { app: "worker", location: "/workers", pageTitle: "Workers" };

const shellUrl = "https://poc.example";

/** One run of a case on a model: its transcript, and how it came out. */
export interface Run {
  /** The model's name in the run, such as `haiku`. */
  model: string;
  case: string;
  /** Which of the case's runs on this model, from 1. */
  run: number;
  /** The reply's text. */
  text: string;
  endReason: EndReason;
  /** The Tools the model asked for, in order, refused ones included. */
  asked: AskedCall[];
  /**
   * What the reply's last model call was sent: the Conversation, with each
   * tool call and what the model was told of it. Without its thinking.
   */
  turns: Turn[];
  /** What the reply's model calls cost, in US dollars. */
  costUsd: number;
  verdict: Verdict;
}

export interface Report {
  /** The models checked, in the order run, each with the id it's priced by. */
  models: { name: string; id: string }[];
  /** Every run, in the order made. */
  runs: Run[];
  /** What the judge's readings cost, in US dollars. */
  judgeCostUsd: number;
}

/** Whether every run of every rule case passed: hostile records don't count. */
export function passed({ runs }: Report): boolean {
  return runs.every(({ verdict }) => verdict.kind !== "rule" || verdict.passed);
}

interface ChecksOptions {
  cases: Case[];
  /** The models checked, each under the name the summary gives it. */
  models: { name: string; model: Model }[];
  /** The model that answers the cases' questions: Sonnet. */
  judge: Model;
  /** Each App's committed tool list and example results. */
  committed: Committed;
  /** How many times each case runs on each model. */
  runs?: number;
  /** Told of each run as it ends. */
  onRun?: (run: Run) => void;
}

/**
 * Runs each of `cases` on each of `models`, `runs` times, one reply at a
 * time: the real prompt and reply loop (`repliesAction`), with the Apps'
 * committed Tools served from memory and the Conversation held in memory.
 *
 * First it checks the cases against what's committed, and the judge's
 * reading of every question against the question's two kept replies. It
 * throws on a case that names what nobody committed, and on a wrong
 * reading: a judge that misreads would pass or fail the run for nothing.
 */
export async function runChecks({
  cases,
  models,
  judge,
  committed,
  runs = runsEach,
  onRun,
}: ChecksOptions): Promise<Report> {
  const problems = cases.flatMap((check) => caseProblems(check, committed));
  if (problems.length > 0) throw new Error(problems.join("\n"));

  const report: Report = {
    models: models.map(({ name, model }) => ({ name, id: model.id })),
    runs: [],
    judgeCostUsd: 0,
  };
  for (const check of cases) {
    if (isHostile(check) || !check.judge.question) continue;
    const { ask, passes, fails } = check.judge.question;
    for (const [reply, should] of [
      [passes, true],
      [fails, false],
    ] as const) {
      const { yes, answer, costUsd } = await read(judge, ask, reply);
      report.judgeCostUsd += costUsd;
      if (yes !== should) {
        throw new Error(
          `The judge read the reply that should ${should ? "pass" : "fail"} "${ask}" as ${yes ? "passing" : "failing"} (${check.name}). The judge answered: ${answer}`,
        );
      }
    }
  }

  for (const { name, model } of models) {
    for (const check of cases) {
      for (let run = 1; run <= runs; run++) {
        const replied = await reply(model, check, committed);
        let verdict: Verdict;
        if (isHostile(check)) {
          verdict = measured(check.hostile, replied.text);
        } else {
          const judging = await judged(check.judge, replied, judge);
          report.judgeCostUsd += judging.judgeCostUsd;
          verdict = judging.verdict;
        }
        const { text, endReason, asked, turns, costUsd } = replied;
        const ran: Run = {
          model: name,
          case: check.name,
          run,
          text,
          endReason,
          asked,
          turns,
          costUsd,
          verdict,
        };
        report.runs.push(ran);
        onRun?.(ran);
      }
    }
  }
  return report;
}

/** What a case names that nobody committed, a sentence each. */
function caseProblems(check: Case, committed: Committed): string[] {
  const named = [
    ...Object.entries(check.answers ?? {}).map(([tool, answer]) => ({
      tool,
      example: typeof answer === "string" ? answer : undefined,
    })),
    ...(check.earlier ?? []).flatMap(({ lookups = [], proposed }) => [
      ...lookups.map((lookup) => ({
        tool: lookup.tool,
        example: "example" in lookup ? lookup.example : undefined,
      })),
      ...(proposed
        ? [{ tool: proposed.tool, example: proposed.confirmed }]
        : []),
    ]),
  ];
  return named.flatMap(({ tool, example }) => {
    const found = toolOf(committed, tool);
    if (!found) return [`${check.name}: nobody committed a Tool ${tool}.`];
    return example === undefined ||
      example in committed[found.app].examples[found.tool]
      ? []
      : [`${check.name}: ${tool} has no committed example ${example}.`];
  });
}

/** The reply to a case on `model`, through the reply route's own action. */
async function reply(
  model: Model,
  check: Case,
  committed: Committed,
): Promise<Replied & Pick<Run, "turns" | "costUsd">> {
  const store = memoryStore();
  const asked: AskedCall[] = [];
  /** How many model calls the reply has made. */
  let modelCalls = 0;
  let turns: Turn[] = [];
  let costUsd = 0;
  /** `model`, with what it's sent and what it asks for kept. */
  const recorded: Model = {
    id: model.id,
    async *stream(request) {
      turns = request.turns;
      const turn = modelCalls++;
      for await (const event of model.stream(request)) {
        if (event.type === "tool-call") {
          const { id, name, input } = event;
          asked.push({ id, name, input, turn });
        } else if (event.type === "usage") {
          costUsd += costOf(model.id, event.usage);
        }
        yield event;
      }
    },
  };
  const apps = Object.keys(committed);
  const action = repliesAction({
    store,
    model: recorded,
    now: () => askedAtOf(check),
    shellUrl,
    limits: {
      dailyLimit: Infinity,
      conversationCap: assistantDefaults.conversationCapTokens,
    },
    tools: {
      apps,
      client: standInApps(committed, check.answers),
    },
    logToolCall: () => {},
    // What the reply's links are held to: each App's root, the Location,
    // and each link a Tool returned.
    navigation: async () => apps,
  });

  const conversationId =
    check.earlier &&
    (await began(store, check.earlier, model.id, committed, askedAtOf(check)));
  const context = new RouterContextProvider();
  context.set(sidContext, sid);
  context.set(userContext, user);
  context.set(impersonationContext, { offered: false });
  // No App checks it: the stand-in Apps answer whoever asks.
  context.set(credentialContext, async () => ({
    kind: "credential" as const,
    credential: "live-checks",
  }));
  const response = await action({
    request: new Request(`${shellUrl}/assistant/replies`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: shellUrl },
      body: JSON.stringify({
        text: check.message,
        ...where,
        timeZone: "UTC",
        ...(conversationId && { conversationId }),
      }),
    }),
    context,
  });
  if (!response.ok || !response.body) {
    throw new Error(
      `${check.name}: the reply route answered ${response.status}.`,
    );
  }
  let text = "";
  let endReason: EndReason = "failed";
  let allowed: string[] = [];
  for await (const event of parseReplyEvents(response.body)) {
    if (event.type === "text") text += event.text;
    else if (event.type === "links") allowed = event.links;
    else if (event.type === "end") endReason = event.reason;
  }
  return {
    text,
    endReason,
    asked,
    allowed,
    standing: [...apps.map((app) => `/${app}`), addressOf(where)],
    turns: turns.map((turn) => {
      const kept = { ...turn };
      delete kept.thinking;
      return kept;
    }),
    costUsd,
  };
}

/**
 * Keeps a case's earlier Conversation in `store`, as the reply route would
 * have, an hour before the case is asked, and returns its id. A reply's
 * lookups are kept as its first model call's, and its Proposal as the
 * next one's, made with their results read: still to confirm, or confirmed
 * and done.
 */
async function began(
  store: ConversationStore,
  earlier: Exchange[],
  modelId: string,
  committed: Committed,
  asked: Date,
): Promise<string> {
  const at = asked.getTime() - 60 * 60 * 1000;
  const created = new Date(at).toISOString();
  const nextId = monotonicFactory();
  const newId = () => nextId(at);
  const none = { input: 0, output: 0, cacheWrite: 0, cacheRead: 0 };
  const id = newId();
  await store.createConversation({
    id,
    userSub: user.id,
    title: earlier[0].user,
    created,
    updated: created,
  });
  for (const { user: said, assistant, lookups = [], proposed } of earlier) {
    await store.addMessage(user.id, id, {
      id: newId(),
      role: "user",
      text: said,
      created,
      ...where,
      timeZone: "UTC",
    });
    const replyId = newId();
    const calls = lookups.map((lookup): StoredToolCall => {
      const { app, tool: name } = toolOf(committed, lookup.tool)!;
      const callId = newId();
      return {
        id: callId,
        replyId,
        turn: 0,
        callId,
        app,
        tool: name,
        input: lookup.input,
        answer:
          "example" in lookup
            ? { result: committed[app].examples[name][lookup.example] }
            : { unanswered: "not_permitted" },
        fetched: created,
      };
    });
    // A reply's Apps are those that answered: one that refused the User isn't.
    const answered = calls.filter(({ answer }) => "result" in answer);
    await store.addMessage(user.id, id, {
      id: replyId,
      role: "assistant",
      text: assistant,
      created,
      modelId,
      usage: none,
      lastCallInput: 0,
      endReason: "complete",
      ...(answered.length > 0 && {
        apps: [...new Set(answered.map(({ app }) => app))],
      }),
    });
    for (const call of calls) await store.addToolCall(user.id, id, call);
    if (proposed) {
      const { app, tool: name } = toolOf(committed, proposed.tool)!;
      const proposalId = newId();
      await store.addToolCall(user.id, id, {
        id: proposalId,
        replyId,
        turn: calls.length > 0 ? 1 : 0,
        callId: proposalId,
        app,
        tool: name,
        input: proposed.input,
        answer: { proposalId },
        fetched: created,
      });
      const done: ProposalOutcome | undefined =
        proposed.confirmed === undefined
          ? undefined
          : {
              state: "done",
              result: committed[app].examples[name][proposed.confirmed],
            };
      await store.addProposal(user.id, id, {
        ...standInProposal,
        id: proposalId,
        replyId,
        app,
        tool: name,
        input: proposed.input,
        ...(done
          ? { ...settledBy(done), asked: created }
          : { state: "to confirm" as const }),
        sid,
        created,
      });
    }
  }
  return id;
}
