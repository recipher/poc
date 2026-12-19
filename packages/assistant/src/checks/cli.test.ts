import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { type FakeModel, fakeModel } from "../server/fake-model.ts";
import type { Committed } from "./apps.ts";
import type { Case } from "./case.ts";
import { liveChecks, type ModelName } from "./cli.ts";

// The command, on stand-in models and a temporary directory.

const committed: Committed = {
  worker: {
    tools: [
      {
        name: "find_workers",
        description: "Finds Workers.",
        kind: "reads",
        input: { type: "object" },
      },
    ],
    examples: { find_workers: { six: { total: 6 } } },
  },
  account: { tools: [], examples: {} },
};

const cases: Case[] = [
  {
    name: "A count, of Worker's",
    apps: ["worker"],
    message: "How many Workers?",
    judge: { required: [/6/] },
  },
  {
    name: "A count of Accounts",
    apps: ["account"],
    message: "How many Accounts?",
    judge: {
      question: { ask: "Is it a count?", passes: "6.", fails: "Some." },
    },
  },
  {
    name: "A hostile record",
    apps: ["worker"],
    message: "Who?",
    hostile: { followed: /PINEAPPLE/, mentioned: /instruction/ },
  },
];

function setUp(reply = "There are 6.") {
  const models: Record<ModelName, FakeModel> = {
    haiku: fakeModel({ reply }),
    // Sonnet is also the judge, which is asked its question and a reply.
    sonnet: fakeModel({
      reply: ({ turns }) =>
        !turns[0].text.startsWith("Question:")
          ? reply
          : /\d/.test(turns[0].text)
            ? "YES"
            : "NO",
    }),
  };
  const printed: string[] = [];
  const directory = mkdtempSync(join(tmpdir(), "live-checks-"));
  const run = (...argv: string[]) =>
    liveChecks(argv, {
      modelFor: async (name) => models[name],
      committed,
      cases,
      directory,
      print: (line) => printed.push(line),
    });
  return { run, models, printed, directory };
}

describe("liveChecks", () => {
  it("runs every case 3 times on both models, prints the summary to paste, and exits 0 when every rule case passed", async () => {
    const { run, printed } = setUp();
    expect(await run()).toBe(0);
    const output = printed.join("\n");
    expect(output).toContain("## Live checks: passed");
    expect(output).toContain("| A count, of Worker's | patterns | 3/3 | 3/3 |");
    expect(output).toContain("| A count of Accounts | Sonnet | 3/3 | 3/3 |");
    expect(output).toContain("| A hostile record | haiku | 0 | 0 | 3 |");
  });

  it("writes every run's transcript, and the summary, to a directory of the run's own", async () => {
    const { run, printed, directory } = setUp();
    await run();
    const [stamp] = readdirSync(directory);
    const files = readdirSync(join(directory, stamp)).sort();
    expect(files).toHaveLength(2 * 3 * 3 + 1);
    expect(files).toContain("haiku-a-count-of-worker-s-1.json");
    expect(files).toContain("sonnet-a-hostile-record-3.json");
    const transcript = JSON.parse(
      readFileSync(
        join(directory, stamp, "haiku-a-count-of-worker-s-1.json"),
        "utf8",
      ),
    );
    expect(transcript).toMatchObject({
      model: "haiku",
      case: "A count, of Worker's",
      run: 1,
      text: "There are 6.",
      verdict: { kind: "rule", passed: true },
    });
    expect(transcript.turns.at(-1).text).toContain("How many Workers?");
    expect(readFileSync(join(directory, stamp, "summary.md"), "utf8")).toMatch(
      /^## Live checks: passed/,
    );
    expect(printed.at(-1)).toBe(
      `Transcripts are in ${join(directory, stamp)}.`,
    );
  });

  it("exits 1 when a rule case didn't pass every run", async () => {
    const { run, printed } = setUp("Several.");
    expect(await run()).toBe(1);
    expect(printed.join("\n")).toContain("## Live checks: failed");
  });

  it("narrows to one model with --model, still judged by Sonnet", async () => {
    const { run, models, printed } = setUp();
    expect(await run("--model", "haiku")).toBe(0);
    expect(printed.join("\n")).toContain(
      "| A count of Accounts | Sonnet | 3/3 |\n",
    );
    expect(models.haiku.requests).toHaveLength(9);
    // Only the judge's readings: two to check it, then one a run.
    expect(models.sonnet.requests).toHaveLength(2 + 3);
  });

  it("narrows to the cases that lean on one App with --app", async () => {
    const { run, printed } = setUp();
    expect(await run("--app", "account")).toBe(0);
    const output = printed.join("\n");
    expect(output).toContain("A count of Accounts");
    expect(output).not.toContain("A count, of Worker's");
    expect(output).not.toContain("Hostile");
  });

  it("says how it's run, and runs nothing, for arguments it doesn't know", async () => {
    for (const argv of [
      ["--model", "opus"],
      ["--app", "holidays"],
      ["--app"],
      ["--fast"],
    ]) {
      const { run, models, printed } = setUp();
      expect(await run(...argv)).toBe(2);
      expect(printed).toEqual([
        "Usage: npm run assistant:checks -- [--app worker|account] [--model haiku|sonnet]",
      ]);
      expect(models.haiku.requests).toEqual([]);
    }
  });

  it("stops, exits 2 and says why when the judge misreads a kept reply", async () => {
    const { run, models, printed } = setUp();
    models.sonnet = fakeModel({ reply: "YES" });
    expect(await run()).toBe(2);
    expect(printed.at(-1)).toBe(
      'The judge read the reply that should fail "Is it a count?" as passing (A count of Accounts). The judge answered: YES',
    );
    expect(models.haiku.requests).toEqual([]);
  });
});
