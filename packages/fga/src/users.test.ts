import { ConsistencyPreference } from "@openfga/sdk";
import { afterEach, describe, expect, it, vi } from "vitest";

import { FgaUnavailable, timeoutMs } from "./asker.ts";
import {
  fgaUserLister,
  type ListUsersClient,
  unavailableUserLister,
} from "./users.ts";

type Answer = Awaited<ReturnType<ListUsersClient["listUsers"]>>;

/** A client that answers each ListUsers with the next of `answers`. */
function client(...answers: (Answer | Error | "hang")[]) {
  const calls: Parameters<ListUsersClient["listUsers"]>[] = [];
  const listUsers: ListUsersClient["listUsers"] = (...args) => {
    calls.push(args);
    const answer = answers.shift();
    if (answer === "hang") return new Promise(() => {});
    if (answer instanceof Error) return Promise.reject(answer);
    return Promise.resolve(answer ?? { users: [] });
  };
  return { client: { listUsers }, calls };
}

const user = (email: string) => ({ object: { type: "user", id: email } });

afterEach(() => {
  vi.useRealTimers();
});

describe("fgaUserLister", () => {
  it("asks ListUsers for the Users holding a relation on an object, consistently, and answers their emails", async () => {
    const { client: fake, calls } = client({
      users: [user("tom@example.com"), user("wendy@example.com")],
    });

    const emails = await fgaUserLister({ client: fake }).usersOf(
      "worker:01KH00000000000000000000W1",
      "account_approver",
    );

    expect(emails).toEqual(["tom@example.com", "wendy@example.com"]);
    expect(calls).toEqual([
      [
        {
          object: { type: "worker", id: "01KH00000000000000000000W1" },
          relation: "account_approver",
          user_filters: [{ type: "user" }],
        },
        { consistency: ConsistencyPreference.HigherConsistency },
      ],
    ]);
  });

  it("leaves out wildcards and usersets, and repeats", async () => {
    const { client: fake } = client({
      users: [
        user("tom@example.com"),
        { wildcard: { type: "user" } },
        { userset: { type: "account", id: "a", relation: "owner" } },
        user("tom@example.com"),
      ],
    });

    expect(
      await fgaUserLister({ client: fake }).usersOf(
        "platform:poc",
        "administrator",
      ),
    ).toEqual(["tom@example.com"]);
  });

  it("asks again once when a request fails", async () => {
    const { client: fake, calls } = client(new Error("reset"), {
      users: [user("tom@example.com")],
    });

    expect(
      await fgaUserLister({ client: fake }).usersOf(
        "platform:poc",
        "administrator",
      ),
    ).toEqual(["tom@example.com"]);
    expect(calls).toHaveLength(2);
  });

  it("throws FgaUnavailable, logged without any email, when FGA fails twice", async () => {
    const log = vi.fn();
    const { client: fake } = client(new Error("reset"), new Error("reset"));

    await expect(
      fgaUserLister({ client: fake, log }).usersOf("worker:w1", "owner"),
    ).rejects.toBeInstanceOf(FgaUnavailable);
    expect(log).toHaveBeenCalledWith(
      "FGA didn't answer listUsers (Error): owner on worker:w1",
    );
  });

  it("throws FgaUnavailable when FGA throttles, without asking again", async () => {
    const throttled = Object.assign(new Error("429"), { statusCode: 429 });
    const { client: fake, calls } = client(throttled);

    await expect(
      fgaUserLister({ client: fake, log: () => {} }).usersOf(
        "worker:w1",
        "owner",
      ),
    ).rejects.toBeInstanceOf(FgaUnavailable);
    expect(calls).toHaveLength(1);
  });

  it("throws FgaUnavailable when FGA doesn't answer in time, twice", async () => {
    vi.useFakeTimers();
    const { client: fake } = client("hang", "hang");

    const asked = fgaUserLister({ client: fake, log: () => {} }).usersOf(
      "worker:w1",
      "owner",
    );
    const settled = expect(asked).rejects.toBeInstanceOf(FgaUnavailable);
    await vi.advanceTimersByTimeAsync(timeoutMs * 2);
    await settled;
  });

  it("refuses an object that isn't type:id", async () => {
    const { client: fake } = client();

    await expect(
      fgaUserLister({ client: fake }).usersOf("worker", "owner"),
    ).rejects.toThrow("type:id");
  });
});

describe("unavailableUserLister", () => {
  it("throws FgaUnavailable for every question, never answering nobody", async () => {
    const log = vi.fn();

    await expect(
      unavailableUserLister(log).usersOf("platform:poc", "administrator"),
    ).rejects.toBeInstanceOf(FgaUnavailable);
    expect(log).toHaveBeenCalledOnce();
  });
});
