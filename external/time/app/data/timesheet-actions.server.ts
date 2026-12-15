import { askFga } from "@poc/fga/react-router.server";
import { data, type RouterContextProvider } from "react-router";

import { notPermitted, sectionsOf } from "../lib/sections.server";

import {
  type SaveDayRefusal,
  sameAsMessages,
  saveDayMessages,
  type Stretch,
} from "../lib/timesheet";
import { nowOn, todayContext } from "../lib/today.server";
import { timesheetDataContext } from "./timesheet.server";

/** What saving a day from the Week sheet answers: the day, and why it was refused, if it was. */
export type SaveDayFormResult =
  | { ok: true; date: string }
  | {
      ok: false;
      date: string;
      failure: SaveDayRefusal | "recorded" | "nothingToCopy";
      error: string;
    };

/** What Copy last week answers: the days it filled, or why it filled none. */
export type CopyLastWeekFormResult =
  { ok: true; filled: string[] } | { ok: false; error: string };

/**
 * Saves what the Week sheet sends for the Worker with `workerId`'s
 * Timesheet, by its `intent`. With none, the open row's day: its `date`,
 * the `version` it read, a `start` and `end` per Stretch (a pair left
 * blank dropped), `notWorked`, and the `reason` a Correction needs (ADR
 * 0080). `sameAs`: the empty day `to` as the day `from` is. `copyLastWeek`:
 * the empty days of the week from `monday`, to the device's `today`, as the
 * week before's. Each day filled is an ordinary save, Correction rules and
 * all. Who may save the Worker's is the caller's to ask first. A form that
 * isn't one of these is a 400 with no answer.
 */
export async function saveDayAction(
  request: Request,
  context: Readonly<RouterContextProvider>,
  workerId: string,
) {
  const form = await request.formData();
  const text = (name: string) => {
    const value = form.get(name);
    return typeof value === "string" ? value : "";
  };
  const timesheet = context.get(timesheetDataContext);
  const now = nowOn(context.get(todayContext));
  const intent = text("intent");
  if (intent === "sameAs") {
    const to = text("to");
    const result = await timesheet.sameAs(
      { workerId, from: text("from"), to },
      now,
    );
    if (result.ok) return { ok: true, date: to } satisfies SaveDayFormResult;
    return data(
      {
        ok: false,
        date: to,
        failure: result.failure,
        error: sameAsMessages[result.failure],
      } satisfies SaveDayFormResult,
      { status: 400 },
    );
  }
  if (intent === "copyLastWeek") {
    const result = await timesheet.copyLastWeek(
      { workerId, monday: text("monday"), today: text("today") },
      now,
    );
    if (result.ok) {
      return {
        ok: true,
        filled: result.value.filled,
      } satisfies CopyLastWeekFormResult;
    }
    return data(
      {
        ok: false,
        error: saveDayMessages[result.failure],
      } satisfies CopyLastWeekFormResult,
      { status: 400 },
    );
  }
  if (intent !== "") throw data(null, { status: 400 });
  const date = text("date");
  const version = Number(text("version"));
  const starts = form.getAll("start");
  const ends = form.getAll("end");
  if (
    !Number.isInteger(version) ||
    version < 0 ||
    starts.length !== ends.length
  ) {
    throw data(null, { status: 400 });
  }
  const stretches: Stretch[] = starts.flatMap((start, i) => {
    const end = ends[i];
    if (typeof start !== "string" || typeof end !== "string") return [];
    return start === "" && end === "" ? [] : [{ start, end }];
  });
  const result = await timesheet.saveDay(
    {
      workerId,
      date,
      stretches,
      notWorked: text("notWorked") === "true",
      version,
      reason: text("reason"),
    },
    now,
  );
  if (result.ok) return { ok: true, date } satisfies SaveDayFormResult;
  return data(
    {
      ok: false,
      date,
      failure: result.failure,
      error: saveDayMessages[result.failure],
    } satisfies SaveDayFormResult,
    { status: 400 },
  );
}

/**
 * Saves what the Week sheet on Team's Timesheet tab sends for the Worker
 * with `workerId`, as `saveDayAction` does, once the User is asked
 * `can_decide_time` on them afresh, with `HIGHER_CONSISTENCY` (ADR 0071):
 * Not permitted without it, and on the User's own Worker, whatever FGA
 * answers, as nobody keeps their own Timesheet as an Approver.
 */
export async function approverSaveDayAction(
  request: Request,
  context: Readonly<RouterContextProvider>,
  workerId: string,
) {
  const [decides, { myTime }] = await Promise.all([
    askFga(context, (asker) =>
      asker.check(`worker:${workerId}`, "can_decide_time", { mutation: true }),
    ),
    sectionsOf(context),
  ]);
  if (!decides || myTime === workerId) notPermitted();
  return saveDayAction(request, context, workerId);
}
