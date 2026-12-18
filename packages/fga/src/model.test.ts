import { describe, expect, it } from "vitest";

import { fixedTuples, gated, userObject } from "./model.ts";

describe("gated", () => {
  it("lists every gated App and Unmigrated Application", () => {
    expect(gated).toEqual([
      "worker",
      "account",
      "access",
      "service",
      "holidays",
      "entities",
      "time",
      "payroll",
    ]);
  });
});

describe("fixedTuples", () => {
  it("links each gated App and Unmigrated Application to the platform, the Account App to the Worker App, Payroll and Entities, and the Worker App's viewers to Time, and makes every User a tool_user of Holidays", () => {
    expect(fixedTuples).toEqual(
      expect.arrayContaining([
        { user: "platform:poc", relation: "platform", object: "app:worker" },
        { user: "platform:poc", relation: "platform", object: "app:account" },
        { user: "platform:poc", relation: "platform", object: "app:access" },
        { user: "platform:poc", relation: "platform", object: "app:service" },
        { user: "platform:poc", relation: "platform", object: "app:holidays" },
        { user: "platform:poc", relation: "platform", object: "app:entities" },
        { user: "platform:poc", relation: "platform", object: "app:time" },
        { user: "platform:poc", relation: "platform", object: "app:payroll" },
        { user: "app:account", relation: "account_app", object: "app:worker" },
        { user: "app:account", relation: "account_app", object: "app:payroll" },
        {
          user: "app:account",
          relation: "viewer_app",
          object: "app:entities",
        },
        { user: "app:worker", relation: "viewers_of", object: "app:time" },
        { user: "user:*", relation: "tool_user", object: "app:holidays" },
      ]),
    );
    expect(fixedTuples).toHaveLength(13);
  });

  it("makes every User a tool_user of no App but Holidays", () => {
    expect(
      fixedTuples.filter(({ relation }) => relation === "tool_user"),
    ).toEqual([
      { user: "user:*", relation: "tool_user", object: "app:holidays" },
    ]);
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
