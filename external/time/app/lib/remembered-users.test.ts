import { describe, expect, it, vi } from "vitest";

import { rememberedUsers } from "./remembered-users.ts";

describe("rememberedUsers", () => {
  it("asks once for five minutes, then again", async () => {
    let now = 0;
    const usersOf = vi.fn(async () => ["tom@example.com"]);
    const users = rememberedUsers({ usersOf }, () => now);

    await users.usersOf("worker:w1", "owner");
    expect(await users.usersOf("worker:w1", "owner")).toEqual([
      "tom@example.com",
    ]);
    expect(usersOf).toHaveBeenCalledTimes(1);
    await users.usersOf("worker:w2", "owner");
    expect(usersOf).toHaveBeenCalledTimes(2);

    now = 5 * 60_000;
    await users.usersOf("worker:w1", "owner");
    expect(usersOf).toHaveBeenCalledTimes(3);
  });

  it("asks again after no answer", async () => {
    const usersOf = vi
      .fn<() => Promise<string[]>>()
      .mockRejectedValueOnce(new Error("No answer"))
      .mockResolvedValue([]);
    const users = rememberedUsers({ usersOf });

    await expect(users.usersOf("worker:w1", "owner")).rejects.toThrow();
    expect(await users.usersOf("worker:w1", "owner")).toEqual([]);
  });
});
