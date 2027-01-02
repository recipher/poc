import { describe, expect, it } from "vitest";

import { readIn } from "../test/said";
import { type OccasionChange, occasionHistoryLines } from "./occasion-history";
import type { FixedOccasionSetting } from "./occasions";

const setting = (
  allowance: number | null,
  caseName?: string,
): FixedOccasionSetting => ({
  ...(caseName && { caseName }),
  unit: "days",
  proRate: false,
  gives: { allowance, deadline: null, mostBlocks: null },
  fullTimeWeek: { days: 5, minutes: 2400 },
});
const words = (
  before: OccasionChange["before"],
  after: OccasionChange["after"],
) =>
  readIn(
    occasionHistoryLines([
      {
        id: "one",
        kind: before ? "edited" : "added",
        by: { id: "auth0|tom", name: "Tom" },
        at: "2026-06-15T09:00:00.000Z",
        before,
        after,
      },
    ])[0]!.words,
  );

describe("an Occasion's History", () => {
  it("gives the Case and date it was made with", () => {
    expect(
      words(null, { date: "2026-04-23", setting: setting(5, "Marriage") }),
    ).toBe(
      "Added for “Marriage”, with the date 23 Apr 2026, by Tom, 15 Jun 2026, 09:00",
    );
    expect(words(null, { date: "2026-04-23", setting: setting(5) })).toBe(
      "Added with the date 23 Apr 2026, by Tom, 15 Jun 2026, 09:00",
    );
  });

  it("gives a changed date, and a changed Case with both amounts", () => {
    expect(words({ date: "2026-04-23" }, { date: "2026-04-24" })).toBe(
      "Date changed from 23 Apr 2026 to 24 Apr 2026, by Tom, 15 Jun 2026, 09:00",
    );
    expect(
      words(
        { setting: setting(5, "Marriage"), date: "2026-04-23" },
        { setting: setting(null, "Caring"), date: "2026-04-24" },
      ),
    ).toBe(
      "Changed from “Marriage” (5 days) to “Caring” (no fixed amount), and date changed from 23 Apr 2026 to 24 Apr 2026, by Tom, 15 Jun 2026, 09:00",
    );
  });

  it("gives the first Case of one made without any", () => {
    expect(
      words({ setting: setting(8) }, { setting: setting(1, "Marriage") }),
    ).toBe(
      "Changed from 8 days to “Marriage” (1 day), by Tom, 15 Jun 2026, 09:00",
    );
  });
});
