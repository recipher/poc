import { describe, expect, it } from "vitest";

import type { Tuple } from "../model.ts";
import { externalAgentsArgs, runExternalAgents } from "./external-agents.ts";

const listed = (user: string): Tuple => ({
  user,
  relation: "external_agent_user",
  object: "platform:poc",
});
const administrator: Tuple = {
  user: "user:ada@example.com",
  relation: "administrator",
  object: "platform:poc",
};

/** A stage's store holding `tuples`, and the script run against it. */
function store(...tuples: Tuple[]) {
  const held = new Map<string, Tuple>();
  const key = (tuple: Tuple) => JSON.stringify(tuple);
  for (const tuple of tuples) held.set(key(tuple), tuple);
  const admin: Parameters<typeof runExternalAgents>[0] = {
    read: async (_, filter) =>
      [...held.values()].filter(
        (tuple) =>
          tuple.object === filter?.object && tuple.relation === filter.relation,
      ),
    async write(_, { writes = [], deletes = [] }) {
      for (const tuple of deletes) held.delete(key(tuple));
      for (const tuple of writes) held.set(key(tuple), tuple);
    },
  };
  return {
    tuples: () => [...held.values()],
    /** Runs `args` as typed, giving what it printed. */
    async run(...args: string[]) {
      const printed: string[] = [];
      await runExternalAgents(
        admin,
        "store",
        externalAgentsArgs(["--stage", "qa", ...args]),
        (line) => printed.push(line),
      );
      return printed;
    },
  };
}

describe("npm run fga:external-agents", () => {
  it("adds emails, lowercased, leaving everything else alone", async () => {
    const qa = store(administrator, listed("user:bob@example.com"));

    await qa.run("add", "Cat@Example.com", "bob@example.com");

    expect(qa.tuples()).toEqual([
      administrator,
      listed("user:bob@example.com"),
      listed("user:cat@example.com"),
    ]);
  });

  it("removes emails, and one that isn't listed changes nothing", async () => {
    const qa = store(
      administrator,
      listed("user:bob@example.com"),
      listed("user:cat@example.com"),
    );

    await qa.run("remove", "BOB@example.com", "ada@example.com");

    expect(qa.tuples()).toEqual([
      administrator,
      listed("user:cat@example.com"),
    ]);
  });

  it("lists who's listed, and not the Administrators", async () => {
    const qa = store(
      administrator,
      listed("user:cat@example.com"),
      listed("user:bob@example.com"),
    );

    expect(await qa.run("list")).toEqual([
      "FGA qa: 2 Users may use External agents",
      "bob@example.com",
      "cat@example.com",
    ]);
    expect(await store().run("list")).toEqual([
      "FGA qa: nobody may use External agents",
    ]);
  });

  it("opens to everyone with one tuple, and closes again to those listed", async () => {
    const qa = store(listed("user:bob@example.com"));

    await qa.run("add", "everyone");
    expect(qa.tuples()).toEqual([
      listed("user:bob@example.com"),
      listed("user:*"),
    ]);
    expect(await qa.run("list")).toEqual([
      "FGA qa: every User may use External agents",
      "bob@example.com",
    ]);

    await qa.run("remove", "everyone");
    expect(qa.tuples()).toEqual([listed("user:bob@example.com")]);
  });

  it("says that removing someone stops nothing while everyone may", async () => {
    const qa = store(listed("user:*"), listed("user:bob@example.com"));

    const printed = await qa.run("remove", "bob@example.com");

    expect(printed.at(-1)).toContain("every User still may");
    expect(
      (await store().run("remove", "bob@example.com")).join(),
    ).not.toContain("every User");
  });
});

describe("externalAgentsArgs", () => {
  it("reads the stage from anywhere, or --local for the local dev store", () => {
    expect(externalAgentsArgs(["list", "--stage=qa"])).toMatchObject({
      stage: "qa",
    });
    expect(externalAgentsArgs(["--local", "list"])).toMatchObject({
      stage: "local",
      local: true,
    });
  });

  it.each([
    [["list"], "--stage"],
    [["--local", "--stage", "qa", "list"], "--local"],
    [["--stage", "qa"], "Usage"],
    [["--stage", "qa", "grant", "ada@example.com"], "Usage"],
    [["--stage", "qa", "add"], "email"],
    [["--stage", "qa", "list", "ada@example.com"], "Usage"],
    // Before anything is written: a typo, and never a wildcard by accident.
    [["--stage", "qa", "add", "ada@example.com", "a#b@example.com"], "a#b@"],
    [["--stage", "qa", "add", "*"], '"*"'],
    [["--stage", "qa", "remove", "ada"], '"ada"'],
  ])("refuses %j", (args, says) => {
    expect(() => externalAgentsArgs(args)).toThrow(says);
  });
});
