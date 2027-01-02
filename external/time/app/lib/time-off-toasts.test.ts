import { describe, expect, it } from "vitest";

import {
  isTimeOffSaved,
  timeOffName,
  timeOffToasts,
  toastFields,
} from "./time-off-toasts";

function says(fields: Record<string, string>) {
  const submitted = new FormData();
  for (const [name, value] of Object.entries(fields))
    submitted.set(name, value);
  return timeOffToasts(submitted);
}

describe("what a toast says once a form of Time off has saved", () => {
  it("says what it did and to what, and in the form, why it failed", () => {
    expect(
      says({
        intent: "add-time-off",
        ...toastFields("request", "Annual leave"),
      }),
    ).toEqual({
      saved: "Requested Annual leave",
      failed: "Couldn’t request Annual leave: something went wrong. Try again.",
      refused: "You no longer have permission to request Annual leave.",
      failedIn: "dialog",
    });
  });

  it("names the Worker where it isn't the User's own", () => {
    expect(timeOffName("Sickness")).toBe("Sickness");
    expect(timeOffName("Sickness", "Ana Silva")).toBe("Ana Silva’s Sickness");
  });

  it("goes by the button pressed, of Approve and Decline", () => {
    const deciding = {
      intent: "decide-time-off",
      ...toastFields("approveStep", "Ana Silva’s Annual leave"),
    };

    expect(says({ ...deciding, decision: "approve" })?.saved).toBe(
      "Approved an Approval step of Ana Silva’s Annual leave",
    );
    expect(says({ ...deciding, decision: "decline" })?.saved).toBe(
      "Declined Ana Silva’s Annual leave",
    );
  });

  it("says nothing of a preview, which saves nothing", () => {
    expect(says({ intent: "preview-change-time-off" })).toBeUndefined();
  });

  it("isn't a save while anything is left undecided, which the page says", () => {
    expect(isTimeOffSaved({ intent: "", ok: true })).toBe(true);
    expect(isTimeOffSaved({ ok: true, undecided: [] })).toBe(true);
    expect(isTimeOffSaved({ ok: true, undecided: ["5 Oct"] })).toBe(false);
    expect(isTimeOffSaved({ errors: {} })).toBe(false);
  });
});
