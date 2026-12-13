// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  ownChangeProblem,
  workerMay,
  type OwnTimeOff,
} from "./own-time-off.ts";
import type { TimeOffSpan } from "./time-off.ts";

// What a Worker may do to their own Time off in each state (#658, #685).

const today = "2026-06-15";

const piece = (
  state: OwnTimeOff["state"],
  firstDay: string,
  lastDay: string | null,
  halves: Partial<Pick<OwnTimeOff, "startsAfternoon" | "endsMorning">> = {},
): OwnTimeOff => ({
  state,
  firstDay,
  lastDay,
  startsAfternoon: false,
  endsMorning: false,
  ...halves,
});

const span = (
  firstDay: string,
  lastDay: string,
  halves: Partial<Pick<TimeOffSpan, "startsAfternoon" | "endsMorning">> = {},
): TimeOffSpan => ({
  firstDay,
  lastDay,
  startsAfternoon: false,
  endsMorning: false,
  ...halves,
});

describe("what a Worker may do", () => {
  it("changes the dates of a Requested request freely, or withdraws it", () => {
    expect(
      workerMay(piece("requested", "2026-07-01", "2026-07-03"), "none", today),
    ).toEqual({
      change: { kind: "dates", earliest: today },
      cancel: "withdraw",
    });
  });

  it("withdraws a Requested request whose Type is no longer offered, but can't change it", () => {
    expect(
      workerMay(
        piece("requested", "2026-07-01", "2026-07-03"),
        undefined,
        today,
      ),
    ).toEqual({ cancel: "withdraw" });
  });

  it("cancels Approved Leave that hasn't begun, or gives some back", () => {
    expect(
      workerMay(piece("approved", "2026-06-16", "2026-06-19"), "none", today),
    ).toEqual({ change: { kind: "giveBack" }, cancel: "cancel" });
  });

  it("only gives back days still to come once Approved Leave has begun", () => {
    expect(
      workerMay(piece("approved", today, "2026-06-19"), "none", today),
    ).toEqual({ change: { kind: "giveBack" } });
  });

  it("does nothing to Approved Leave that's over", () => {
    expect(
      workerMay(piece("approved", "2026-06-01", "2026-06-12"), "none", today),
    ).toEqual({});
  });

  it("changes or cancels Recorded Time off as far back as they could have backdated it", () => {
    expect(
      workerMay(piece("recorded", "2026-06-08", "2026-06-09"), 7, today),
    ).toEqual({
      change: { kind: "dates", earliest: "2026-06-08" },
      cancel: "cancel",
    });
    expect(
      workerMay(
        piece("recorded", "2020-01-01", "2020-01-02"),
        "unlimited",
        today,
      ),
    ).toEqual({ change: { kind: "dates" }, cancel: "cancel" });
  });

  it("does nothing to Recorded Time off further back than that", () => {
    expect(
      workerMay(piece("recorded", "2026-06-05", "2026-06-09"), 7, today),
    ).toEqual({});
  });

  it("ends or cancels, but doesn't change the dates of, Open Absence", () => {
    expect(
      workerMay(piece("recorded", "2026-06-12", null), "unlimited", today),
    ).toEqual({ end: true, cancel: "cancel" });
  });

  it("ends Open Absence however far back it began, or when its Type is no longer offered", () => {
    expect(workerMay(piece("recorded", "2026-01-05", null), 7, today)).toEqual({
      end: true,
    });
    expect(
      workerMay(piece("recorded", "2026-06-12", null), undefined, today),
    ).toEqual({ end: true });
  });

  it.each(["declined", "cancelled"] as const)(
    "does nothing to %s Time off",
    (state) => {
      expect(
        workerMay(piece(state, "2026-07-01", "2026-07-03"), "none", today),
      ).toEqual({});
    },
  );
});

describe("a Worker's change of dates", () => {
  it("lets a Requested request move anywhere they could ask fresh", () => {
    const requested = piece("requested", "2026-07-01", "2026-07-03");

    expect(
      ownChangeProblem(
        requested,
        span("2026-08-03", "2026-08-07"),
        "none",
        today,
      ),
    ).toBeUndefined();
    expect(
      ownChangeProblem(
        requested,
        span("2026-06-12", "2026-07-03"),
        "none",
        today,
      ),
    ).toEqual({ problem: "tooFarBack", earliest: today });
  });

  it("refuses a change that changes nothing", () => {
    const requested = piece("requested", "2026-07-01", "2026-07-03");

    expect(
      ownChangeProblem(
        requested,
        span("2026-07-01", "2026-07-03"),
        "none",
        today,
      ),
    ).toEqual({ problem: "unchanged" });
  });

  it("lets Approved Leave that hasn't begun give back days at either end", () => {
    const approved = piece("approved", "2026-06-22", "2026-06-26");

    expect(
      ownChangeProblem(
        approved,
        span("2026-06-23", "2026-06-25"),
        "none",
        today,
      ),
    ).toBeUndefined();
    expect(
      ownChangeProblem(
        approved,
        span("2026-06-22", "2026-06-26", { endsMorning: true }),
        "none",
        today,
      ),
    ).toBeUndefined();
  });

  it("refuses adding or moving days of Approved Leave", () => {
    const approved = piece("approved", "2026-06-22", "2026-06-26");

    for (const moved of [
      span("2026-06-22", "2026-06-29"),
      span("2026-06-19", "2026-06-26"),
      span("2026-06-29", "2026-07-03"),
    ]) {
      expect(ownChangeProblem(approved, moved, "none", today)).toEqual({
        problem: "notGivingBack",
      });
    }
  });

  it("gives back only the days still to come of begun Approved Leave, today included", () => {
    const begun = piece("approved", "2026-06-10", "2026-06-19");

    expect(
      ownChangeProblem(begun, span("2026-06-10", "2026-06-14"), "none", today),
    ).toBeUndefined();
    expect(
      ownChangeProblem(begun, span("2026-06-10", "2026-06-12"), "none", today),
    ).toEqual({ problem: "notGivingBack" });
    expect(
      ownChangeProblem(begun, span("2026-06-11", "2026-06-19"), "none", today),
    ).toEqual({ problem: "notGivingBack" });
  });

  it("keeps a change of Recorded Time off within the backdating limit", () => {
    const recorded = piece("recorded", "2026-06-10", "2026-06-11");

    expect(
      ownChangeProblem(recorded, span("2026-06-09", "2026-06-11"), 7, today),
    ).toBeUndefined();
    expect(
      ownChangeProblem(recorded, span("2026-06-05", "2026-06-11"), 7, today),
    ).toEqual({ problem: "tooFarBack", earliest: "2026-06-08" });
  });

  it("refuses any change the Worker may not make", () => {
    expect(
      ownChangeProblem(
        piece("declined", "2026-07-01", "2026-07-03"),
        span("2026-07-01", "2026-07-02"),
        "none",
        today,
      ),
    ).toEqual({ problem: "notAllowed" });
    expect(
      ownChangeProblem(
        piece("recorded", "2026-06-01", "2026-06-02"),
        span("2026-06-01", "2026-06-01"),
        7,
        today,
      ),
    ).toEqual({ problem: "notAllowed" });
  });
});
