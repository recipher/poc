import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  administratorCheck,
  type CheckClient,
  FgaUnavailable,
  fgaAsker,
} from "./asker.ts";

type Consistency = string | undefined;

interface Call {
  call: "check" | "batchCheck";
  checks: { user: string; relation: string; object: string }[];
  consistency: Consistency;
}

/**
 * An SDK client that answers from a script: each tuple's answer (and,
 * if it differs, its answer under `HIGHER_CONSISTENCY`), and what the next
 * requests do instead (throw, or take a while). It records every request.
 */
function scriptedClient() {
  const answers = new Map<string, { latest: boolean; consistent: boolean }>();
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
  };

  return {
    client,
    calls,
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
          checks: ["worker", "account", "access", "service", "holidays"].map(
            (app) => ({
              user: "user:alice@example.com",
              relation: "can_view",
              object: `app:${app}`,
            }),
          ),
          consistency: undefined,
        },
      ]);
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
