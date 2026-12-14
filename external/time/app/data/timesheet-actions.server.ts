import { data, type RouterContextProvider } from "react-router";

import {
  type SaveDayRefusal,
  saveDayMessages,
  type Stretch,
} from "../lib/timesheet";
import { nowOn, todayContext } from "../lib/today.server";
import { timesheetDataContext } from "./timesheet.server";

/** What saving a day from the Week sheet answers: the day, and why it was refused, if it was. */
export type SaveDayFormResult =
  | { ok: true; date: string }
  | { ok: false; date: string; failure: SaveDayRefusal; error: string };

/**
 * Saves the day of the Worker with `workerId`'s Timesheet that the Week
 * sheet's open row sends: its `date`, the `version` it read, a `start` and
 * `end` per Stretch (a pair left blank dropped), `notWorked`, and the
 * `reason` a Correction needs (ADR 0080). Who may
 * save the Worker's is the caller's to ask first. A form that isn't the
 * open row's is a 400 with no answer.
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
  const result = await context.get(timesheetDataContext).saveDay(
    {
      workerId,
      date,
      stretches,
      notWorked: text("notWorked") === "true",
      version,
      reason: text("reason"),
    },
    nowOn(context.get(todayContext)),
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
