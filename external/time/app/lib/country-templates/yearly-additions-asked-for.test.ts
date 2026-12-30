// @vitest-environment node
import { describe, expect, it } from "vitest";

import { countryTemplates, regionTemplates } from "./index.ts";
import {
  type CountryTemplate,
  templateCode,
  type TemplateTypeKey,
  templateTypes,
} from "./template.ts";

// An extra amount the law gives a Worker every Leave year is a Yearly
// addition, made once (ADR 0124). An Adjustment counts in one Leave year, so
// a note asks for one only where a Yearly addition can't do it.

/**
 * The notes that ask for an Adjustment for something that comes back or
 * lasts, by how each starts, with why a Yearly addition can't do it.
 */
const staysAnAdjustment: Record<string, Record<string, string>> = {
  AU: {
    "Is a casual:": "takes days away",
    "Works shifts of different lengths:": "goes by the hours in each year",
  },
  CN: { "Works in a province": "is for an Arrival or an Occasion" },
  CO: { "Works with X-rays": "comes six months into each year" },
  CZ: { "Works more than their weekly hours": "goes by the year’s hours" },
  DO: { "Works Sundays": "goes by the Sundays in each leave" },
  FR: { "Has children to support": "goes by what the year earned" },
  JP: {
    "Works 30 hours a week or more": "undoes the pro-rating it would have",
  },
  LU: { "Works more than five days a week:": "goes by the weeks taken off" },
  GB: { "Works part of the week": "goes by the year’s Holidays" },
  HN: { "Works full-time hours in fewer": "undoes the pro-rating" },
  IE: { "Works irregular hours": "goes by the hours in each year" },
  MT: {
    "Works a five-day week of other than": "goes by each year’s 216 hours",
  },
  NA: { "Took Sickness earlier": "takes days away" },
  PK: { "Works in a shop": "goes by what’s left unused" },
  TZ: { "Took Sickness, or leave": "takes days away" },
  VE: { "Works in continuous shifts": "goes by the weeks worked" },
  ZA: { "Took Sickness earlier": "takes days away" },
  "CA-NL": { "Is ill or injured through a crime": "is one amount in all" },
  "CA-QC": { "Is ill or injured through a crime": "is one amount in all" },
  "US-WA": { "Works over 2,080 hours": "goes by the year’s hours" },
};

const templates = [...countryTemplates, ...regionTemplates].map(
  (one) => [templateCode(one), one] as const,
);

const sentencesOf = (note: string) => note.split(/(?<=\.) /);

/** How a note starts that's about something true of a Worker year after year. */
const lasting =
  /^(Works|Does|Teaches|Is (a casual|a mother of|a watchman|a caretaker|covered|office staff|over|under|\d)|Has (a [^:]*disability|children|one or two|two or more children|three or more children under|lost half))\b/;

const forAnArrivalOrACase =
  /\b(Maternity|Paternity|Bereavement|Marriage) leave|\b(babies|birth)\b/i;

const asksEveryYear = (note: string) =>
  sentencesOf(note).some(
    (sentence) =>
      sentence.includes("Adjustment") &&
      /\b(each|every)( new)? Leave year\b/.test(sentence),
  ) ||
  (note.includes("Adjustment") &&
    !note.includes("Yearly addition") &&
    lasting.test(note) &&
    !forAnArrivalOrACase.test(note));

/** Whether `note` asks for a Yearly addition that part-timers get less of. */
const isCutDown = ({ setup }: CountryTemplate, note: string) => {
  // Annual leave's, unless it names Sickness alone.
  const key =
    note.includes(templateTypes.sickness.name) &&
    !note.includes(templateTypes.annual.name)
      ? "sickness"
      : "annual";
  const entry = setup.entries[key];
  return (
    note.includes("Yearly addition") &&
    entry !== "none" &&
    entry.counting.per === "leaveYear" &&
    entry.counting.proRate === true
  );
};

/**
 * What a note may ask for every Leave year beside a Yearly addition that's cut
 * down for part-timers: what that takes changes with their Working pattern.
 */
const makesUpTheRest =
  / Where [^.:]+, make up the rest with an Adjustment each Leave year\.$/;

const withoutMakingUp = (template: CountryTemplate) => (note: string) =>
  isCutDown(template, note) ? note.replace(makesUpTheRest, "") : note;

const notesOf = ({ cannotHold, forEachWorker }: CountryTemplate) => [
  ...cannotHold,
  ...forEachWorker,
];

const asksForAYearlyAddition = (template: CountryTemplate) =>
  template.forEachWorker.filter((note) => note.includes("Yearly addition"));

describe("a template's notes", () => {
  it.each(templates)(
    "%s: ask for an Adjustment only where a Yearly addition can't do it",
    (code, template) => {
      const known = Object.keys(staysAnAdjustment[code] ?? {});
      const isKnown = (note: string) =>
        known.some((start) => note.startsWith(start));

      const asked = notesOf(template)
        .map(withoutMakingUp(template))
        .filter(asksEveryYear);

      expect(asked.filter((note) => !isKnown(note))).toEqual([]);
      // None listed that no longer asks.
      expect(asked.filter(isKnown)).toHaveLength(known.length);
    },
  );

  it.each(templates)(
    "%s: say what a Yearly addition comes to for part-timers, where it's cut down for them",
    (_, template) => {
      const unsaid = asksForAYearlyAddition(template).filter(
        (note) =>
          isCutDown(template, note) &&
          !note.includes("for part-timers as it does the Allowance") &&
          // Nobody part-time does.
          !note.startsWith("Works more than five days a week:"),
      );
      expect(unsaid).toEqual([]);
    },
  );

  it.each(templates)(
    "%s: ask for a Yearly addition only to a Type counted per Leave year",
    (_, template) => {
      const perLeaveYear = (key: TemplateTypeKey) => {
        const entry = template.setup.entries[key];
        return entry !== "none" && entry.counting.per === "leaveYear";
      };
      for (const note of asksForAYearlyAddition(template)) {
        const named = (["annual", "sickness"] as const).filter((key) =>
          note.includes(templateTypes[key].name),
        );
        expect(
          named.filter((key) => !perLeaveYear(key)),
          note,
        ).toEqual([]);
      }
    },
  );

  it.each(templates)(
    "%s: say until when, where a Yearly addition is for an age",
    (_, template) => {
      for (const note of asksForAYearlyAddition(template)) {
        const [who = ""] = note.split(":");
        for (const [, age] of who.matchAll(/\bunder (\d+)(?! years)\b/g)) {
          expect(note).toMatch(
            new RegExp(
              `Leave year.*\\b(turns? ${age}|under ${age}|, or ${age})\\b`,
            ),
          );
        }
      }
    },
  );
});
