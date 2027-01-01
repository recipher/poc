import { describe, expect, it } from "vitest";

import { statusTone, statusInWords, type PeriodStatus } from "./status";

describe("a Pay period's status", () => {
  it.each<[PeriodStatus, string, string]>([
    [{ kind: "none" }, "No Schedule", "neutral"],
    [{ kind: "live", number: 2 }, "Live v2", "success"],
    [{ kind: "draft" }, "Draft · New", "progress"],
    [{ kind: "draft", replaces: 1 }, "Draft · Replaces v1", "progress"],
    [
      { kind: "draft", outOfDate: true },
      "Draft · New · Out of date",
      "critical",
    ],
    [
      { kind: "draft", replaces: 3, outOfDate: true },
      "Draft · Replaces v3 · Out of date",
      "critical",
    ],
  ])("%j reads %s, with the Tone %s", (status, words, tone) => {
    expect(statusInWords(status)).toBe(words);
    expect(statusTone(status)).toBe(tone);
  });
});
