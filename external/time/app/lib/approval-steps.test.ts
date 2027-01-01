import { approversText } from "@poc/fga/approvers";
import { describe, expect, it } from "vitest";

import {
  addsDays,
  type ApprovalStep,
  currentStepOf,
  defaultSteps,
  extendingOf,
  passingOf,
  recordingOf,
  recordingText,
  type ApproverRoles,
  type RequestSteps,
  type StepPass,
  previewOf,
  stepsAfterEdit,
  stepsAfterMove,
  stepsAfterRecount,
  stepsOf,
  stepsShownOf,
  stepsToSend,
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

  it("leaves out a kind of Approver it doesn't know", () => {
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

describe("whether an edit adds days", () => {
  const span = (firstDay: string, lastDay: string, halves = {}) => ({
    firstDay,
    lastDay,
    startsAfternoon: false,
    endsMorning: false,
    ...halves,
  });
  const was = span("2026-07-07", "2026-07-09", { endsMorning: true });

  it.each([
    ["a day before", span("2026-07-06", "2026-07-09"), true],
    ["the afternoon it left out", span("2026-07-07", "2026-07-09"), true],
    ["fewer days, moved", span("2026-07-10", "2026-07-10"), true],
    ["fewer days", span("2026-07-07", "2026-07-08"), false],
    [
      "a morning less",
      span("2026-07-07", "2026-07-09", {
        startsAfternoon: true,
        endsMorning: true,
      }),
      false,
    ],
  ])("is by the half days it covers: %s", (_, is, adds) => {
    expect(addsDays(was, is)).toBe(adds);
  });
});

describe("what becomes of a request's steps", () => {
  const long: ApprovalStep = { ...hr, atLeastDays: 5 };

  it("starts it again on the steps to follow now when an edit adds days", () => {
    const after = stepsAfterEdit(
      request([manager, hr], { days: 2, passes: [pass(0)] }),
      { addsDays: true, days: 3, toFollow: [accountOwner] },
    );
    expect(after.state).toBe("requested");
    expect(stepsOf(after.request)).toEqual([
      { index: 0, approvers: ["account_owner"] },
    ]);
    expect(after.reached).toBe(true);
    expect(after.change).toEqual({ why: "started_again" });
  });

  it("keeps its approvals and its copy when an edit only cuts", () => {
    const before = request([manager, hr], { days: 3, passes: [pass(0)] });
    const after = stepsAfterEdit(before, {
      addsDays: false,
      days: 2,
      toFollow: [accountOwner],
    });
    expect(after).toEqual({
      request: { ...before, days: 2 },
      state: "requested",
      reached: false,
    });
  });

  it("drops the step it's at, and goes on to the next", () => {
    const after = stepsAfterRecount(
      request([manager, long, accountOwner], { days: 5, passes: [pass(0)] }),
      4,
    );
    expect(after).toMatchObject({ state: "requested", reached: true });
    expect(after.change).toEqual({
      why: "length_changed",
      noLongerNeeded: ["hr_manager"],
      waitsFor: ["account_owner"],
    });
  });

  it("approves it when the last step left is dropped", () => {
    const after = stepsAfterRecount(
      request([manager, long], { days: 5, passes: [pass(0)] }),
      4.5,
    );
    expect(after.state).toBe("approved");
    expect(after.change).toEqual({
      why: "length_changed",
      noLongerNeeded: ["hr_manager"],
    });
  });

  it("says a step still to come is dropped, its wait at this one going on", () => {
    const after = stepsAfterRecount(request([manager, long], { days: 5 }), 4);
    expect(after).toMatchObject({ state: "requested", reached: false });
    expect(after.change).toEqual({
      why: "length_changed",
      noLongerNeeded: ["hr_manager"],
    });
  });

  it("doesn't say a role is no longer needed that another step still names", () => {
    const after = stepsAfterRecount(
      request([manager, long, hr], { days: 5, passes: [pass(0)] }),
      4,
    );
    expect(after.change).toEqual({
      why: "length_changed",
      waitsFor: ["hr_manager"],
    });
  });

  it("goes back to a skipped step that applies, its later approvals standing", () => {
    const passes = [pass(1)];
    const after = stepsAfterRecount(
      request([long, manager, accountOwner], { days: 4, passes }),
      6,
    );
    expect(after).toMatchObject({ state: "requested", reached: true });
    expect(after.request.passes).toEqual(passes);
    expect(after.change).toEqual({
      why: "length_changed",
      waitsFor: ["hr_manager"],
    });
  });

  it("starts it again when its Worker moves, though nobody had passed a step", () => {
    const moved = { worker: "Ana", account: "Acme" };
    const after = stepsAfterMove(request(null, { days: 2 }), {
      days: 2,
      toFollow: [manager],
      moved,
    });
    expect(after.request).toEqual(request([manager], { days: 2 }));
    expect(after).toMatchObject({ state: "requested", reached: true });
    expect(after.change).toEqual({ why: "started_again", moved });
  });
});

describe("before it's sent", () => {
  const long: ApprovalStep = { ...hr, atLeastDays: 5 };

  it("lists the steps its Type and days need, none of them waiting yet", () => {
    const steps = [manager, long];
    expect(stepsToSend({ steps, typeId: annual, days: 4.5 })).toEqual([
      { approvers: ["workforce_manager"], standing: "toCome" },
    ]);
    expect(stepsToSend({ steps, typeId: annual, days: 5 })).toEqual([
      { approvers: ["workforce_manager"], standing: "toCome" },
      { approvers: ["hr_manager"], standing: "toCome" },
    ]);
  });

  it("says whose approvals an edit that adds days would lose, each once, by name", () => {
    const before = request([manager, hr, accountOwner], {
      passes: [pass(0), pass(1), { ...pass(0), step: 5 }],
    });
    const after = stepsAfterEdit(before, {
      addsDays: true,
      days: 6,
      toFollow: [long],
    });
    expect(previewOf(before, after)).toEqual({
      outcome: "startsAgain",
      noLongerCount: ["User 0", "User 1"],
      steps: [{ approvers: ["hr_manager"], standing: "toCome" }],
    });
  });

  it("says when a cut leaves no step, so it's Approved", () => {
    const before = request([manager, long], { days: 5, passes: [pass(0)] });
    expect(previewOf(before, stepsAfterRecount(before, 4))).toEqual({
      outcome: "approved",
    });
  });

  it("says when a cut leaves it waiting, and the steps only where they change", () => {
    const before = request([manager, long], { days: 5 });
    expect(previewOf(before, stepsAfterRecount(before, 4))).toEqual({
      outcome: "waits",
      steps: [{ approvers: ["workforce_manager"], standing: "waiting" }],
    });
    const unchanged = request([manager, hr], { days: 5, passes: [pass(0)] });
    expect(previewOf(unchanged, stepsAfterRecount(unchanged, 4))).toEqual({
      outcome: "waits",
    });
  });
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
        passed: { by: "User 0", at: "2026-06-15T09:00:00.000Z" },
      },
    ]);
  });
});

describe("recording it, and extending it once Approved", () => {
  const roles = (kinds: ApproverRoles["kinds"], overrides = false) => ({
    own: false,
    kinds,
    overrides,
  });
  const long: ApprovalStep = { ...hr, atLeastDays: 5 };
  const of = (steps: ApprovalStep[], days = 1) => ({
    steps,
    typeId: annual,
    days,
  });

  it("says what recording does, by who records it and which steps it needs", () => {
    const says = (...asked: Parameters<typeof recordingOf>) =>
      recordingText(recordingOf(...asked));
    const both = roles(["workforce_manager", "hr_manager"]);
    expect(says(of([manager, long]), both)).toBe("Recording it approves it.");
    expect(says(of([manager, long], 5), both)).toBe(
      "Recording it approves Approval step 1. It then waits for an HR manager.",
    );
    expect(says(of([manager, long], 5), roles(["hr_manager"]))).toBe(
      "You can’t approve the first Approval step, so it waits for a Workforce manager.",
    );
    expect(says(of([manager, long]), roles([], true))).toBe(
      "Recording it overrides its only Approval step, and approves it.",
    );
  });

  it("extends only what needs one step, for whom it names or an Administrator", () => {
    const both = roles(["workforce_manager", "hr_manager"], true);
    const may = (...asked: Parameters<typeof extendingOf>) =>
      extendingOf(...asked).may;
    expect(may(of([manager, long], 4), both)).toBe("pass");
    expect(may(of([manager, long], 5), both)).toBe("nothing");
    expect(may(of([manager]), roles(["hr_manager"]))).toBe("nothing");
    expect(may(of([manager]), roles([], true))).toBe("override");
    expect(may(of([manager]), { ...both, own: true })).toBe("nothing");
  });
});
