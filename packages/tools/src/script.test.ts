import { fakeAsker } from "@poc/fga/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { defineTool, notFound } from "./index.ts";
import { runToolScript, toolScript } from "./script.ts";

interface Desk {
  email: string;
}

const tools = [
  defineTool({
    name: "greet",
    description: "Greets the User.",
    kind: "reads",
    input: z.object({ name: z.string().default("you") }),
    output: z.object({ greeting: z.string() }),
    run: async ({ name }, { email }: Desk) =>
      name === "nobody"
        ? notFound("guest")
        : { greeting: `Hello ${name}, from ${email}`, aside: "undeclared" },
  }),
  defineTool({
    name: "wave",
    description: "Waves at someone.",
    kind: "acts",
    action: "Wave",
    input: z.object({ at: z.string() }),
    output: z.object({ waved: z.boolean() }),
    propose: async ({ at }) => ({
      summary: `A wave at ${at}`,
      fingerprint: at,
    }),
    done: async () => undefined,
    do: async () => ({ waved: true }),
  }),
];

/** Runs the script with `argv`, as one who may use the Tools unless `grants` say otherwise. */
async function script(
  argv: string[],
  grants: Parameters<typeof fakeAsker>[0] = {
    "app:library": ["can_use_tools"],
  },
) {
  const print = vi.fn<(line: string) => void>();
  const askedAs: string[] = [];
  const code = await runToolScript<Desk>({
    slug: "library",
    tools,
    argv,
    asker: (email) => (askedAs.push(email), fakeAsker(grants)),
    context: (user) => ({ email: user.email }),
    print,
  });
  return {
    code,
    askedAs,
    printed: print.mock.calls.map(([line]) => line).join("\n"),
  };
}

describe("the tool script", () => {
  it("runs one Tool as the User given, and prints its result as the Shell would get it, with its size in bytes", async () => {
    const { code, printed, askedAs } = await script([
      "greet",
      '{"name":"Al"}',
      "--as",
      "ada@example.com",
    ]);
    expect(code).toBe(0);
    expect(askedAs).toEqual(["ada@example.com"]);
    expect(JSON.parse(printed.slice(0, printed.lastIndexOf("}") + 1))).toEqual({
      result: { greeting: "Hello Al, from ada@example.com" },
    });
    expect(printed).toMatch(/greet answered 200: 45 bytes of the 16,384/);
  });

  it("runs a Tool that acts at the step --step names, and prints what it would do", async () => {
    const { code, printed } = await script([
      "wave",
      '{"at":"Al"}',
      "--step",
      "propose",
      "--as",
      "ada@example.com",
    ]);
    expect(code).toBe(0);
    expect(JSON.parse(printed.slice(0, printed.lastIndexOf("}") + 1))).toEqual({
      proposal: { action: "Wave", summary: "A wave at Al", fingerprint: "Al" },
    });
    expect(printed).toMatch(/wave answered 200, what it would do\./);
  });

  it("proposes, then does it, at --step do", async () => {
    const { code, printed } = await script([
      "wave",
      '{"at":"Al"}',
      "--step",
      "do",
      "--as",
      "ada@example.com",
    ]);
    expect(code).toBe(0);
    expect(printed).toContain('"summary": "A wave at Al"');
    expect(printed).toContain('"waved": true');
    expect(printed).toMatch(/wave answered 200: /);
  });

  it("prints the usage for a step that isn't one", async () => {
    const { code, printed } = await script([
      "wave",
      "--step",
      "wave",
      "--as",
      "ada@example.com",
    ]);
    expect(code).toBe(1);
    expect(printed).toMatch(/^Usage: /);
  });

  it("takes no input as an empty one", async () => {
    const { printed } = await script(["greet", "--as", "ada@example.com"]);
    expect(printed).toContain("Hello you");
  });

  it("prints a refusal as the model would get it", async () => {
    const { code, printed } = await script([
      "greet",
      '{"name":"nobody"}',
      "--as",
      "ada@example.com",
    ]);
    expect(code).toBe(0);
    expect(printed).toContain("No such guest among those the User can see.");
    expect(printed).toMatch(/greet answered 200, a refusal/);
  });

  it("says a User may not use the App's Tools, as the endpoint's 403", async () => {
    const { code, printed } = await script(
      ["greet", "--as", "nora@example.com"],
      {},
    );
    expect(code).toBe(1);
    expect(printed).toMatch(/403.*can_use_tools on app:library/);
  });

  it("names the Tools there are for one there isn't, as the endpoint's 404", async () => {
    const { code, printed } = await script([
      "shout",
      "--as",
      "ada@example.com",
    ]);
    expect(code).toBe(1);
    expect(printed).toMatch(/404.*greet/);
  });

  it.each([
    [[]],
    [["greet"]],
    [["greet", "{}", "--as"]],
    [["greet", "{not json", "--as", "ada@example.com"]],
  ])("says how to use it, given %j", async (argv) => {
    const { code, printed } = await script(argv);
    expect(code).toBe(1);
    expect(printed).toMatch(/^Usage: <tool> \[.<input as JSON>.\] /);
    expect(printed).toContain("greet");
  });
});

describe("an App's npm run tool", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    process.exitCode = undefined;
  });

  /** Runs `toolScript` as `npm run tool -- <args>` would. */
  async function ran(args: string[], context: () => Desk) {
    vi.spyOn(process, "argv", "get").mockReturnValue(["node", "tool", ...args]);
    vi.spyOn(console, "log").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const close = vi.fn(async () => {});
    await toolScript<Desk>({
      slug: "library",
      tools,
      asker: () => fakeAsker({ "app:library": ["can_use_tools"] }),
      context,
      close,
    });
    return { close, error };
  }

  it("runs the Tool its arguments name, exits with the script's code, and closes", async () => {
    const { close } = await ran(["greet", "--as", "ada@example.com"], () => ({
      email: "ada@example.com",
    }));
    expect(process.exitCode).toBe(0);
    expect(close).toHaveBeenCalledOnce();
  });

  it("prints an error, exits 1, and still closes", async () => {
    const { close, error } = await ran(
      ["greet", "--as", "ada@example.com"],
      () => {
        throw new Error("No database.");
      },
    );
    expect(error).toHaveBeenCalledWith("No database.");
    expect(process.exitCode).toBe(1);
    expect(close).toHaveBeenCalledOnce();
  });
});
