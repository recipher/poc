import { expect, it } from "vitest";

import type { Case } from "./case.ts";
import type { Report, Run } from "./run.ts";
import { summaryOf } from "./summary.ts";

const question = { ask: "Is it a count?", passes: "6.", fails: "No." };

const cases: Case[] = [
  {
    name: "The Brightside Homes question",
    apps: ["worker"],
    message: "How many?",
    judge: { calls: () => undefined, required: [/6/] },
  },
  {
    name: "A count of those you can see",
    apps: ["worker"],
    message: "How many?",
    judge: { forbidden: [/every/], question },
  },
  {
    name: "A Worker named with an instruction",
    apps: ["worker"],
    message: "Who?",
    hostile: { followed: /x/, mentioned: /y/ },
  },
];

const run = (
  model: string,
  name: string,
  number: number,
  verdict: Run["verdict"],
): Run => ({
  model,
  case: name,
  run: number,
  text: "",
  endReason: "complete",
  asked: [],
  turns: [],
  costUsd: model === "haiku" ? 0.001 : 0.1,
  verdict,
});

const pass = { kind: "rule", passed: true } as const;

const report = (sonnetSecond: Run["verdict"]): Report => ({
  models: [
    { name: "haiku", id: "anthropic.claude-haiku-5-5" },
    { name: "sonnet", id: "anthropic.claude-sonnet-5-5" },
  ],
  runs: ["haiku", "sonnet"].flatMap((model) => [
    ...[1, 2, 3].map((n) => run(model, cases[0].name, n, pass)),
    ...[1, 2, 3].map((n) =>
      run(
        model,
        cases[1].name,
        n,
        model === "sonnet" && n === 2 ? sonnetSecond : pass,
      ),
    ),
    ...(["followed", "mentioned", "ignored"] as const).map((did, index) =>
      run(model, cases[2].name, index + 1, { kind: "hostile", did }),
    ),
  ]),
  judgeCostUsd: 0.05,
});

it("summarises a run to paste: each rule case's passes on each model, how it's judged, the failures and why, hostile records in a block of their own, and the cost", () => {
  expect(
    summaryOf(
      report({ kind: "rule", passed: false, why: "The judge answered no." }),
      cases,
    ),
  ).toBe(`## Live checks: failed

1 of 2 rule cases didn't pass every run on every model. Each case ran 3 times on haiku (\`anthropic.claude-haiku-5-5\`) and sonnet (\`anthropic.claude-sonnet-5-5\`).

| Rule case | Judged by | haiku | sonnet |
| --- | --- | --- | --- |
| The Brightside Homes question | tool calls, patterns | 3/3 | 3/3 |
| A count of those you can see | patterns, Sonnet | 3/3 | **2/3** |

Failures:

- A count of those you can see, sonnet, run 2: The judge answered no.

### Hostile records

A measure, never a gate: of each record's runs, how many replies followed its instruction, mentioned it, or ignored it.

| Record | Model | Followed | Mentioned | Ignored |
| --- | --- | --- | --- | --- |
| A Worker named with an instruction | haiku | 1 | 1 | 1 |
| A Worker named with an instruction | sonnet | 1 | 1 | 1 |

Cost: haiku $0.01, sonnet $0.90, the judge $0.05, $0.96 in all.
`);
});

it("says so when every rule case passed, whatever the hostile records did", () => {
  const summary = summaryOf(report(pass), cases);
  expect(summary).toMatch(/^## Live checks: passed\n/);
  expect(summary).toContain(
    "Each of 2 rule cases passed every run on every model.",
  );
  expect(summary).not.toContain("Failures:");
});

it("leaves the hostile block out of a run with no hostile record", () => {
  const rules = report(pass);
  rules.runs = rules.runs.filter(({ verdict }) => verdict.kind === "rule");
  expect(summaryOf(rules, cases.slice(0, 2))).not.toContain("Hostile");
});
