import type { CutOff, Model, ModelEvent, ModelRequest, Turn } from "./model.ts";
import type { Usage } from "./store.ts";

/** The fake's model id, saved with its replies. */
export const fakeModelId = "fake";

/** The fake's canned reply, unless it's given another. */
export const cannedReply =
  "This is the Assistant's made-up reply, streamed a few words at a time. " +
  "No model was called: in tests and e2e the Assistant runs on a fake.\n\n" +
  "Ask another question to see another reply like this one.";

/** A Tool the fake asks for, by the name it was offered under. */
export interface FakeToolCall {
  name: string;
  input?: unknown;
}

/** What one of the fake's tool calls was answered, as the model is told it. */
export interface FakeToolResult {
  name: string;
  input: unknown;
  content: Record<string, unknown>;
}

/**
 * What one model call of the fake's does: text, tool calls, or text then
 * calls. The last form can also think first (`thinking`, its blocks),
 * report a `usage` of its own, wait `waitMs` before anything, and end
 * `cutOff` as a model out of output tokens does: its calls are then never
 * asked for.
 */
export type FakeTurn =
  | string
  | FakeToolCall[]
  | {
      text?: string;
      calls?: FakeToolCall[];
      thinking?: unknown[];
      usage?: Usage;
      cutOff?: CutOff;
      waitMs?: number;
    };

/**
 * One step of the fake's reply, a model call each: the text it streams, or
 * the Tools it asks for. A function is given the results of the reply's
 * tool calls so far, oldest first, and the request.
 */
export type FakeStep =
  FakeTurn | ((results: FakeToolResult[], request: ModelRequest) => FakeTurn);

export interface FakeModelOptions {
  /**
   * What it replies: text, text worked out from the request, or a list of
   * steps, one for each model call of the reply, where a reply goes on to
   * its next step once the Tools of the last are answered. Past its last
   * step it streams the canned reply. By default, the canned reply, unless
   * the User's message has directives ({@link directivesIn}).
   */
  reply?: string | ((request: ModelRequest) => string) | FakeStep[];
  /** How long it waits before each delta, in ms: none by default. */
  delayMs?: number;
  /** The usage it reports for every model call, rather than its made-up count. */
  usage?: Usage;
}

/**
 * The tool calls a User's message directs the fake to make, for e2e: each
 * line `call <tool> <input as JSON>`, such as
 * `call worker_find_workers {"query":"kenji"}`, several to a message. The
 * input may be left out, and one that isn't JSON is sent as an empty one.
 * A line `wait <ms>` has it wait that long before it makes them
 * ({@link waitIn}).
 */
export function directivesIn(message: string): FakeToolCall[] {
  return [...message.matchAll(/^call (\S+)[ \t]*(.*)$/gm)].map(
    ([, name, json]) => {
      let input: unknown = {};
      try {
        if (json.trim()) input = JSON.parse(json);
      } catch {
        // Sent empty: the App refuses it if it needs more.
      }
      return { name, input };
    },
  );
}

/**
 * How long a User's message directs the fake to wait before its calls, in
 * ms, from a line `wait <ms>`: time for e2e to do something mid-reply.
 */
function waitIn(message: string): number {
  return Number(/^wait (\d+)[ \t]*$/m.exec(message)?.[1] ?? 0);
}

/**
 * The fake's reply to a directed message, once its calls are answered: a
 * line for each, with the result's `total` and a Markdown link for each
 * record that has one, or what it was told in place of a result. A search
 * that found none is reported as the prompt has the model say it, by what
 * it searched for (its `query`): never that there is none. A result that
 * says its own `outcome`, as `open_page`'s does, is reported in those words.
 */
export function reportOf(results: FakeToolResult[]): string {
  return results
    .map(({ name, input, content }) => {
      if (!("result" in content)) {
        return `${name} answered: ${JSON.stringify(content)}`;
      }
      const result = (content.result ?? {}) as Record<string, unknown>;
      if (typeof result.outcome === "string") return result.outcome;
      const records = Object.values(result)
        .flatMap((value) => (Array.isArray(value) ? value : []))
        .filter(
          (row): row is { name: string; link?: string } =>
            row !== null &&
            typeof row === "object" &&
            typeof row.name === "string",
        )
        .map(({ name, link }) => (link ? `[${name}](${link})` : name));
      const total =
        typeof result.total === "number" ? result.total : records.length;
      if (total === 0) {
        const { query } = (input ?? {}) as { query?: unknown };
        const what = typeof query === "string" && query ? query : "any";
        return `I can't find ${what} among those you can see.`;
      }
      return [`${name} found ${total}`, records.join(", ")]
        .filter(Boolean)
        .join(": ");
    })
    .join("\n\n");
}

/**
 * A model that streams canned text, a word at a time, or asks for Tools as
 * its steps say, and ends each call with made-up usage: about a token per
 * four characters in and out, and no caching. Like Bedrock, a stream that's
 * aborted or fails ends without usage. It keeps nothing between calls:
 * which step a call is at is read from the request's turns.
 * Tests can hold it, fail it or slow it, and read what it was asked.
 */
export interface FakeModel extends Model {
  /** Every request it's had, oldest first. */
  readonly requests: ModelRequest[];
  /** Pauses every stream before its next delta, until `release()`. */
  hold(): void;
  release(): void;
  /** The next stream throws after `afterDeltas` deltas. */
  fail(afterDeltas?: number): void;
  /** Waits `delayMs` before each delta from now on. */
  slow(delayMs: number): void;
}

export function fakeModel({
  reply,
  delayMs: initialDelay = 0,
  usage,
}: FakeModelOptions = {}): FakeModel {
  const requests: ModelRequest[] = [];
  let delayMs = initialDelay;
  let failAfter: number | undefined;
  let gate: { promise: Promise<void>; open: () => void } | undefined;

  async function* stream(request: ModelRequest): AsyncGenerator<ModelEvent> {
    requests.push(request);
    const failing = failAfter;
    failAfter = undefined;
    const { said, step, results } = soFar(request.turns);
    const steps: FakeStep[] =
      reply === undefined
        ? directed(said)
        : typeof reply === "string"
          ? [reply]
          : typeof reply === "function"
            ? [() => reply(request)]
            : reply;
    const next = steps[step] ?? cannedReply;
    const now = typeof next === "function" ? next(results, request) : next;
    const {
      text = "",
      calls = [],
      thinking = [],
      usage: ownUsage,
      cutOff,
      waitMs = 0,
    } = typeof now === "string"
      ? { text: now }
      : Array.isArray(now)
        ? { calls: now }
        : now;
    if (waitMs > 0) await sleep(waitMs, request.signal);
    for (const block of thinking) yield { type: "thinking", block };
    const deltas = text.match(/\S+\s*|\s+/g) ?? [];
    for (const [index, delta] of deltas.entries()) {
      if (failing === index) throw new Error("The fake model failed");
      if (delayMs > 0) await sleep(delayMs, request.signal);
      if (gate) await untilAborted(gate.promise, request.signal);
      if (request.signal.aborted) return;
      yield { type: "text", text: delta };
    }
    if (failing !== undefined) throw new Error("The fake model failed");
    if (calls.length > 0) {
      if (delayMs > 0) await sleep(delayMs, request.signal);
      if (gate) await untilAborted(gate.promise, request.signal);
      if (request.signal.aborted) return;
    }
    for (const [index, { name, input = {} }] of calls.entries()) {
      if (cutOff) break;
      yield { type: "tool-call", id: `call-${step}-${index}`, name, input };
    }
    const input = [
      request.system,
      ...request.turns.map(
        ({ text, toolCalls, toolResults }) =>
          text + jsonOf([...(toolCalls ?? []), ...(toolResults ?? [])]),
      ),
    ].join("").length;
    yield {
      type: "usage",
      usage: ownUsage ??
        usage ?? {
          input: Math.ceil(input / 4),
          output: Math.ceil((text + jsonOf(calls)).length / 4),
          cacheWrite: 0,
          cacheRead: 0,
        },
      ...(cutOff && { cutOff }),
    };
  }

  return {
    id: fakeModelId,
    requests,
    stream,
    hold() {
      if (gate) return;
      let open = () => {};
      const promise = new Promise<void>((resolve) => (open = resolve));
      gate = { promise, open };
    },
    release() {
      gate?.open();
      gate = undefined;
    },
    fail(afterDeltas = 0) {
      failAfter = afterDeltas;
    },
    slow(ms) {
      delayMs = ms;
    },
  };
}

/** `items` as the model would count them: nothing for none. */
const jsonOf = (items: unknown[]) =>
  items.length > 0 ? JSON.stringify(items) : "";

/** A directed message's steps: its calls, then the report of them. */
function directed(said: string): FakeStep[] {
  const calls = directivesIn(said);
  return calls.length > 0
    ? [{ text: "", calls, waitMs: waitIn(said) }, reportOf]
    : [cannedReply];
}

/**
 * Where a reply has got to, from its turns: what the User last `said`,
 * which `step` the call now being made is (how many of the reply's model
 * calls came before it), and the `results` of its tool calls so far.
 */
function soFar(turns: Turn[]) {
  let asked = turns.length - 1;
  while (asked >= 0 && !(turns[asked].role === "user" && turns[asked].text)) {
    asked--;
  }
  const since = turns.slice(asked + 1);
  const calls = since.flatMap((turn) => turn.toolCalls ?? []);
  const results = since
    .flatMap((turn) => turn.toolResults ?? [])
    .flatMap(({ id, content }): FakeToolResult[] => {
      const call = calls.find((each) => each.id === id);
      return call ? [{ name: call.name, input: call.input, content }] : [];
    });
  return {
    said: turns[asked]?.text ?? "",
    step: since.filter((turn) => turn.role === "assistant").length,
    results,
  };
}

/** Waits for `promise`, or for `signal` to abort, whichever comes first. */
function untilAborted(promise: Promise<void>, signal: AbortSignal) {
  return Promise.race([
    promise,
    new Promise<void>((resolve) => {
      if (signal.aborted) resolve();
      signal.addEventListener("abort", () => resolve(), { once: true });
    }),
  ]);
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}
