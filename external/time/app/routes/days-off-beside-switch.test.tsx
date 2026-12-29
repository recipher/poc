import { pickDate } from "@poc/ui/testing";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { makeCarryOvers } from "../data/carry-overs.server";
import type { DayCount } from "../lib/day-counts";
import { noCarryOver, type TypeSettings } from "../lib/policies";
import { pagesOf } from "../test/occasion-pages";
import { renderAt } from "../test/render";
import { chooseOption } from "../test/select";
import { toolFixtures } from "../test/tool-fixtures";

// The days off beside leave that starts in a Leave year closed before its
// Type switched into or out of calendar days, and ends in one open since
// (ADR 0119): Monday 28 December 2026 to Friday 8 January 2027. Each case
// takes its own Type and Worker.

const team = await toolFixtures();
const today = "2027-03-15";
const { asOwner, asApprover } = pagesOf(team, today);
const { id: base } = await team.policies.defaultPolicy();
await team.policies.setLeaveYear(base, { day: 1, month: 1 });

const perYear = (
  unit: "days" | "calendarDays",
  dayCount?: DayCount,
): TypeSettings => ({
  approval: true,
  backdating: "unlimited",
  counting: {
    per: "leaveYear",
    unit,
    ...(dayCount && { dayCount }),
    allowance: 30,
    carryOver: noCarryOver,
  },
});
const butSundays: DayCount = { days: "exceptHolidaysAndRestDay", restDay: 7 };

/** A Type that counted by `was` until 2026 closed, and by `is` since, and a Worker. */
async function switched(name: string, was: TypeSettings, is: TypeSettings) {
  const type = await team.policies.addType({ name, family: "leave" });
  if (!type.ok) throw new Error(`${name} was refused`);
  const { id: typeId } = type.value;
  const set = async (to: TypeSettings, on: string) => {
    const result = await team.policies.setPolicyType(base, typeId, to, on);
    if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
  };
  await set(was, "2026-06-15");
  const worker = await team.aWorker();
  await makeCarryOvers(team.db, "2027-01-05");
  await set(is, today);
  return { typeId, worker };
}

afterEach(cleanup);

describe("days off beside leave that crosses a switch", () => {
  it.each([
    {
      way: "into calendar days",
      was: perYear("days"),
      is: perYear("calendarDays"),
      crossing: "Sat 9 Jan and Sun 10 Jan just after it.",
      // From Monday 4 January, all in the year open since.
      after:
        "Sat 2 Jan and Sun 3 Jan just before it, Sat 9 Jan and Sun 10 Jan just after it.",
    },
    {
      way: "out of calendar days",
      was: perYear("calendarDays"),
      is: perYear("days"),
      crossing: "Sat 26 Dec and Sun 27 Dec just before it.",
      after: undefined,
    },
    {
      way: "to another Day count",
      was: perYear("calendarDays"),
      is: perYear("calendarDays", butSundays),
      crossing:
        "Sat 26 Dec and Sun 27 Dec just before it, Sat 9 Jan just after it.",
      after: "Sat 2 Jan just before it, Sat 9 Jan just after it.",
    },
  ])(
    "are judged at each end by its own date, $way",
    async ({ way, was, is, crossing, after }) => {
      const name = `Leave ${way}`;
      const { typeId, worker } = await switched(name, was, is);
      const notes = (of: ReturnType<typeof within>) =>
        of
          .queryAllByText(/^Stops short/)
          .map((note: HTMLElement) => note.textContent);
      const stops = (who: "you" | "they", days: string | undefined) =>
        days === undefined
          ? []
          : [`Stops short of days ${who} don’t work: ${days}`];

      // As they ask for it.
      renderAt("/my-time-off/2027", team.time, asOwner(worker));
      fireEvent.click(
        await screen.findByRole("button", { name: "Request time off" }),
      );
      const form = within(
        await screen.findByRole("form", { name: "Time off" }),
      );
      await chooseOption(form, "Type", new RegExp(`^${name}`));
      await pickDate(form.getByLabelText("First day"), "2026-12-28");
      await pickDate(form.getByLabelText("Last day"), "2027-01-08");
      expect(notes(form)).toEqual(stops("you", crossing));
      cleanup();

      // On the request opened, and as they change its dates.
      const { id } = await team.added(
        worker,
        { typeId, firstDay: "2026-12-28", lastDay: "2027-01-08" },
        today,
      );
      renderAt(`/my-time-off/2026?timeoff=${id}`, team.time, asOwner(worker));
      const opened = within(
        await screen.findByRole("region", { name: "Opened time off" }),
      );
      expect(notes(opened)).toEqual(stops("you", crossing));
      fireEvent.click(opened.getByRole("button", { name: "Change dates" }));
      const change = within(opened.getByRole("form", { name: "Change dates" }));
      expect(notes(change)).toEqual(stops("you", crossing));
      await pickDate(change.getByLabelText("First day"), "2027-01-04");
      expect(notes(change)).toEqual(stops("you", after));
      cleanup();

      // On the Approver's card.
      renderAt(`/team/${worker.id}/2027`, team.time, asApprover(worker));
      const card = within(
        await screen.findByRole("region", { name: "To decide" }),
      );
      expect(notes(card)).toEqual(stops("they", crossing));
    },
  );
});
