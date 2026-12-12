import { describe, expect, it } from "vitest";

import { statusColour, statusInWords, type PeriodStatus } from "./status";

describe("a Pay period's status", () => {
  it.each<[PeriodStatus, string, string]>([
    [{ kind: "none" }, "No schedule", "plain"],
    [{ kind: "live", number: 2 }, "Live v2", "green"],
    [{ kind: "draft" }, "Draft · New", "amber"],
    [{ kind: "draft", replaces: 1 }, "Draft · Replaces v1", "amber"],
    [{ kind: "draft", outOfDate: true }, "Draft · New · Out of date", "red"],
    [
      { kind: "draft", replaces: 3, outOfDate: true },
      "Draft · Replaces v3 · Out of date",
      "red",
    ],
  ])("%j reads %s, coloured %s", (status, words, colour) => {
    expect(statusInWords(status)).toBe(words);
    expect(statusColour(status)).toBe(colour);
  });
});
