import { describe, expect, it } from "vitest";

import { limitsFromEnvironment } from "./assistant.server";

describe("the Assistant's limits", () => {
  it("are the stage's, from its environment", () => {
    expect(
      limitsFromEnvironment({
        ASSISTANT_DAILY_LIMIT_USD: "1.00",
        ASSISTANT_CONVERSATION_CAP_TOKENS: "50000",
      }),
    ).toEqual({ dailyLimit: 1, conversationCap: 50_000 });
  });

  it("are $0.25 a day and 100,000 tokens where unset, as off production", () => {
    expect(limitsFromEnvironment({})).toEqual({
      dailyLimit: 0.25,
      conversationCap: 100_000,
    });
  });

  it("ignore a value that isn't a positive number", () => {
    expect(
      limitsFromEnvironment({
        ASSISTANT_DAILY_LIMIT_USD: "one dollar",
        ASSISTANT_CONVERSATION_CAP_TOKENS: "0",
      }),
    ).toEqual({ dailyLimit: 0.25, conversationCap: 100_000 });
  });
});
