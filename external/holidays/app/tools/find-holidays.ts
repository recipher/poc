import { shellPath } from "@poc/frame/shell";
import { defineTool, listSize, note, refuse } from "@poc/tools";
import { countries, countryName, isCountry } from "@poc/ui/lib/countries";
import { z } from "zod";

import { holidayPath } from "../lib/country.ts";
import { slug } from "../lib/slug.ts";
import type { HolidaysToolContext } from "./context.server.ts";

/** The most of a Holiday's Regions a result names: it counts them all. */
const regionsNamed = 5;

/** `years` as a sentence lists them: "2026", "2026 and 2027", "2025, 2026 and 2027". */
const inWords = (years: readonly number[]) =>
  new Intl.ListFormat("en-GB", { type: "conjunction" }).format(
    years.map(String),
  );

/**
 * The `note` for a search that reaches a year Holidays doesn't hold for the
 * Country, so that a year never Synced isn't read as a year without
 * Holidays, and what the User can do about it.
 */
function notHeld(country: string, held: readonly number[], viewable: boolean) {
  return [
    held.length === 0
      ? `Holidays holds no year for ${country}, so none of its Holidays are listed here.`
      : `Holidays holds only ${inWords(held)} for ${country}, so Holidays in any other year aren't listed here.`,
    "That isn't the same as there being none: say they aren't held.",
    viewable
      ? "The User can open Holidays, and Sync a year there."
      : "The User can ask an Administrator to Sync a year.",
  ].join(" ");
}

/**
 * A Country's Holidays taken from one date to another, as its year's list
 * shows them to an Administrator, for every User (ADR 0093): by the data
 * layer's own search and rules, and with less of each than its page shows.
 * A Holiday links to its page only for a User who may view Holidays, since
 * nobody else could open it.
 */
export const findHolidays = defineTool({
  name: "find_holidays",
  description: [
    "Returns a Country's Holidays taken from one date on, optionally up to another and for one Region, in the order they're taken.",
    "For the next Holiday, give today's date as `from` and take the first: it may be kept only in some Regions, so say where it applies, and give the next nationwide one too if the first isn't.",
    "A Holiday is taken on its `observed` date where it has one, and otherwise on its `date`.",
    "`nationwide` is whether the whole Country keeps it. If not, `regions` names the Regions that do, at most " +
      `${regionsNamed} of them, and \`regionCount\` is how many there are: to check one Region, ask again with \`region\`.`,
    `Returns at most ${listSize} Holidays a page: \`total\` is the exact number that match.`,
    "`yearsHeld` are the years Holidays holds for the Country. A date in any other year isn't held: say Holidays doesn't hold that year for the Country, never that there are no Holidays then. A `note` says so when the search reaches such a year.",
  ].join(" "),
  kind: "reads",
  carriesHolidays: true,
  input: z
    .object({
      country: z
        .string()
        .trim()
        .toUpperCase()
        .refine(isCountry, "Not a Country's two-letter code.")
        .describe("The Country's two-letter code, such as CO for Colombia."),
      from: z.iso
        .date()
        .describe("The first date a Holiday may be taken on, as YYYY-MM-DD."),
      to: z.iso
        .date()
        .optional()
        .describe(
          "The last date a Holiday may be taken on, as YYYY-MM-DD. Left out, every Holiday from `from` on.",
        ),
      region: z
        .string()
        .trim()
        .toUpperCase()
        .min(1)
        .max(20)
        .optional()
        .describe(
          "A Region's code, such as GB-SCT for Scotland, for the nationwide Holidays and that Region's own only.",
        ),
      page: z
        .number()
        .int()
        .min(1)
        .optional()
        .describe("The page of Holidays, from 1."),
    })
    .refine(({ from, to }) => to === undefined || to >= from, {
      path: ["to"],
      message: "`to` is before `from`.",
    }),
  output: z.object({
    note,
    country: z.enum(countries),
    yearsHeld: z
      .array(z.number())
      .describe("The years Holidays holds for the Country, oldest first."),
    total: z.number(),
    page: z.number(),
    pages: z.number(),
    holidays: z.array(
      z.object({
        name: z.string(),
        date: z.string(),
        observed: z
          .string()
          .nullable()
          .describe("The date it's taken on, where that isn't its date."),
        nationwide: z.boolean(),
        regions: z
          .array(z.string())
          .describe(
            `The Regions that keep it, by name, at most ${regionsNamed}: none for a nationwide one.`,
          ),
        regionCount: z.number().describe("How many Regions keep it."),
        link: z.string().optional(),
      }),
    ),
  }),
  async run(
    { country, from, to, region, page },
    { holidays, asker }: HolidaysToolContext,
  ) {
    const name = countryName(country);
    const found = await holidays.findHolidaysTakenAs(asker, country, {
      from,
      to,
      region,
      page,
      size: listSize,
    });
    if (!found.ok) {
      return refuse(
        found.regions.length === 0
          ? `${region} isn't a Region of ${name} that Holidays knows: it knows of no Regions there. Ask again without a Region.`
          : `${region} isn't a Region of ${name} that Holidays knows. Its Regions are: ${found.regions
              .map(({ code, name }) => `${code} (${name})`)
              .join(", ")}.`,
      );
    }
    const names = new Map(found.regions.map(({ code, name }) => [code, name]));
    return {
      note: found.reachesUnheld
        ? notHeld(name, found.yearsHeld, found.viewable)
        : undefined,
      country,
      yearsHeld: found.yearsHeld,
      total: found.total,
      page: found.page,
      pages: found.pages,
      holidays: found.holidays.map((holiday) => ({
        name: holiday.name,
        date: holiday.date,
        observed: holiday.observed,
        nationwide: holiday.regions.length === 0,
        regions: holiday.regions
          .map((code) => names.get(code) ?? code)
          .sort((a, b) => a.localeCompare(b, "en-GB"))
          .slice(0, regionsNamed),
        regionCount: holiday.regions.length,
        link: found.viewable
          ? shellPath(slug, {
              path: holidayPath(holiday),
              search: "",
              hash: "",
            })
          : undefined,
      })),
    };
  },
});
