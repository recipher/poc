import { describe, expect, it } from "vitest";

import {
  type ApprovalStep,
  approversText,
  currentStepOf,
  defaultSteps,
  passingOf,
  type RequestSteps,
  type StepPass,
  stepsOf,
  stepsShownOf,
} from "./approval-steps.ts";

const annual = "01KZ0000000000000000000AN1";
const parental = "01KZ0000000000000000000PA1";

const manager: ApprovalStep = { approvers: [{ kind: "workforce_manager" }] };
const hr: ApprovalStep = { approvers: [{ kind: "hr_manager" }] };
const accountOwner: ApprovalStep = { approvers: [{ kind: "account_owner" }] };

const pass = (step: number, id = `auth0|${step}`): StepPass => ({
  step,
  by: { id, name: `User ${step}`, email: `${step}@example.com` },
  at: "2026-06-15T09:00:00.000Z",
});
const request = (
  steps: readonly ApprovalStep[] | null,
  { typeId = annual, days = 1, passes = [] as StepPass[] } = {},
): RequestSteps => ({ steps, typeId, days, passes });
const currentOf = (asked: RequestSteps) => currentStepOf(asked)?.index;

describe("the current step", () => {
  it("is the default's one step for a request with no copy", () => {
    expect(currentStepOf(request(null))).toMatchObject({
      index: 0,
      approvers: [
        "workforce_manager",
        "hr_manager",
        "account_owner",
        "hr_team",
      ],
    });
    expect(currentOf(request(null, { passes: [pass(0)] }))).toBeUndefined();
    expect(defaultSteps).toHaveLength(1);
  });

  it("is the first nobody has passed, and none once all are", () => {
    const steps = [manager, hr];
    expect(currentOf(request(steps))).toBe(0);
    expect(currentOf(request(steps, { passes: [pass(0)] }))).toBe(1);
    expect(
      currentOf(request(steps, { passes: [pass(0), pass(1)] })),
    ).toBeUndefined();
  });

  it.each([
    [2.5, undefined],
    [3, 1],
    [10, 1],
  ])(
    "after the first, of %s days with 3 needed for the next, is %s",
    (days, index) => {
      const steps = [manager, { ...hr, atLeastDays: 3 }];
      expect(currentOf(request(steps, { days, passes: [pass(0)] }))).toBe(
        index,
      );
    },
  );

  it("skips a step for other Types", () => {
    const steps = [{ ...hr, typeIds: [parental] }, manager];
    expect(currentOf(request(steps))).toBe(1);
    expect(currentOf(request(steps, { typeId: parental }))).toBe(0);
  });

  it("needs a step only where the request meets both its conditions", () => {
    const steps = [
      { ...hr, typeIds: [annual, parental], atLeastDays: 5 },
      manager,
    ];
    expect(currentOf(request(steps, { days: 4 }))).toBe(1);
    expect(currentOf(request(steps, { days: 5 }))).toBe(0);
    expect(currentOf(request(steps, { typeId: "other", days: 5 }))).toBe(1);
  });

  it("goes back to an earlier step that applies again, the later approval standing", () => {
    const steps = [manager, { ...hr, atLeastDays: 3 }, accountOwner];
    const passes = [pass(0), pass(2)];
    expect(currentOf(request(steps, { days: 1, passes }))).toBeUndefined();
    expect(currentOf(request(steps, { days: 3, passes }))).toBe(1);
    expect(
      currentOf(request(steps, { days: 3, passes: [...passes, pass(1)] })),
    ).toBeUndefined();
  });

  it("is at a step without a length condition for a request left with no days", () => {
    const steps = [{ ...hr, atLeastDays: 1 }, manager];
    expect(currentOf(request(steps, { days: 0 }))).toBe(1);
  });

  it("leaves out a kind of approver it doesn't know", () => {
    const steps = [
      { approvers: [{ kind: "line_manager" }, { kind: "hr_team" }] },
    ];
    expect(currentStepOf(request(steps))?.approvers).toEqual(["hr_team"]);
  });
});

it("gives the steps a request needs or has passed, with who passed each", () => {
  const steps = [manager, { ...hr, atLeastDays: 3 }, accountOwner];
  expect(stepsOf(request(steps, { passes: [pass(0)] }))).toEqual([
    { index: 0, approvers: ["workforce_manager"], passed: pass(0) },
    { index: 2, approvers: ["account_owner"] },
  ]);
  // Passed while it was longer.
  expect(
    stepsOf(request(steps, { passes: [pass(0), pass(1)] })).map(
      ({ index }) => index,
    ),
  ).toEqual([0, 1, 2]);
});

describe("whether a User may pass the current step", () => {
  const me = "auth0|me";
  const roles = { own: false, kinds: [], overrides: false } as const;
  const atHr = request([manager, hr], { passes: [pass(0)] });

  it("lets anyone the step names pass it", () => {
    expect(passingOf(atHr, { ...roles, kinds: ["hr_manager"] }, me)).toEqual({
      may: "pass",
    });
    expect(
      passingOf(request(null), { ...roles, kinds: ["hr_team"] }, me),
    ).toEqual({ may: "pass" });
  });

  it("says when the step names others", () => {
    expect(
      passingOf(atHr, { ...roles, kinds: ["workforce_manager"] }, me),
    ).toEqual({ may: "nothing", why: "notNamed" });
  });

  it("never lets anyone pass one of their own, an Administrator included", () => {
    expect(
      passingOf(
        atHr,
        { own: true, kinds: ["hr_manager"], overrides: true },
        me,
      ),
    ).toEqual({ may: "nothing", why: "own" });
  });

  it("lets nobody pass two steps, though an Administrator may override more", () => {
    const passedByMe = request([manager, hr], { passes: [pass(0, me)] });
    const both = {
      ...roles,
      kinds: ["workforce_manager", "hr_manager"],
    } as const;
    expect(passingOf(passedByMe, both, me)).toEqual({
      may: "nothing",
      why: "passedEarlier",
    });
    expect(passingOf(passedByMe, { ...both, overrides: true }, me)).toEqual({
      may: "override",
      why: "passedEarlier",
    });
  });

  it("has an Administrator override only a step that doesn't name them", () => {
    expect(passingOf(atHr, { ...roles, overrides: true }, me)).toEqual({
      may: "override",
      why: "notNamed",
    });
    expect(
      passingOf(atHr, { ...roles, kinds: ["hr_manager"], overrides: true }, me),
    ).toEqual({ may: "pass" });
  });
});

it("names a step's approvers by role, or an Administrator where none is known", () => {
  expect(approversText(["hr_manager"])).toBe("an HR manager");
  expect(approversText(["workforce_manager", "account_owner", "hr_team"])).toBe(
    "a Workforce manager, the Account Owner or the HR team",
  );
  expect(approversText([])).toBe("an Administrator");
});

describe("the steps shown", () => {
  const steps = [manager, hr, accountOwner];
  const standings = (
    state: Parameters<typeof stepsShownOf>[1],
    passes = [pass(0)],
  ) =>
    stepsShownOf(request(steps, { passes }), state).map(
      ({ standing }) => standing,
    );

  it("are all it needs while it's Requested", () => {
    expect(standings("requested")).toEqual(["passed", "waiting", "next"]);
  });

  it("are those it passed once it isn't, and the one it was Declined at", () => {
    expect(standings("declined")).toEqual(["passed", "declined"]);
    expect(standings("cancelled")).toEqual(["passed"]);
    // Recorded as Approved, or approved before there were steps.
    expect(standings("approved", [])).toEqual([]);
  });

  it("name who passed one and no email of theirs", () => {
    expect(
      stepsShownOf(request([manager], { passes: [pass(0)] }), "approved"),
    ).toEqual([
      {
        approvers: ["workforce_manager"],
        standing: "passed",
        passed: { by: "User 0", on: "2026-06-15" },
      },
    ]);
  });
});
