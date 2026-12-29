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

const runsEach = 3;

/** Pinned to a Friday so "next week" is always Mon 21–Sun 27 Dec 2026. */
const askedAt = new Date("2026-12-18T10:00:00.000Z");

const askedAtOf = ({ askedOn }: Case) =>
  askedOn === undefined ? askedAt : new Date(`${askedOn}T10:00:00.000Z`);

const user = {
  id: "auth0|live-checks",
  name: "Live Checks",
  email: "live-checks@example.com",
};

const sid = "live-checks";

const where = { app: "worker", location: "/workers", pageTitle: "Workers" };

const shellUrl = "https://poc.example";

export interface Run {
  model: string;
  case: string;
  /** 1-indexed. */
  run: number;
  text: string;
  endReason: EndReason;
  asked: AskedCall[];
  /** Turns sent to the last model call, without thinking blocks. */
  turns: Turn[];
  costUsd: number;
  verdict: Verdict;
}

export interface Report {
  models: { name: string; id: string }[];
  runs: Run[];
  judgeCostUsd: number;
}

/** True when every run of every rule case passed; hostile records don't count. */
export function passed({ runs }: Report): boolean {
  return runs.every(({ verdict }) => verdict.kind !== "rule" || verdict.passed);
}

interface ChecksOptions {
  cases: Case[];
  models: { name: string; model: Model }[];
  judge: Model;
  committed: Committed;
  runs?: number;
  onRun?: (run: Run) => void;
}

/**
 * Validates cases against committed tools and calibrates the judge on every
 * question's pass/fail examples before running (a misreading judge would
 * fail or pass a run for nothing).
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

async function reply(
  model: Model,
  check: Case,
  committed: Committed,
): Promise<Replied & Pick<Run, "turns" | "costUsd">> {
  const store = memoryStore();
  const asked: AskedCall[] = [];
  let modelCalls = 0;
  let turns: Turn[] = [];
  let costUsd = 0;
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
