import { describe, expect, it } from "vitest";

import { toastFields, workerToasts } from "./worker-toasts";

function says(fields: Record<string, string>) {
  const submitted = new FormData();
  for (const [name, value] of Object.entries(fields))
    submitted.set(name, value);
  return workerToasts(submitted);
}

describe("what a toast says once a form about a Worker's time has saved", () => {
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
});
