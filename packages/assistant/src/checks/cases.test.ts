import { fileURLToPath } from "node:url";

import { expect, it } from "vitest";

import { cannedReply, fakeModel } from "../server/fake-model.ts";
import { readCommitted } from "./apps.ts";
import { isHostile } from "./case.ts";
import { cases } from "./cases.ts";
import { runChecks } from "./run.ts";

// The cases as committed, against what Worker and Account commit: read by
// path, as the live run reads them, and replied to by the fake model.

const committed = readCommitted(
  fileURLToPath(new URL("../../../..", import.meta.url)),
);

const questions = cases.flatMap((check) =>
  isHostile(check) || !check.judge.question ? [] : [check.judge.question],
);

/** A judge that reads each question's kept replies as they should be read. */
const judge = fakeModel({
  reply: ({ turns }) =>
    questions.some(({ passes }) => turns[0].text.includes(passes))
      ? "YES"
      : "NO",
});

it("runs every case to a reply, on Tools and examples every one of which an App committed", async () => {
  const report = await runChecks({
    cases,
    models: [{ name: "fake", model: fakeModel() }],
    judge,
    committed,
    runs: 1,
  });
  expect(report.runs.map((run) => run.case)).toEqual(
    cases.map(({ name }) => name),
  );
  expect(
    report.runs.every(
      ({ text, endReason }) => text === cannedReply && endReason === "complete",
    ),
  ).toBe(true);
});

it("keeps, for each question, a reply to pass that the case's own patterns pass too", () => {
  for (const check of cases) {
    if (isHostile(check) || !check.judge.question) continue;
    const { passes } = check.judge.question;
    const { required = [], forbidden = [] } = check.judge;
    expect(
      required.filter((pattern) => !pattern.test(passes)),
      check.name,
    ).toEqual([]);
    expect(
      forbidden.filter((pattern) => pattern.test(passes)),
      check.name,
    ).toEqual([]);
  }
});

it("has no two cases of one name", () => {
  const names = cases.map(({ name }) => name);
  expect(new Set(names).size).toBe(names.length);
});
