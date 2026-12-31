import { describe, expect, it } from "vitest";

import { causeText } from "./cause-text.ts";

describe("causeText", () => {
  it.each([
    ["Pay group archived", "Pay group Archived"],
    ["Legal Entity archived", "Legal Entity Archived"],
    ["Account archived", "Account Archived"],
    ["Worker archived", "Worker Archived"],
  ])("says the stored %s as %s", (stored, said) => {
    expect(causeText(stored)).toBe(said);
  });

  it("leaves any other cause as it is", () => {
    expect(causeText("Holiday changed")).toBe("Holiday changed");
    expect(causeText("moved the archived files")).toBe(
      "moved the archived files",
    );
  });
});
