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

export type SaveDayFormResult =
  | { ok: true; date: string }
  | {
      ok: false;
      date: string;
      failure: SaveDayRefusal | "recorded" | "nothingToCopy";
      error: string;
    };

export type CopyLastWeekFormResult =
  { ok: true; filled: string[] } | { ok: false; error: string };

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
