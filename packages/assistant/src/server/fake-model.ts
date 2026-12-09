import type { Model, ModelEvent, ModelRequest } from "./model.ts";
import type { Usage } from "./store.ts";

/** The fake's model id, saved with its replies. */
export const fakeModelId = "fake";

/** The fake's canned reply, unless it's given another. */
export const cannedReply =
  "This is the Assistant's made-up reply, streamed a few words at a time. " +
  "No model was called: in tests and e2e the Assistant runs on a fake.\n\n" +
  "Ask another question to see another reply like this one.";

export interface FakeModelOptions {
  /** What it replies, given the request: the canned reply by default. */
  reply?: string | ((request: ModelRequest) => string);
  /** How long it waits before each delta, in ms: none by default. */
  delayMs?: number;
  /** The usage it reports for every reply, rather than its made-up count. */
  usage?: Usage;
}

/**
 * A model that streams canned text, a word at a time, and ends with made-up
 * usage: about a token per four characters in and out, and no caching. Like
 * Bedrock, a stream that's aborted or fails ends without usage.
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
  reply = cannedReply,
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
    const text = typeof reply === "function" ? reply(request) : reply;
    const deltas = text.match(/\S+\s*|\s+/g) ?? [];
    for (const [index, delta] of deltas.entries()) {
      if (failing === index) throw new Error("The fake model failed");
      if (delayMs > 0) await sleep(delayMs, request.signal);
      if (gate) await untilAborted(gate.promise, request.signal);
      if (request.signal.aborted) return;
      yield { type: "text", text: delta };
    }
    if (failing !== undefined) throw new Error("The fake model failed");
    const input = [
      request.system,
      ...request.turns.map((turn) => turn.text),
    ].join("").length;
    yield {
      type: "usage",
      usage: usage ?? {
        input: Math.ceil(input / 4),
        output: Math.ceil(text.length / 4),
        cacheWrite: 0,
        cacheRead: 0,
      },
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
