import { defineTool, listSize, ToolRefusal } from "@poc/tools";
import { z } from "zod";

import {
  addDays,
  dayNumber,
  isIsoDate,
  partsOf,
  weekdayShortText,
} from "../lib/days.ts";
import { heldOn, outsideEmployment, standingStates } from "../lib/time-off.ts";
import { dayOf, workingCalendarOf } from "../lib/working-days.ts";
import type { TimeToolContext } from "./context.server.ts";
import { noWorkerOfTheirOwn, ownWorkerOf } from "./own-worker.ts";

/** The most days one call may ask about: a year of them. */
const mostDays = 366;

/** What a day is for the User, the first that fits. */
const kinds = [
  "working_day",
  "off",
  "holiday",
  "closure",
  "not_working_day",
] as const;

const date = (what: string) =>
  z.string().refine(isIsoDate, "Not a YYYY-MM-DD date.").describe(what);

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
    "It refuses a User who has no Worker of their own.",
  ].join(" "),
  kind: "reads",
  carriesHolidays: true,
  input: z
    .object({
      from: date("The first day, as YYYY-MM-DD."),
      to: date(`The last day, as YYYY-MM-DD: at most ${mostDays} days in all.`),
      page: z
        .number()
        .int()
        .min(1)
        .optional()
        .describe("The page of days, from 1."),
    })
    .refine(({ from, to }) => from <= to, "`to` is before `from`.")
    .refine(
      ({ from, to }) => dayNumber(to) - dayNumber(from) < mostDays,
      `That's more than ${mostDays} days: ask for fewer.`,
    ),
  output: z.object({
    total: z.number(),
    page: z.number(),
    pages: z.number(),
    counts: z.object({
      working_day: z.number(),
      off: z.number(),
      holiday: z.number(),
      closure: z.number(),
      not_working_day: z.number(),
    }),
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
  async run({ from, to, page: asked = 1 }, context: TimeToolContext) {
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
      const its = dayOf(calendar, day);
      const held = heldOn(standing, day, context.today);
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
          its.kind === "weekend"
            ? ("not_working_day" as const)
            : its.kind === "working"
              ? held.morning && held.afternoon
                ? ("off" as const)
                : ("working_day" as const)
              : its.kind,
        ...(its.kind === "working"
          ? {
              workedHoliday: its.workedHoliday,
              floatingHoliday: its.floatingHoliday,
            }
          : its.kind === "weekend"
            ? {}
            : { name: its.name ?? undefined }),
        ...(outside && { outsideEmployment: outside.problem }),
        ...(parts.length > 0 && {
          timeOff: parts.map(({ piece, part }) => ({
            type: piece.typeName,
            state: piece.state,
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
      counts: Object.fromEntries(
        kinds.map((kind) => [
          kind,
          days.filter((day) => day.kind === kind).length,
        ]),
      ) as Record<(typeof kinds)[number], number>,
      days: days.slice((page - 1) * listSize, page * listSize),
    };
  },
});
