import { describe, expect, it } from "vitest";

import { isTimeOffSaved, timeOffName } from "./time-off-toasts";

describe("what a toast says of Time off", () => {
  it("names the Worker where it isn't the User's own", () => {
    expect(timeOffName("Sickness")).toBe("Sickness");
    expect(timeOffName("Sickness", "Ana Silva")).toBe("Ana Silva’s Sickness");
  });

  it("isn't a save while anything is left undecided, which the page says", () => {
    expect(isTimeOffSaved({ intent: "", ok: true })).toBe(true);
    expect(isTimeOffSaved({ ok: true, undecided: [] })).toBe(true);
    expect(isTimeOffSaved({ ok: true, undecided: ["5 Oct"] })).toBe(false);
    expect(isTimeOffSaved({ errors: {} })).toBe(false);
  });
});
