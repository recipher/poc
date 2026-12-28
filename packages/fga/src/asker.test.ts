import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  administratorCheck,
  type CheckClient,
  FgaUnavailable,
  fgaAsker,
} from "./asker.ts";
import { type MemoryListCache, memoryListCache } from "./testing.ts";

type Consistency = string | undefined;

interface Call {
  call: "check" | "batchCheck" | "listObjects";
  /** ListObjects' question has the type, as `<type>:`, for its object. */
  checks: { user: string; relation: string; object: string }[];
  consistency: Consistency;
}

/**
 * An SDK client that answers from a script: each tuple's answer (and,
 * if it differs, its answer under `HIGHER_CONSISTENCY`), each ListObjects'
 * ids, and what the next requests do instead (throw, or take a while). It
 * records every request.
 */
function scriptedClient({ listObjectsCap }: { listObjectsCap?: number } = {}) {
  const answers = new Map<string, { latest: boolean; consistent: boolean }>();
  const lists = new Map<string, string[]>();
  const next: (
    { kind: "error"; error: unknown } | { kind: "delay"; ms: number }
  )[] = [];
  const calls: Call[] = [];

  const key = (relation: string, object: string) => `${relation} ${object}`;
  function answer(
    { relation, object }: { relation: string; object: string },
    consistency: Consistency,
  ) {
    const found = answers.get(key(relation, object));
    if (!found) return false;
    return consistency === "HIGHER_CONSISTENCY"
      ? found.consistent
      : found.latest;
  }
  async function respond<T>(call: Call, result: () => T): Promise<T> {
    calls.push(call);
    const step = next.shift();
    if (step?.kind === "error") throw step.error;
    if (step?.kind === "delay") {
      await new Promise((resolve) => setTimeout(resolve, step.ms));
    }
    return result();
  }

  const client: CheckClient = {
    check: (body, options) =>
      respond(
        { call: "check", checks: [body], consistency: options?.consistency },
        () => ({ allowed: answer(body, options?.consistency) }),
      ),
    batchCheck: ({ checks }, options) =>
      respond(
        {
          call: "batchCheck",
          checks: checks.map(({ user, relation, object }) => ({
            user,
            relation,
            object,
          })),
          consistency: options?.consistency,
        },
        () => ({
          result: checks.map((check) => ({
            correlationId: check.correlationId,
            allowed: answer(check, options?.consistency),
          })),
        }),
      ),
    listObjects: ({ user, relation, type }, options) =>
      respond(
        {
          call: "listObjects",
          checks: [{ user, relation, object: `${type}:` }],
          consistency: options?.consistency,
        },
        () => ({
          objects: (lists.get(key(relation, type)) ?? []).map(
            (id) => `${type}:${id}`,
          ),
        }),
      ),
    ...(listObjectsCap !== undefined && { listObjectsCap }),
  };

  return {
    client,
    calls,
    /** ListObjects of `relation` on `type` answers the objects with `ids`. */
    list(relation: string, type: string, ids: string[]) {
      lists.set(key(relation, type), ids);
    },
    /** `relation` on `object` is true, or true only when asked consistently. */
    grant(relation: string, object: string, { onlyConsistent = false } = {}) {
      answers.set(key(relation, object), {
        latest: !onlyConsistent,
        consistent: true,
      });
    },
    /** The next request throws `error`. */
    fail(error: unknown) {
      next.push({ kind: "error", error });
    },
    /** The next request takes `ms` to answer. */
    delay(ms: number) {
      next.push({ kind: "delay", ms });
    },
  };
}

const throttle = () =>
  Object.assign(new Error("Too Many Requests"), { statusCode: 429 });

describe("fgaAsker", () => {
  let fga: ReturnType<typeof scriptedClient>;
  let log: ReturnType<typeof vi.fn<(message: string) => void>>;

  beforeEach(() => {
    fga = scriptedClient();
    log = vi.fn<(message: string) => void>();
  });

  const asker = () =>
    fgaAsker({ client: fga.client, email: "Alice@Example.com", log });

  describe("check", () => {
    it("asks as the User, by their lowercased email", async () => {
      fga.grant("can_view", "app:worker");

      expect(await asker().check("app:worker", "can_view")).toBe(true);
      expect(fga.calls[0]?.checks).toEqual([
        {
          user: "user:alice@example.com",
          relation: "can_view",
          object: "app:worker",
        },
      ]);
    });

    // A fresh write only turns a "no" into a "yes", so a "yes" stands.
    it("asks a read once, without asking for consistency, when the answer is yes", async () => {
      fga.grant("can_view", "app:worker");

      await asker().check("app:worker", "can_view");

      expect(fga.calls.map((call) => call.consistency)).toEqual([undefined]);
    });

    it("asks a read's no again, once, with HIGHER_CONSISTENCY", async () => {
      fga.grant("can_view", "app:worker", { onlyConsistent: true });

      expect(await asker().check("app:worker", "can_view")).toBe(true);
      expect(fga.calls.map((call) => call.consistency)).toEqual([
        undefined,
        "HIGHER_CONSISTENCY",
      ]);
    });

    it("answers no when the consistent answer is no too", async () => {
      expect(await asker().check("app:worker", "can_view")).toBe(false);
      expect(fga.calls).toHaveLength(2);
    });

    it("asks for a mutation with HIGHER_CONSISTENCY, once", async () => {
      fga.grant("can_edit", "account:1");

      expect(
        await asker().check("account:1", "can_edit", { mutation: true }),
      ).toBe(true);
      expect(fga.calls.map((call) => call.consistency)).toEqual([
        "HIGHER_CONSISTENCY",
      ]);
    });

    it("answers a mutation's no without asking again", async () => {
      expect(
        await asker().check("account:1", "can_edit", { mutation: true }),
      ).toBe(false);
      expect(fga.calls).toHaveLength(1);
    });
  });

  describe("can", () => {
    it("answers each relation by name, from one BatchCheck", async () => {
      fga.grant("can_view", "account:1");
      fga.grant("can_edit", "account:1");

      expect(
        await asker().can("account:1", ["can_view", "can_edit"] as const),
      ).toEqual({ can_view: true, can_edit: true });
      expect(fga.calls).toEqual([
        {
          call: "batchCheck",
          checks: [
            {
              user: "user:alice@example.com",
              relation: "can_view",
              object: "account:1",
            },
            {
              user: "user:alice@example.com",
              relation: "can_edit",
              object: "account:1",
            },
          ],
          consistency: undefined,
        },
      ]);
    });

    it("asks only the noes again, in one BatchCheck with HIGHER_CONSISTENCY", async () => {
      fga.grant("can_view", "account:1");
      fga.grant("can_edit", "account:1", { onlyConsistent: true });

      expect(
        await asker().can("account:1", ["can_view", "can_edit", "can_archive"]),
      ).toEqual({ can_view: true, can_edit: true, can_archive: false });
      expect(fga.calls[1]).toMatchObject({
        call: "batchCheck",
        consistency: "HIGHER_CONSISTENCY",
        checks: [{ relation: "can_edit" }, { relation: "can_archive" }],
      });
      expect(fga.calls).toHaveLength(2);
    });

    it("asks for a mutation once, with HIGHER_CONSISTENCY", async () => {
      fga.grant("can_edit", "account:1");

      expect(
        await asker().can("account:1", ["can_edit", "can_archive"], {
          mutation: true,
        }),
      ).toEqual({ can_edit: true, can_archive: false });
      expect(fga.calls.map((call) => call.consistency)).toEqual([
        "HIGHER_CONSISTENCY",
      ]);
    });

    it("refuses more than 50 checks, asking nothing", async () => {
      const relations = Array.from({ length: 51 }, (_, i) => `r${i}`);

      await expect(asker().can("account:1", relations)).rejects.toThrow("50");
      expect(fga.calls).toHaveLength(0);
    });

    it("asks 50 checks", async () => {
      const relations = Array.from({ length: 50 }, (_, i) => `r${i}`);

      await asker().can("account:1", relations, { mutation: true });
      expect(fga.calls[0]?.checks).toHaveLength(50);
    });
  });

  describe("visibleApps", () => {
    it("answers the gated Apps the User may view, from one BatchCheck", async () => {
      fga.grant("can_view", "app:worker");
      fga.grant("can_view", "app:holidays");

      expect(await asker().visibleApps()).toEqual(["worker", "holidays"]);
      expect(fga.calls).toEqual([
        {
          call: "batchCheck",
          checks: [
            "worker",
            "account",
            "access",
            "service",
            "holidays",
            "entities",
            "time",
            "track",
            "files",
            "payroll",
          ].map((app) => ({
            user: "user:alice@example.com",
            relation: "can_view",
            object: `app:${app}`,
          })),
          consistency: undefined,
        },
      ]);
    });

    it("answers for a gated Unmigrated Application too, in the same BatchCheck", async () => {
      fga.grant("can_view", "app:account");
      fga.grant("can_view", "app:payroll");

      expect(await asker().visibleApps()).toEqual(["account", "payroll"]);
      expect(fga.calls).toHaveLength(1);
      expect(fga.calls[0]?.checks.map((check) => check.object)).toEqual([
        "app:worker",
        "app:account",
        "app:access",
        "app:service",
        "app:holidays",
        "app:entities",
        "app:time",
        "app:track",
        "app:files",
        "app:payroll",
      ]);
    });

    it("answers for Time, gated like any other App", async () => {
      fga.grant("can_view", "app:worker");
      fga.grant("can_view", "app:time");

      expect(await asker().visibleApps()).toEqual(["worker", "time"]);
    });

    it("answers for Track, gated like any other App", async () => {
      fga.grant("can_view", "app:entities");
      fga.grant("can_view", "app:track");

      expect(await asker().visibleApps()).toEqual(["entities", "track"]);
    });

    // The sidebar accepts FGA's lag (ADR 0036).
    it("doesn't ask its noes again", async () => {
      fga.grant("can_view", "app:account", { onlyConsistent: true });

      expect(await asker().visibleApps()).toEqual([]);
      expect(fga.calls).toHaveLength(1);
    });
  });

  describe("checkEach", () => {
    it("answers each question, in order, from one BatchCheck", async () => {
      fga.grant("can_view", "app:account");

      expect(
        await asker().checkEach([
          { object: "app:worker", relation: "can_view" },
          { object: "app:account", relation: "can_view" },
          { object: "platform:poc", relation: "administrator" },
        ]),
      ).toEqual([false, true, false]);
      expect(fga.calls).toEqual([
        {
          call: "batchCheck",
          checks: [
            ["can_view", "app:worker"],
            ["can_view", "app:account"],
            ["administrator", "platform:poc"],
          ].map(([relation, object]) => ({
            user: "user:alice@example.com",
            relation,
            object,
          })),
          consistency: undefined,
        },
      ]);
    });

    // Like the sidebar, a page that only points the way accepts FGA's lag.
    it("doesn't ask its noes again", async () => {
      fga.grant("can_view", "app:worker", { onlyConsistent: true });

      expect(
        await asker().checkEach([
          { object: "app:worker", relation: "can_view" },
        ]),
      ).toEqual([false]);
      expect(fga.calls).toHaveLength(1);
    });

    it("refuses more than 50 checks, asking nothing", async () => {
      const questions = Array.from({ length: 51 }, (_, i) => ({
        object: `account:${i}`,
        relation: "can_view",
      }));

      await expect(asker().checkEach(questions)).rejects.toThrow("50");
      expect(fga.calls).toHaveLength(0);
    });

    it("throws FgaUnavailable when FGA doesn't answer", async () => {
      fga.fail(throttle());

      await expect(
        asker().checkEach([{ object: "app:worker", relation: "can_view" }]),
      ).rejects.toBeInstanceOf(FgaUnavailable);
    });
  });

  // One asker per request; nothing outlives it (ADR 0036).
  describe("within one request", () => {
    it("asks a question it has answered only once", async () => {
      fga.grant("can_view", "app:worker");
      const fgaFor = asker();

      await fgaFor.check("app:worker", "can_view");
      expect(await fgaFor.visibleApps()).toEqual(["worker"]);
      expect(await fgaFor.check("app:worker", "can_view")).toBe(true);

      expect(fga.calls).toHaveLength(2);
      expect(fga.calls[1]?.checks.map((check) => check.object)).toEqual([
        "app:account",
        "app:access",
        "app:service",
        "app:holidays",
        "app:entities",
        "app:time",
        "app:track",
        "app:files",
        "app:payroll",
      ]);
    });

    it("asks can only for the relations it hasn't answered", async () => {
      fga.grant("can_view", "account:1");
      const fgaFor = asker();

      await fgaFor.check("account:1", "can_view");
      expect(await fgaFor.can("account:1", ["can_view", "can_edit"])).toEqual({
        can_view: true,
        can_edit: false,
      });
      await fgaFor.can("account:1", ["can_edit", "can_view"]);

      expect(
        fga.calls.map((call) => call.checks.map((c) => c.relation)),
      ).toEqual([["can_view"], ["can_edit"], ["can_edit"]]);
    });

    it("asks visibleApps' noes again for a read, since the sidebar's lag is its own", async () => {
      fga.grant("can_view", "app:account", { onlyConsistent: true });
      const fgaFor = asker();

      await fgaFor.visibleApps();
      expect(await fgaFor.check("app:account", "can_view")).toBe(true);
      expect(fga.calls.at(-1)?.consistency).toBe("HIGHER_CONSISTENCY");
    });

    it("asks a mutation again with HIGHER_CONSISTENCY after a read's yes", async () => {
      fga.grant("can_edit", "account:1");
      const fgaFor = asker();

      await fgaFor.check("account:1", "can_edit");
      await fgaFor.check("account:1", "can_edit", { mutation: true });
      await fgaFor.can("account:1", ["can_edit"], { mutation: true });

      expect(fga.calls.map((call) => call.consistency)).toEqual([
        undefined,
        "HIGHER_CONSISTENCY",
      ]);
    });

    it("remembers nothing for another request", async () => {
      fga.grant("can_view", "app:worker");

      await asker().check("app:worker", "can_view");
      await asker().check("app:worker", "can_view");

      expect(fga.calls).toHaveLength(2);
    });
  });

  // FGA's silence is never a "no" (ADR 0036).
  describe("when FGA doesn't answer", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it("throws FgaUnavailable on a throttle, without asking again", async () => {
      fga.fail(throttle());

      await expect(
        asker().check("app:worker", "can_view"),
      ).rejects.toBeInstanceOf(FgaUnavailable);
      expect(fga.calls).toHaveLength(1);
    });

    it("asks again once after a request takes longer than 2 s", async () => {
      vi.useFakeTimers();
      fga.grant("can_view", "app:worker");
      fga.delay(2001);

      const answer = asker().check("app:worker", "can_view");
      await vi.advanceTimersByTimeAsync(2000);

      expect(await answer).toBe(true);
      expect(fga.calls).toHaveLength(2);
    });

    it("throws FgaUnavailable when the retry takes longer than 2 s too", async () => {
      vi.useFakeTimers();
      fga.grant("can_view", "app:worker");
      fga.delay(2001);
      fga.delay(2001);

      const answer = asker().can("app:worker", ["can_view"]);
      const failed = expect(answer).rejects.toBeInstanceOf(FgaUnavailable);
      await vi.advanceTimersByTimeAsync(4000);

      await failed;
      expect(fga.calls).toHaveLength(2);
    });

    it("answers from the retry after a failed request", async () => {
      fga.grant("can_view", "app:worker");
      fga.fail(new Error("socket hang up"));

      expect(await asker().visibleApps()).toEqual(["worker"]);
      expect(fga.calls).toHaveLength(2);
    });

    it("throws FgaUnavailable when the retry fails too", async () => {
      fga.fail(new Error("socket hang up"));
      fga.fail(new Error("socket hang up"));

      await expect(asker().visibleApps()).rejects.toBeInstanceOf(
        FgaUnavailable,
      );
    });

    it("throws FgaUnavailable when a BatchCheck answers a check with an error", async () => {
      const client: CheckClient = {
        ...fga.client,
        batchCheck: async ({ checks }) => ({
          result: checks.map(({ correlationId }) => ({
            correlationId,
            allowed: false,
            error: { message: "throttled" },
          })),
        }),
      };
      const asker = fgaAsker({ client, email: "alice@example.com", log });

      await expect(asker.can("account:1", ["can_view"])).rejects.toBeInstanceOf(
        FgaUnavailable,
      );
    });

    it("logs the call, relation and object, but not the email", async () => {
      fga.fail(throttle());

      await asker()
        .can("account:1", ["can_edit", "can_archive"])
        .catch(() => {});

      expect(log).toHaveBeenCalledOnce();
      const message = log.mock.calls[0]?.[0];
      expect(message).toContain("can");
      expect(message).toContain("can_edit");
      expect(message).toContain("can_archive");
      expect(message).toContain("account:1");
      expect(JSON.stringify(log.mock.calls)).not.toMatch(/alice/i);
    });
  });
});

describe("listViewable", () => {
  let fga: ReturnType<typeof scriptedClient>;
  let cache: MemoryListCache;
  let log: ReturnType<typeof vi.fn<(message: string) => void>>;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-09T09:00:00Z"));
    fga = scriptedClient();
    cache = memoryListCache();
    log = vi.fn<(message: string) => void>();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const asker = (client: CheckClient = fga.client) =>
    fgaAsker({ client, email: "Alice@Example.com", log });
  const minutes = (n: number) =>
    vi.setSystemTime(new Date(Date.now() + n * 60_000));
  const calls = () =>
    fga.calls.map(({ call, checks, consistency }) => ({
      call,
      relation: checks[0]?.relation,
      object: checks[0]?.object,
      consistency,
    }));

  it("answers all for an Administrator, from one Check, listing nothing", async () => {
    fga.grant("administrator", "platform:poc");

    expect(await asker().listViewable("account", cache)).toBe("all");
    expect(fga.calls).toEqual([
      {
        call: "check",
        checks: [
          {
            user: "user:alice@example.com",
            relation: "administrator",
            object: "platform:poc",
          },
        ],
        consistency: undefined,
      },
    ]);
    expect(cache.rows).toEqual([]);
  });

  it("asks ListObjects of can_view on a miss, with HIGHER_CONSISTENCY, and caches the ids", async () => {
    fga.list("can_view", "account", ["1", "2"]);

    expect(await asker().listViewable("account", cache)).toEqual(["1", "2"]);
    expect(calls()).toEqual([
      {
        call: "check",
        relation: "administrator",
        object: "platform:poc",
        consistency: undefined,
      },
      {
        call: "listObjects",
        relation: "can_view",
        object: "account:",
        consistency: "HIGHER_CONSISTENCY",
      },
    ]);
    expect(fga.calls[1]?.checks[0]?.user).toBe("user:alice@example.com");
    expect(cache.rows).toEqual([
      {
        email: "alice@example.com",
        relation: "can_view",
        type: "account",
        ids: ["1", "2"],
        fetchedAt: new Date("2026-12-09T09:00:00Z"),
      },
    ]);
  });

  it("asks another relation when told", async () => {
    fga.list("can_add_worker", "account", ["3"]);

    expect(
      await asker().listViewable("account", cache, {
        relation: "can_add_worker",
      }),
    ).toEqual(["3"]);
    expect(cache.rows[0]?.relation).toBe("can_add_worker");
  });

  it("answers a hit from the cache, asking only whether the User is an Administrator", async () => {
    fga.list("can_view", "account", ["1", "2"]);
    await asker().listViewable("account", cache);
    fga.list("can_view", "account", ["1", "2", "3"]);
    minutes(4);

    expect(await asker().listViewable("account", cache)).toEqual(["1", "2"]);
    expect(calls().map((call) => call.call)).toEqual([
      "check",
      "listObjects",
      "check",
    ]);
  });

  it("keeps each User's, relation's and type's answer apart", async () => {
    fga.list("can_view", "account", ["1"]);
    fga.list("can_view", "worker", ["7"]);
    await asker().listViewable("account", cache);

    expect(await asker().listViewable("worker", cache)).toEqual(["7"]);
    expect(
      await fgaAsker({
        client: fga.client,
        email: "bob@example.com",
        log,
      }).listViewable("account", cache),
    ).toEqual(["1"]);
    expect(calls().filter((call) => call.call === "listObjects")).toHaveLength(
      3,
    );
  });

  it("asks again once the answer is 5 minutes old", async () => {
    fga.list("can_view", "account", ["1"]);
    await asker().listViewable("account", cache);
    fga.list("can_view", "account", ["1", "2"]);
    minutes(5);

    expect(await asker().listViewable("account", cache)).toEqual(["1", "2"]);
    expect(cache.rows[0]?.fetchedAt).toEqual(new Date("2026-12-09T09:05:00Z"));
  });

  it("asks again once the User's answers are cleared", async () => {
    fga.list("can_view", "account", ["1"]);
    await asker().listViewable("account", cache);
    fga.list("can_view", "account", ["1", "2"]);

    await cache.clear(["alice@example.com"]);
    expect(cache.rows[0]?.fetchedAt).toEqual(new Date(0));

    expect(await asker().listViewable("account", cache)).toEqual(["1", "2"]);
  });

  describe("listHeld", () => {
    const held = () => asker().listHeld("worker", "can_exchange_files", cache);

    it("answers an Administrator with only the ids they hold, cached", async () => {
      fga.grant("administrator", "platform:poc");
      fga.list("can_exchange_files", "worker", ["7"]);

      expect(await held()).toEqual(["7"]);
      expect(await held()).toEqual(["7"]);
      expect(calls()).toEqual([
        {
          call: "listObjects",
          relation: "can_exchange_files",
          object: "worker:",
          consistency: "HIGHER_CONSISTENCY",
        },
      ]);
    });

    it("serves the cached answer when FGA doesn't answer, and otherwise throws", async () => {
      fga.fail(throttle());
      await expect(held()).rejects.toBeInstanceOf(FgaUnavailable);

      await cache.put(
        {
          email: "alice@example.com",
          relation: "can_exchange_files",
          type: "worker",
        },
        { ids: ["7"], fetchedAt: new Date(0) },
      );
      fga.fail(throttle());
      expect(await held()).toEqual(["7"]);
      expect(JSON.stringify(log.mock.calls)).not.toMatch(/alice/i);
    });
  });

  describe("when FGA doesn't answer", () => {
    it("serves the cached answer however stale, and logs it without the email", async () => {
      fga.list("can_view", "account", ["1"]);
      await asker().listViewable("account", cache);
      await cache.clear(["alice@example.com"]);
      minutes(60);
      fga.fail(throttle());

      expect(await asker().listViewable("account", cache)).toEqual(["1"]);
      expect(log).toHaveBeenCalled();
      expect(JSON.stringify(log.mock.calls)).not.toMatch(/alice/i);
    });

    it("serves the cached answer when ListObjects fails, asked once again", async () => {
      fga.list("can_view", "account", ["1"]);
      await asker().listViewable("account", cache);
      minutes(6);
      fga.list("can_view", "account", ["1", "2"]);
      // The Check answers; ListObjects fails, and fails again.
      let attempts = 0;
      const failing: CheckClient = {
        ...fga.client,
        listObjects: () => {
          attempts += 1;
          return Promise.reject(new Error("socket hang up"));
        },
      };

      expect(await asker(failing).listViewable("account", cache)).toEqual([
        "1",
      ]);
      expect(attempts).toBe(2);
    });

    it("throws FgaUnavailable with nothing cached", async () => {
      fga.fail(throttle());

      await expect(
        asker().listViewable("account", cache),
      ).rejects.toBeInstanceOf(FgaUnavailable);
    });

    it("treats an answer as long as ListObjects' cap as no answer, logged", async () => {
      fga = scriptedClient({ listObjectsCap: 3 });
      fga.list("can_view", "account", ["1", "2", "3"]);

      await expect(
        asker().listViewable("account", cache),
      ).rejects.toBeInstanceOf(FgaUnavailable);
      expect(log).toHaveBeenCalledWith(expect.stringMatching(/cap/));
      expect(cache.rows).toEqual([]);
    });

    it("takes the local OpenFGA's cap of 1000 by default", async () => {
      const ids = Array.from({ length: 1000 }, (_, i) => String(i));
      fga.list("can_view", "account", ids);

      await expect(
        asker().listViewable("account", cache),
      ).rejects.toBeInstanceOf(FgaUnavailable);

      fga.list("can_view", "account", ids.slice(1));
      expect(await asker().listViewable("account", cache)).toHaveLength(999);
    });

    it("serves the cached answer for an answer as long as the cap", async () => {
      fga = scriptedClient({ listObjectsCap: 3 });
      fga.list("can_view", "account", ["1"]);
      await asker().listViewable("account", cache);
      minutes(5);
      fga.list("can_view", "account", ["1", "2", "3"]);

      expect(await asker().listViewable("account", cache)).toEqual(["1"]);
    });
  });
});

describe("administratorCheck", () => {
  let fga: ReturnType<typeof scriptedClient>;

  beforeEach(() => {
    fga = scriptedClient();
  });

  const isAdministrator = () => administratorCheck(fga.client, () => {});

  it("asks once whether the User is administrator of platform:poc, with HIGHER_CONSISTENCY", async () => {
    fga.grant("administrator", "platform:poc");

    expect(await isAdministrator()("Alice@Example.com")).toBe(true);
    expect(fga.calls).toEqual([
      {
        call: "check",
        checks: [
          {
            user: "user:alice@example.com",
            relation: "administrator",
            object: "platform:poc",
          },
        ],
        consistency: "HIGHER_CONSISTENCY",
      },
    ]);
  });

  it("answers no for a User who isn't one", async () => {
    expect(await isAdministrator()("bob@example.com")).toBe(false);
    expect(fga.calls).toHaveLength(1);
  });

  it("asks afresh each time, remembering nothing between Users", async () => {
    fga.grant("administrator", "platform:poc");
    const check = isAdministrator();

    await check("alice@example.com");
    await check("alice@example.com");

    expect(fga.calls).toHaveLength(2);
  });

  it("throws FgaUnavailable when FGA doesn't answer", async () => {
    fga.fail(throttle());

    await expect(isAdministrator()("alice@example.com")).rejects.toBeInstanceOf(
      FgaUnavailable,
    );
  });
});
