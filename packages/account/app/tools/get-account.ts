import { defineTool, listSize, notFound } from "@poc/tools";
import { countries } from "@poc/ui/lib/countries";
import { z } from "zod";

import { accountRoles, accountStatuses, plans } from "../../db/values.ts";
import { takenOn } from "../data/account-days.server.ts";
import { accountLink } from "./account-link.ts";
import type { AccountToolContext } from "./context.server.ts";

/**
 * A list inside the result: its first `listSize` items, and how many it
 * holds in all.
 */
const listOf = <Item extends z.ZodType>(item: Item) =>
  z.object({ total: z.number(), items: z.array(item) });

const listed = <Item>(all: readonly Item[]) => ({
  total: all.length,
  items: all.slice(0, listSize),
});

/**
 * One Account as its page shows it to a User who may view it: its profile,
 * its Account members tab, and the Closures and Worked Holidays of one year
 * of its Holidays tab, by the tabs' own data functions. The Worked
 * Holidays, and the Holiday each one works, are Holidays' data.
 */
export const getAccount = defineTool({
  name: "get_account",
  description: [
    "Returns one Account by its id: its Owner's email, Country, Region, plan, status, seats, when it became a customer, its Account members with their Account roles, and its Closures and Worked Holidays in one year, with a link to its page.",
    "A Closure is a date the Account doesn't work. A Worked Holiday is a date it works though it's a Holiday.",
    `Each list holds at most ${listSize} items: its \`total\` is the exact number there are.`,
    "Takes an id, never a name: find the id with find_accounts first.",
  ].join(" "),
  kind: "reads",
  carriesHolidays: true,
  input: z.object({
    id: z.string().trim().min(1).max(64).describe("The Account's id."),
    year: z
      .number()
      .int()
      .min(1900)
      .max(2200)
      .optional()
      .describe(
        "The year whose Closures and Worked Holidays to return. Left out, the current year.",
      ),
  }),
  output: z.object({
    id: z.string(),
    name: z.string(),
    country: z.enum(countries),
    region: z.string().nullable(),
    plan: z.enum(plans),
    status: z.enum(accountStatuses),
    ownerEmail: z.string(),
    customerSince: z.string(),
    seats: z.number(),
    archived: z.boolean(),
    link: z.string(),
    members: listOf(
      z.object({ email: z.string(), roles: z.array(z.enum(accountRoles)) }),
    ),
    year: z
      .number()
      .describe("The year the Closures and Worked Holidays are of."),
    closures: listOf(
      z.object({ date: z.string(), name: z.string().nullable() }),
    ),
    workedHolidays: listOf(
      z.object({
        date: z.string(),
        holiday: z
          .string()
          .nullable()
          .describe(
            "The Holiday worked, or null if no Holiday is on the date.",
          ),
      }),
    ),
  }),
  async run(
    { id, year = new Date().getUTCFullYear() },
    { accounts, asker }: AccountToolContext,
  ) {
    if (!(await asker.check(`account:${id}`, "can_view"))) {
      return notFound("Account");
    }
    const [account, members, holidays] = await Promise.all([
      accounts.findAccount(id),
      accounts.listMembers(id),
      accounts.findAccountHolidays(id, year),
    ]);
    if (!account || !holidays) return notFound("Account");
    return {
      ...account,
      link: accountLink(id),
      members: listed(members),
      year,
      closures: listed(
        holidays.days.flatMap((day) =>
          day.kind === "closure" ? [{ date: day.date, name: day.name }] : [],
        ),
      ),
      workedHolidays: listed(
        holidays.days
          .flatMap((day): { date: string; holiday: string | null }[] =>
            day.kind === "workedHoliday"
              ? [{ date: day.date, holiday: null }]
              : day.kind === "holiday" && day.worked
                ? [{ date: takenOn(day), holiday: day.name }]
                : [],
          )
          // The tab's rows are by each Holiday's date, not the day it's taken.
          .sort((a, b) => a.date.localeCompare(b.date)),
      ),
    };
  },
});
