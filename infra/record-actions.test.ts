import { describe, expect, it } from "vitest";

import { recordActions } from "./record-actions";

// Only the Shell changes the records keyed by `sid`: it records sign-outs
// (ADR 0005) and starts and ends Impersonations (ADR 0015). Every App only
// checks them (#225).
describe("recordActions", () => {
  it("lets the Shell record sign-outs, and start and end Impersonations", () => {
    expect(recordActions("shell")).toEqual({
      SignOutRecord: ["dynamodb:GetItem", "dynamodb:PutItem"],
      ImpersonationRecord: [
        "dynamodb:GetItem",
        "dynamodb:PutItem",
        "dynamodb:DeleteItem",
      ],
    });
  });

  it.each(["home", "worker", "account", "access", "service", "inbox"] as const)(
    "lets %s only read both records",
    (app) => {
      expect(recordActions(app)).toEqual({
        SignOutRecord: ["dynamodb:GetItem"],
        ImpersonationRecord: ["dynamodb:GetItem"],
      });
    },
  );
});
