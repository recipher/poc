import { describe, expect, it } from "vitest";

import { uncountedOf, uncountedText } from "./uncounted.ts";

const day = (date: string, amount = 1, typeId = "bereavement") => ({
  typeId,
  state: "approved" as const,
  date,
  amount,
  minutes: amount * 450,
});

describe("Time off that counts against nothing", () => {
  it("adds up the Type's days from the last 12 months and those booked, and says so", () => {
    const days = [
      day("2025-06-15"),
      day("2025-06-16"),
      day("2026-03-02", 0.5),
      day("2026-07-01"),
      day("2026-03-03", 1, "annual"),
    ];
    const found = uncountedOf(days, "bereavement", "days", "2026-06-15");

    expect(uncountedText("Bereavement leave", found!)).toBe(
      "2.5 days of Bereavement leave since 16 Jun 2025 don’t count against anything.",
    );
  });

  it("says one day as one, and hours by their minutes", () => {
    const of = (unit: "days" | "hours") =>
      uncountedText(
        "Bereavement leave",
        uncountedOf([day("2026-03-02")], "bereavement", unit, "2026-06-15")!,
      );

    expect(of("days")).toMatch(
      /^1 day of .* doesn’t count against anything\.$/,
    );
    expect(of("hours")).toMatch(
      /^7h 30m of .* don’t count against anything\.$/,
    );
  });

  it("is none where there's nothing that recent", () => {
    expect(
      uncountedOf([day("2025-06-15")], "bereavement", "days", "2026-06-15"),
    ).toBeUndefined();
  });
});
