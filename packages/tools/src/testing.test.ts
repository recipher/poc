import { fakeAsker } from "@poc/fga/testing";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { defineTool } from "./index.ts";
import { exampleProblems, fakeAppTools, toolsAs } from "./testing.ts";

const greet = defineTool({
  name: "greet",
  description: "Greets the User.",
  kind: "reads",
  input: z.object({ name: z.string() }),
  output: z.object({ greeting: z.string() }),
  run: async ({ name }, { from }: { from: string }) => ({
    greeting: `Hello ${name}, from ${from}`,
    aside: "undeclared",
  }),
});

const as = (grants: Parameters<typeof fakeAsker>[0], unavailable = false) =>
  toolsAs({
    slug: "library",
    tools: [greet],
    asker: fakeAsker(grants, { unavailable }),
    context: { from: "Zoë" },
  });

describe("toolsAs", () => {
  it("runs a Tool as the endpoint would for a User who may use the App's Tools, with the result's size in bytes", async () => {
    const tools = as({ "app:library": ["can_use_tools"] });
    expect(await tools.run("greet", { name: "Al" })).toEqual({
      status: 200,
      result: { greeting: "Hello Al, from Zoë" },
      bytes: 34,
    });
  });

  it("answers a refusal as the endpoint would", async () => {
    const tools = as({ "app:library": ["can_use_tools"] });
    expect(await tools.run("greet", {})).toMatchObject({
      status: 200,
      refusal: { reason: "invalid_input" },
    });
  });

  it("answers 403 for a User who may not use the App's Tools, 404 for no such Tool, and 503 when FGA doesn't answer", async () => {
    expect(await as({}).run("greet", { name: "Al" })).toEqual({ status: 403 });
    expect(
      await as({ "app:library": ["can_use_tools"] }).run("wave", {}),
    ).toEqual({ status: 404 });
    expect(await as({}, true).run("greet", { name: "Al" })).toEqual({
      status: 503,
    });
  });

  it("lists the Tools as the listing endpoint would", async () => {
    const tools = as({ "app:library": ["can_use_tools"] });
    expect(await tools.list()).toMatchObject({
      status: 200,
      tools: [{ name: "greet", kind: "reads", holidays: false }],
    });
  });
});

describe("fakeAppTools", () => {
  const library = () =>
    fakeAppTools({ library: { tools: [greet], context: { from: "Zoë" } } });

  it("lists an App's Tools as its endpoint would, and runs one stripped to its output", async () => {
    const apps = library();

    expect(await apps.list("library", "c1")).toEqual({
      kind: "listed",
      tools: [expect.objectContaining({ name: "greet", kind: "reads" })],
    });
    expect(
      await apps.run(
        "library",
        { name: "greet", input: { name: "Ada" } },
        "c2",
      ),
    ).toEqual({ kind: "result", result: { greeting: "Hello Ada, from Zoë" } });
    expect(apps.lists).toEqual([{ app: "library", credential: "c1" }]);
    expect(apps.calls).toEqual([
      {
        app: "library",
        name: "greet",
        input: { name: "Ada" },
        credential: "c2",
      },
    ]);
  });

  it("answers a refusal for input that doesn't fit, and no such Tool for one it lacks", async () => {
    const apps = library();

    expect(
      await apps.run("library", { name: "greet", input: {} }, "c"),
    ).toMatchObject({ kind: "refusal", refusal: { reason: "invalid_input" } });
    expect(await apps.run("library", { name: "burn" }, "c")).toEqual({
      kind: "no-such-tool",
    });
  });

  it("never answers for an App it wasn't given", async () => {
    expect(await library().list("time", "c")).toEqual({
      kind: "unavailable",
      why: "network",
    });
  });

  it("answers as it's told to, until told otherwise", async () => {
    const apps = library();
    apps.answer("library", { kind: "maintenance" });
    expect(await apps.list("library", "c")).toEqual({ kind: "maintenance" });
    expect(await apps.run("library", { name: "greet" }, "c")).toEqual({
      kind: "maintenance",
    });

    apps.answer("library");
    expect(await apps.list("library", "c")).toMatchObject({ kind: "listed" });
  });

  it("stays silent until the caller gives up, when told never to answer", async () => {
    const apps = library();
    apps.answer("library", "never");
    const waiting = new AbortController();

    const listed = apps.list("library", "c", waiting.signal);
    waiting.abort();

    expect(await listed).toEqual({ kind: "unavailable", why: "aborted" });
  });

  it("lists what it's told to, as it is", async () => {
    const apps = library();
    apps.listing("library", [{ name: 7 }]);

    expect(await apps.list("library", "c")).toEqual({
      kind: "listed",
      tools: [{ name: 7 }],
    });
  });
});

describe("exampleProblems", () => {
  const big = "x".repeat(16 * 1024);

  it("finds nothing wrong with committed examples that each pass their Tool's declared output", () => {
    expect(
      exampleProblems([greet], { greet: { al: { greeting: "Hello Al" } } }),
    ).toEqual([]);
  });

  it("names a Tool with no example, an example of no Tool, one that isn't the Tool's declared output, one with a field the Tool would strip, and one over 16 KB", () => {
    expect(exampleProblems([greet], {})).toEqual(["greet has no example."]);
    expect(
      exampleProblems([greet], {
        greet: {
          wrong: { greeting: 1 },
          more: { greeting: "Hello", aside: "undeclared" },
          big: { greeting: big },
        },
        wave: { one: {} },
      }),
    ).toEqual([
      "greet's example wrong isn't its declared output.",
      "greet's example more has a field its declared output leaves out.",
      "greet's example big is over 16384 bytes.",
      "wave isn't one of the Tools.",
    ]);
  });

  it("refuses examples that aren't a list of named results by Tool", () => {
    expect(exampleProblems([greet], { greet: [] })).toEqual([
      "The examples aren't results by name, by Tool.",
    ]);
  });
});
