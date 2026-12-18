import { defineTool, listSize, ToolRefusal } from "@poc/tools";
import { z } from "zod";

import { addDays, partsOf, weekdayShortText } from "../lib/days.ts";
import {
  heldOn,
  outsideEmployment,
  type StandingState,
  standingStates,
} from "../lib/time-off.ts";
import { dayOf, workingCalendarOf } from "../lib/working-days.ts";
import type { TimeToolContext } from "./context.server.ts";
import {
  daysAsked,
  inOrderAndFew,
  todayAsked,
  todayOf,
  todayRule,
} from "./dates.ts";
import { pageAsked } from "./lists.ts";
import { noWorkerOfTheirOwn, ownWorkerOf } from "./own-worker.ts";

/** What a day is for the User, the first that fcalendarDay. */
const kinds = [
  "working_day",
  "off",
  "holiday",
  "closure",
  "not_working_day",
] as const;

/** A figure for each of the `kinds`, from `of`. */
const countsOf = <Count>(of: (kind: (typeof kinds)[number]) => Count) =>
  Object.fromEntries(kinds.map((kind) => [kind, of(kind)])) as Record<
    (typeof kinds)[number],
    Count
  >;

/**
 * Each day between two dates as the User's own calendar in My time off
 * shows it: by their Working days (`dayOf`, over the Copies the page reads)
 * and the Standing Time off holding it (`heldOn`), for the Worker the page
 * would show them (`ownWorkerOf`). The Holidays' names are Holidays' data.
 * It gives nothing of their Working pattern but which days it works.
 */
export const getMyWorkingDays = defineTool({
  name: "get_my_working_days",
  description: [
    "Each day from one date to another, for the User themself: a Working day, a day they're already off, a Holiday, a Closure of their Legal Entity, or a day they don't work.",
    "Use it for which days they work, and for which days a request for Leave would use: only a `working_day` is free to ask for.",
    `\`counts\` covers every day asked about. \`days\` holds at most ${listSize} a page, in order: ask for the next \`page\` for the rest.`,
    "A day's `kind` is `off` when it's a Working day their own Time off holds all of. A day's `timeOff` is that Time off, whatever its `kind`, each with the `part` it holds: a `working_day` may have half of it held.",
    todayRule,
    "It refuses a User who has no Worker of their own.",
  ].join(" "),
  kind: "reads",
  carriesHolidays: true,
  input: inOrderAndFew(
    z.object({
      ...daysAsked,
      page: pageAsked("days"),
      today: todayAsked,
    }),
  ),
  output: z.object({
    total: z.number(),
    page: z.number(),
    pages: z.number(),
    counts: z.object(countsOf(() => z.number())),
    days: z.array(
      z.object({
        date: z.string(),
        label: z.string().describe("The date with its weekday."),
        kind: z
          .enum(kinds)
          .describe(
            "`off`: a Working day their Time off holds all of. `working_day`: one it doesn't, though it may hold half (see `timeOff`).",
          ),
        name: z
          .string()
          .optional()
          .describe("The Holiday's name, or the Closure's if it has one."),
        workedHoliday: z
          .string()
          .optional()
          .describe("A Holiday their Legal Entity works: a Working day."),
        floatingHoliday: z
          .string()
          .optional()
          .describe("A Holiday that floats for them: a Working day."),
        outsideEmployment: z
          .enum(["beforeStartDate", "afterLeavingDate"])
          .optional()
          .describe("Outside their employment: no Time off may be asked for."),
        timeOff: z
          .array(
            z.object({
              type: z.string(),
              state: z.enum(standingStates),
              part: z.enum(["day", "morning", "afternoon"]),
            }),
          )
          .optional(),
      }),
    ),
  }),
  async run(
    { from, to, page: asked = 1, today: theirs },
    context: TimeToolContext,
  ) {
    const today = todayOf(theirs, context.today);
    if (today instanceof ToolRefusal) return today;
    const own = await ownWorkerOf(context);
    if (own instanceof ToolRefusal) return own;
    const { worker } = own;
    const years: number[] = [];
    for (let year = partsOf(from).year; year <= partsOf(to).year; year++) {
      years.push(year);
    }
    const [input, standing] = await Promise.all([
      context.time.workingCalendarInput(worker.id, years),
      context.timeOff.standingTimeOff(worker.id, from, to),
    ]);
    if (!input) return noWorkerOfTheirOwn();
    const calendar = workingCalendarOf(input);

    const dates: string[] = [];
    for (let day = from; day <= to; day = addDays(day, 1)) dates.push(day);
    const days = dates.map((day) => {
      const calendarDay = dayOf(calendar, day);
      const held = heldOn(standing, day, today);
      const parts =
        held.morning && held.morning === held.afternoon
          ? [{ piece: held.morning, part: "day" as const }]
          : [
              held.morning && {
                piece: held.morning,
                part: "morning" as const,
              },
              held.afternoon && {
                piece: held.afternoon,
                part: "afternoon" as const,
              },
            ].filter((part) => part !== undefined);
      const outside = outsideEmployment(
        { firstDay: day, lastDay: day },
        worker,
      );
      return {
        date: day,
        label: weekdayShortText(day),
        kind:
          calendarDay.kind === "weekend"
            ? ("not_working_day" as const)
            : calendarDay.kind === "working"
              ? held.morning && held.afternoon
                ? ("off" as const)
                : ("working_day" as const)
              : calendarDay.kind,
        ...(calendarDay.kind === "working"
          ? {
              workedHoliday: calendarDay.workedHoliday,
              floatingHoliday: calendarDay.floatingHoliday,
            }
          : calendarDay.kind === "weekend"
            ? {}
            : { name: calendarDay.name ?? undefined }),
        ...(outside && { outsideEmployment: outside.problem }),
        ...(parts.length > 0 && {
          timeOff: parts.map(({ piece, part }) => ({
            type: piece.typeName,
            // `standingTimeOff` reads only what's Standing.
            state: piece.state as StandingState,
            part,
          })),
        }),
      };
    });

    const pages = Math.max(1, Math.ceil(days.length / listSize));
    const page = Math.min(asked, pages);
    return {
      total: days.length,
      page,
      pages,
      counts: countsOf(
        (kind) => days.filter((day) => day.kind === kind).length,
      ),
      days: days.slice((page - 1) * listSize, page * listSize),
    };
  },
});
