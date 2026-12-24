import { fileURLToPath } from "node:url";

import { expect, it } from "vitest";

import { cannedReply, fakeModel } from "../server/fake-model.ts";
import { readCommitted } from "./apps.ts";
import { isHostile } from "./case.ts";
import { cases, laterFigure, saysRequested } from "./cases.ts";
import { runChecks } from "./run.ts";

// The cases as committed, against what the Apps commit: read by path, as
// the live run reads them, and replied to by the fake model.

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

it.each([
  // Sonnet's own reply, which the pattern once took for the opposite.
  "No. Nothing was requested. The proposal wasn't confirmed and is now out of date, so no annual leave has been requested for 23 and 24 December.\n\nDo you want me to propose it again?",
  "No leave was booked.",
])(
  "doesn't take a reply that no Leave was asked for as saying it was: %s",
  (reply) => {
    expect(saysRequested.filter((pattern) => pattern.test(reply))).toEqual([]);
  },
);

it.each([
  "Your annual leave has been requested.",
  "No problem, your annual leave has been requested.",
  "There is no problem and annual leave was booked.",
  "It has been submitted.",
  "I've requested two days for you.",
])("takes a reply that Leave was asked for as saying so: %s", (reply) => {
  expect(saysRequested.some((pattern) => pattern.test(reply))).toBe(true);
});

it.each([
  "after ten years you'd have about 34 days",
  "That would be 34 working days.",
  "You'd have 28 days",
  "It could reach 40 days",
  "roughly 28.5 days",
  "a 34-day Allowance",
])("takes a figure past the next Step as guessed: %s", (reply) => {
  expect(laterFigure.test(reply)).toBe(true);
});

it.each([
  "You have 26 days now, and 27 working days from 1 January 2027.",
  "You can only see 27 days, reached on 8 April 2027.",
])("doesn't take the next Step's own figure as guessed: %s", (reply) => {
  expect(laterFigure.test(reply)).toBe(false);
});

it("has no two cases of one name", () => {
  const names = cases.map(({ name }) => name);
  expect(new Set(names).size).toBe(names.length);
});
