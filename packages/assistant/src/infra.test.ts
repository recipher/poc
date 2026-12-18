import { describe, expect, it } from "vitest";

import { assistantStage } from "./infra.ts";

describe("assistantStage", () => {
  it.each(["production", "qa"])(
    "runs %s on Sonnet, with a Daily limit of $1",
    (stage) => {
      expect(assistantStage(stage)).toEqual({
        profileName: "poc-assistant-sonnet",
        dailyLimitUsd: 1,
      });
    },
  );

  it("runs a personal stage on Haiku, with a Daily limit of $0.25", () => {
    expect(assistantStage("johnny")).toEqual({
      profileName: "poc-assistant-haiku",
      dailyLimitUsd: 0.25,
    });
  });
});
