import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { approverKinds, canApproveAs } from "./approvers.ts";
import {
  fixedTuples,
  gated,
  modelDsl,
  recordCoverage,
  teamCoverage,
  userObject,
} from "./model.ts";

describe("gated", () => {
  it("lists every gated App", () => {
    expect(gated).toEqual([
      "worker",
      "account",
      "access",
      "service",
      "holidays",
      "entities",
      "time",
      "track",
      "files",
      "payroll",
      "expenses",
    ]);
  });
});

describe("fixedTuples", () => {
  it("links each gated App to the platform, the Account App to the Worker App, Payroll and Entities, the Worker App's viewers to Time and Entities' to Track, and makes every User a tool_user of Holidays", () => {
    expect(fixedTuples).toEqual(
      expect.arrayContaining([
        { user: "platform:poc", relation: "platform", object: "app:worker" },
        { user: "platform:poc", relation: "platform", object: "app:account" },
        { user: "platform:poc", relation: "platform", object: "app:access" },
        { user: "platform:poc", relation: "platform", object: "app:service" },
        { user: "platform:poc", relation: "platform", object: "app:holidays" },
        { user: "platform:poc", relation: "platform", object: "app:entities" },
        { user: "platform:poc", relation: "platform", object: "app:time" },
        { user: "platform:poc", relation: "platform", object: "app:track" },
        { user: "platform:poc", relation: "platform", object: "app:files" },
        { user: "platform:poc", relation: "platform", object: "app:payroll" },
        { user: "platform:poc", relation: "platform", object: "app:expenses" },
        { user: "app:account", relation: "account_app", object: "app:worker" },
        { user: "app:account", relation: "account_app", object: "app:payroll" },
        {
          user: "app:account",
          relation: "viewer_app",
          object: "app:entities",
        },
        { user: "app:worker", relation: "viewers_of", object: "app:time" },
        { user: "app:entities", relation: "viewers_of", object: "app:track" },
        { user: "user:*", relation: "tool_user", object: "app:holidays" },
      ]),
    );
    expect(fixedTuples).toHaveLength(17);
  });

  it("gives Expenses its platform alone, so only Administrators view it", () => {
    expect(
      fixedTuples.filter(({ object }) => object === "app:expenses"),
    ).toEqual([
      { user: "platform:poc", relation: "platform", object: "app:expenses" },
    ]);
  });

  it("gives Files its platform alone, so only Administrators view it", () => {
    expect(fixedTuples.filter(({ object }) => object === "app:files")).toEqual([
      { user: "platform:poc", relation: "platform", object: "app:files" },
    ]);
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

describe("the model", () => {
  const model = readFileSync(
    new URL("../model/model.fga", import.meta.url),
    "utf8",
  );
  /** Who holds `relation` on an Account: the terms of its definition. */
  const holdersOf = (relation: string) => {
    const account = model
      .split(/^type /m)
      .find((type) => /^account\n/.test(type));
    const defined = new RegExp(`^\\s+define ${relation}: (.+)$`, "m").exec(
      account ?? "",
    );
    return defined ? defined[1].split(" or ") : [];
  };

  // Entities links a Legal Entity's Account, on its page and in its Tools
  // (`legalEntityFieldsOf`), to whoever sees the Legal Entity, without
  // asking whether they may open the Account. That holds only while this
  // does.
  it("lets everyone who sees an Account's Legal Entities view the Account", () => {
    const seeing = holdersOf("can_view_legal_entities");
    expect(seeing.length).toBeGreaterThan(0);
    expect(holdersOf("can_view")).toEqual(expect.arrayContaining(seeing));
  });
});

describe("canApproveAs", () => {
  it("names a relation the model gives a Worker for each kind of approver", () => {
    const worker = modelDsl()
      .split(/^type /m)
      .find((type) => /^worker\n/.test(type));
    expect(Object.keys(canApproveAs)).toEqual(approverKinds);
    for (const relation of Object.values(canApproveAs)) {
      expect(worker).toContain(`    define ${relation}: `);
    }
  });
});

describe("recordCoverage", () => {
  it("links a record with a Region to its Country and its Region", () => {
    expect(
      recordCoverage("worker:skye", { country: "GB", region: "GB-SCT" }),
    ).toEqual([
      { user: "coverage:GB", relation: "coverage", object: "worker:skye" },
      { user: "coverage:GB-SCT", relation: "coverage", object: "worker:skye" },
    ]);
  });

  it("links a record with no Region to its Country alone", () => {
    expect(
      recordCoverage("account:acme", { country: "GB", region: null }),
    ).toEqual([
      { user: "coverage:GB", relation: "coverage", object: "account:acme" },
    ]);
  });

  it("links nothing for an outbox state that names no Country", () => {
    expect(recordCoverage("worker:skye", {})).toEqual([]);
  });
});

describe("teamCoverage", () => {
  it("links a team with a Region to that Region alone", () => {
    expect(
      teamCoverage("operations_team:hr", "hr_team", {
        country: "GB",
        region: "GB-SCT",
      }),
    ).toEqual([
      {
        user: "operations_team:hr",
        relation: "hr_team",
        object: "coverage:GB-SCT",
      },
    ]);
  });

  it("links a team with no Region to its Country", () => {
    expect(
      teamCoverage("operations_team:accounts", "account_team", {
        country: "GB",
        region: null,
      }),
    ).toEqual([
      {
        user: "operations_team:accounts",
        relation: "account_team",
        object: "coverage:GB",
      },
    ]);
  });
});
