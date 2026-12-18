import { fakeAsker } from "@poc/fga/testing";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { defineTool } from "./index.ts";
import { toolsAs } from "./testing.ts";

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
