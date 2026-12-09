import { describe, expect, it } from "vitest";

import { fixedTuples, userObject } from "./model.ts";

describe("fixedTuples", () => {
  it("links each gated App to the platform, and the Account App to the Worker App", () => {
    expect(fixedTuples).toEqual(
      expect.arrayContaining([
        { user: "platform:poc", relation: "platform", object: "app:worker" },
        { user: "platform:poc", relation: "platform", object: "app:account" },
        { user: "platform:poc", relation: "platform", object: "app:access" },
        { user: "platform:poc", relation: "platform", object: "app:service" },
        { user: "platform:poc", relation: "platform", object: "app:holidays" },
        { user: "app:account", relation: "account_app", object: "app:worker" },
      ]),
    );
    expect(fixedTuples).toHaveLength(6);
  });
});

describe("userObject", () => {
  it("knows a User by their lowercased email", () => {
    expect(userObject(" Ada@Example.COM")).toBe("user:ada@example.com");
  });

  it.each(["a#b@example.com", "a:b@example.com", " "])(
    "refuses %j",
    (email) => {
      expect(() => userObject(email)).toThrow();
    },
  );

  it("says why without the email, which mustn't reach a log", () => {
    expect(() => userObject("ada#lovelace@example.com")).toThrow(
      expect.objectContaining({
        message: expect.not.stringContaining("lovelace"),
      }),
    );
  });
});
