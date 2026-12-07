import { describe, expect, it } from "vitest";

import { recordActions, writeActions } from "./record-actions";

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

// What a writer link grants, and so whether a package gets one.
describe("writeActions", () => {
  it("gives the Shell writes on both records", () => {
    expect(writeActions("shell", "SignOutRecord")).toEqual([
      "dynamodb:PutItem",
    ]);
    expect(writeActions("shell", "ImpersonationRecord")).toEqual([
      "dynamodb:PutItem",
      "dynamodb:DeleteItem",
    ]);
  });

  it.each(["home", "worker", "account", "access", "service", "inbox"] as const)(
    "gives %s no writes",
    (app) => {
      expect(writeActions(app, "SignOutRecord")).toEqual([]);
      expect(writeActions(app, "ImpersonationRecord")).toEqual([]);
    },
  );
});
