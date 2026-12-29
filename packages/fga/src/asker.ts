// The asker (ADR 0036): the one place that asks FGA, bound to the request's
// User. Server-only.

import { ConsistencyPreference } from "@openfga/sdk";

import {
  type ListCache,
  listExpiryMs,
  localListObjectsCap,
  type Viewable,
} from "./lists.ts";
import { type Gated, gated, platform, userObject } from "./model.ts";

type Consistency = ConsistencyPreference;

/**
 * Who's asking: a read (a gate, a record, a page's buttons), a mutation,
 * or the sidebar (and anything else that accepts FGA's lag).
 */
type Mode = "read" | "mutation" | "sidebar";

export interface Question {
  relation: string;
  object: string;
}

interface TupleKey extends Question {
  user: string;
}

export interface CheckClient {
  check(
    body: TupleKey,
    options?: { consistency?: Consistency },
  ): Promise<{ allowed?: boolean }>;
  batchCheck(
    body: { checks: (TupleKey & { correlationId: string })[] },
    options?: { consistency?: Consistency },
  ): Promise<{
    result: { correlationId: string; allowed: boolean; error?: unknown }[];
  }>;
  listObjects(
    body: { user: string; relation: string; type: string },
    options?: { consistency?: Consistency },
  ): Promise<{ objects: string[] }>;
  /**
   * The most objects the store's ListObjects answers with: an answer this
   * long may have been cut short. The local OpenFGA's 1000 if unsaid.
   */
  readonly listObjectsCap?: number;
}

/**
 * FGA didn't answer, within 2 s and one retry, or throttled the request.
 * Never a "no": the sidebar falls back to the Apps outside FGA, and gates
 * and pages show the error boundary.
 */
export class FgaUnavailable extends Error {
  override name = "FgaUnavailable";
}

export interface AskOptions {
  /**
   * The check guards a mutation, so it's asked with `HIGHER_CONSISTENCY`:
   * a former Owner can't edit while FGA's reads lag.
   */
  mutation?: boolean;
}

/** The most checks `can` asks at once: one BatchCheck's limit. */
export const maxChecks = 50;

/** How long one request may take before it's asked again, once. */
export const timeoutMs = 2000;

export interface Asker {
  check(
    object: string,
    relation: string,
    options?: AskOptions,
  ): Promise<boolean>;
  /**
   * Whether the User is each of `relations` of `object`, by name, from one
   * BatchCheck: a page's buttons. Refuses more than 50.
   */
  can<R extends string>(
    object: string,
    relations: readonly R[],
    options?: AskOptions,
  ): Promise<Record<R, boolean>>;
  /**
   * The gated Apps and Unmigrated Applications the User may view
   * (`can_view`), from one BatchCheck.
   */
  visibleApps(): Promise<Gated[]>;
  /**
   * Whether the User is each question's `relation` of its `object`, in
   * order, from one BatchCheck that accepts FGA's lag as `visibleApps`
   * does: a "no" isn't asked again. For a page that only points the way,
   * like Home's cards. Refuses more than 50.
   */
  checkEach(questions: readonly Question[]): Promise<boolean[]>;
  /**
   * What a list of `type` may show the User (ADR 0035): `"all"` for an
   * Administrator (one Check of `administrator` on `platform:poc`,
   * accepting FGA's lag), or else the ids of the records they're
   * `relation` (`can_view` by default) of. Those come from `cache` while
   * its answer is under 5 minutes old, and otherwise from ListObjects,
   * asked with `HIGHER_CONSISTENCY` and cached.
   *
   * Fails closed: when FGA doesn't answer, or answers with as many ids as
   * ListObjects' cap (so perhaps not all of them), it serves the cached
   * answer however stale, and otherwise throws `FgaUnavailable`. Either
   * way it's logged without the email.
   */
  listViewable(
    type: string,
    cache: ListCache,
    options?: { relation?: string },
  ): Promise<Viewable>;
  /**
   * The ids of the records of `type` the User is `relation` of, whoever they
   * are: for a relation an Administrator doesn't hold for being one, such as
   * `can_exchange_files`, which `listViewable` can't answer for them (ADR
   * 0111). Cached, and failing closed, as `listViewable` is.
   */
  listHeld(type: string, relation: string, cache: ListCache): Promise<string[]>;
}

/** Why a request got no answer, safe to log: no tuple, so no email. */
export class NoAnswer extends Error {
  readonly retry: boolean;
  constructor(reason: string, retry: boolean) {
    super(reason);
    this.retry = retry;
  }
}

function noAnswer(error: unknown): NoAnswer {
  if (error instanceof NoAnswer) return error;
  const status = (error as { statusCode?: unknown } | null)?.statusCode;
  if (status === 429) return new NoAnswer("throttled", false);
  const name = error instanceof Error ? error.name : "error";
  return new NoAnswer(
    typeof status === "number" ? `${name} (${status})` : name,
    true,
  );
}

async function withTimeout<T>(request: () => Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new NoAnswer(`timed out after ${timeoutMs} ms`, true)),
      timeoutMs,
    );
  });
  try {
    return await Promise.race([request(), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export async function withRetry<T>(request: () => Promise<T>): Promise<T> {
  try {
    return await withTimeout(request);
  } catch (error) {
    const failure = noAnswer(error);
    if (!failure.retry) throw failure;
  }
  try {
    return await withTimeout(request);
  } catch (error) {
    throw noAnswer(error);
  }
}

type ListCall = "listViewable" | "listHeld";

/**
 * The asker for the User with `email`, through `client`. Make one per
 * request: it remembers its answers for its lifetime, and nothing else is
 * cached. `log` gets a line for each question FGA didn't answer, with the
 * call, relations and objects, never the email.
 */
export function fgaAsker({
  client,
  email,
  log = console.error,
}: {
  client: CheckClient;
  email: string;
  log?: (message: string) => void;
}): Asker {
  const user = userObject(email);

  async function guard<T>(
    call: string,
    questions: readonly Question[],
    ask: () => Promise<T>,
  ): Promise<T> {
    try {
      return await ask();
    } catch (error) {
      if (!(error instanceof NoAnswer)) throw error;
      const relations = [...new Set(questions.map((q) => q.relation))];
      const objects = [...new Set(questions.map((q) => q.object))];
      const message = `FGA didn't answer ${call} (${error.message}): ${relations.join(", ")} on ${objects.join(", ")}`;
      log(message);
      throw new FgaUnavailable(message);
    }
  }

  async function single(
    { relation, object }: Question,
    consistency?: Consistency,
  ): Promise<boolean> {
    const { allowed } = await withRetry(() =>
      client.check({ user, relation, object }, consistency && { consistency }),
    );
    return allowed === true;
  }

  async function batch(
    questions: readonly Question[],
    consistency?: Consistency,
  ): Promise<boolean[]> {
    const { result } = await withRetry(() =>
      client.batchCheck(
        {
          checks: questions.map(({ relation, object }, i) => ({
            user,
            relation,
            object,
            correlationId: String(i),
          })),
        },
        consistency && { consistency },
      ),
    );
    const byId = new Map(result.map((r) => [r.correlationId, r]));
    return questions.map((_, i) => {
      const answer = byId.get(String(i));
      if (!answer || answer.error) {
        throw new NoAnswer("a check in the batch failed", false);
      }
      return answer.allowed;
    });
  }

  const memo = new Map<string, { allowed: boolean; consistent: boolean }>();
  const key = ({ relation, object }: Question) => `${relation} ${object}`;

  function stands(question: Question, mode: Mode): boolean {
    const answer = memo.get(key(question));
    if (!answer) return false;
    if (mode === "mutation") return answer.consistent;
    if (mode === "read") return answer.allowed || answer.consistent;
    return true;
  }

  function answer(
    call: "check" | "can" | "visibleApps" | "checkEach" | "listViewable",
    questions: readonly Question[],
    mode: Mode,
  ): Promise<boolean[]> {
    async function ask(asked: Question[], consistency?: Consistency) {
      if (asked.length === 0) return;
      const answers =
        call === "check" || call === "listViewable"
          ? [await single(asked[0] as Question, consistency)]
          : await batch(asked, consistency);
      asked.forEach((question, i) => {
        memo.set(key(question), {
          allowed: answers[i] === true,
          consistent: consistency === ConsistencyPreference.HigherConsistency,
        });
      });
    }
    const unsettled = () => questions.filter((q) => !stands(q, mode));
    return guard(call, questions, async () => {
      if (mode === "mutation") {
        await ask(unsettled(), ConsistencyPreference.HigherConsistency);
      } else {
        await ask(questions.filter((q) => !memo.has(key(q))));
        // A fresh write only ever turns a "no" into a "yes".
        if (mode === "read")
          await ask(unsettled(), ConsistencyPreference.HigherConsistency);
      }
      return questions.map((q) => memo.get(key(q))?.allowed === true);
    });
  }

  const modeOf = (mutation: boolean): Mode => (mutation ? "mutation" : "read");

  function listObjects(
    call: ListCall,
    type: string,
    relation: string,
  ): Promise<string[]> {
    const cap = client.listObjectsCap ?? localListObjectsCap;
    return guard(call, [{ relation, object: type }], async () => {
      const { objects } = await withRetry(() =>
        client.listObjects(
          { user, relation, type },
          { consistency: ConsistencyPreference.HigherConsistency },
        ),
      );
      if (objects.length >= cap) {
        throw new NoAnswer(
          `answered ${objects.length}, ListObjects' cap, so perhaps not all`,
          false,
        );
      }
      const prefix = `${type}:`;
      return objects
        .filter((object) => object.startsWith(prefix))
        .map((object) => object.slice(prefix.length));
    });
  }

  const listKey = (type: string, relation: string) => ({
    email: user.slice("user:".length),
    relation,
    type,
  });

  async function staleList(
    call: ListCall,
    type: string,
    relation: string,
    cache: ListCache,
    error: FgaUnavailable,
  ): Promise<string[]> {
    const cached = await cache.get(listKey(type, relation));
    if (!cached) throw error;
    log(
      `FGA ${call}: served ${relation} on ${type} cached at ${cached.fetchedAt.toISOString()}.`,
    );
    return cached.ids;
  }

  async function cachedList(
    call: ListCall,
    type: string,
    relation: string,
    cache: ListCache,
  ): Promise<string[]> {
    const key = listKey(type, relation);
    const cached = await cache.get(key);
    if (cached && Date.now() - cached.fetchedAt.getTime() < listExpiryMs) {
      return cached.ids;
    }
    try {
      const ids = await listObjects(call, type, relation);
      await cache.put(key, { ids, fetchedAt: new Date() });
      return ids;
    } catch (error) {
      if (!(error instanceof FgaUnavailable)) throw error;
      return staleList(call, type, relation, cache, error);
    }
  }

  return {
    async check(object, relation, { mutation = false } = {}) {
      const [allowed] = await answer(
        "check",
        [{ relation, object }],
        modeOf(mutation),
      );
      return allowed === true;
    },
    async can<R extends string>(
      object: string,
      relations: readonly R[],
      { mutation = false }: AskOptions = {},
    ) {
      if (relations.length > maxChecks) {
        throw new Error(
          `can asks at most ${maxChecks} checks at once, not ${relations.length}.`,
        );
      }
      const questions = relations.map((relation) => ({ relation, object }));
      const answers = await answer("can", questions, modeOf(mutation));
      return Object.fromEntries(
        relations.map((relation, i) => [relation, answers[i]]),
      ) as Record<R, boolean>;
    },
    async visibleApps() {
      const questions = gated.map((slug) => ({
        relation: "can_view",
        object: `app:${slug}`,
      }));
      const answers = await answer("visibleApps", questions, "sidebar");
      return gated.filter((_, i) => answers[i]);
    },
    async checkEach(questions) {
      if (questions.length > maxChecks) {
        throw new Error(
          `checkEach asks at most ${maxChecks} checks at once, not ${questions.length}.`,
        );
      }
      return answer("checkEach", questions, "sidebar");
    },
    async listViewable(type, cache, { relation = "can_view" } = {}) {
      try {
        const [administrator] = await answer(
          "listViewable",
          [{ relation: "administrator", object: platform }],
          "sidebar",
        );
        if (administrator) return "all";
      } catch (error) {
        if (!(error instanceof FgaUnavailable)) throw error;
        return staleList("listViewable", type, relation, cache, error);
      }
      return cachedList("listViewable", type, relation, cache);
    },
    listHeld: (type, relation, cache) =>
      cachedList("listHeld", type, relation, cache),
  };
}

export function unavailableAsker(
  log: (message: string) => void = console.error,
): Asker {
  const unavailable = (call: string) => {
    log(`FGA ${call}: no Fga link, so FGA is unavailable.`);
    return Promise.reject(new FgaUnavailable("FGA isn't configured."));
  };
  return {
    check: () => unavailable("check"),
    can: () => unavailable("can"),
    visibleApps: () => unavailable("visibleApps"),
    checkEach: () => unavailable("checkEach"),
    listViewable: () => unavailable("listViewable"),
    listHeld: () => unavailable("listHeld"),
  };
}

/**
 * The gated Apps and Unmigrated Applications `asker`'s User sees
 * (`visibleApps()`), or `"unavailable"` when FGA didn't answer: what the
 * Shell's or an Isolated App's root hands the chrome (`@poc/chrome`'s
 * `VisibleApps`), which then shows only the entries that aren't gated, with
 * a retry. Any other failure is thrown.
 */
export async function appsVisibleTo(
  asker: Asker,
): Promise<readonly Gated[] | "unavailable"> {
  try {
    return await asker.visibleApps();
  } catch (error) {
    if (error instanceof FgaUnavailable) return "unavailable";
    throw error;
  }
}

/**
 * Whether the User with an email is an Administrator (`administrator` on
 * `platform:poc`), asked with `HIGHER_CONSISTENCY`: what `@poc/auth` is
 * given to decide who may start an Impersonation (ADR 0036), which it asks
 * of the Session's own User. Each call asks afresh, with an asker of its
 * own. Rejects with {@link FgaUnavailable} when FGA doesn't answer.
 */
export function administratorCheck(
  client: CheckClient,
  log?: (message: string) => void,
): (email: string) => Promise<boolean> {
  return (email) =>
    fgaAsker({ client, email, ...(log && { log }) }).check(
      platform,
      "administrator",
      { mutation: true },
    );
}
