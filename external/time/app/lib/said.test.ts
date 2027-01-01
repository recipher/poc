import { describe, expect, it } from "vitest";

import { exactly, onDay, said, sentencesSaid } from "./said";
import { readIn } from "../test/said";

// Half an hour before midnight in UTC, and half an hour after.
const before = "2026-06-05T23:30:00.000Z";
const after = "2026-06-06T00:30:00.000Z";

describe("words with a moment in them", () => {
  it.each([
    ["Pacific/Auckland", "6 Jun 2026, 11:30", "6 Jun 2026, 12:30"],
    ["Europe/London", "6 Jun 2026, 00:30", "6 Jun 2026, 01:30"],
    ["UTC", "5 Jun 2026, 23:30", "6 Jun 2026, 00:30"],
    ["America/New_York", "5 Jun 2026, 19:30", "5 Jun 2026, 20:30"],
  ])("say when it was to a reader in %s", (zone, first, second) => {
    expect(readIn(said`Approved by ${"Tom"}, ${exactly(before)}`, zone)).toBe(
      `Approved by Tom, ${first}`,
    );
    expect(readIn(said`Added on ${onDay(after)}.`, zone)).toBe(
      `Added on ${second.split(",")[0]}.`,
    );
  });

  it("nest, and follow one another", () => {
    const by = said`by Tom, ${onDay(after)}`;
    expect(
      readIn(sentencesSaid([said`Changed ${by}.`, "It then waited."])),
    ).toBe("Changed by Tom, 6 Jun 2026. It then waited.");
  });

  it("stay plain text with none in them", () => {
    expect(said`Left ${"3 days"}${""}.`).toBe("Left 3 days.");
  });
});
