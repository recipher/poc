/**
 * PROTOTYPE (#802), throwaway: made-up Types and Policies, in memory, with
 * the per-Arrival settings #794 fixed and the Protected days rule #795 did.
 */
import { useState } from "react";

export type Unit = "weeks" | "days";
export type Span = { n: number; of: "weeks" | "months" | "years" };
export interface ArrivalRule {
  unit: Unit;
  /** null: no limit but the Window. */
  allowance: number | null;
  /** For two or more children; null: the same. */
  several: number | null;
  /** Weeks before the Arrival's date; 0: the date itself. */
  opens: number;
  closes: Span;
  /** null: any number. */
  blocks: number | null;
}
export interface Protect {
  typeId: string;
  /** null: never expires. */
  months: number | null;
}
export interface YearRule {
  allowance: number;
  cap: number | null;
  months: number | null;
  deficit: boolean;
  protectedBy: Protect[];
}
export type Counts = "no" | "year" | "arrival";
export interface Settings {
  approval: boolean;
  backdating: "none" | "unlimited";
  counts: Counts;
  year: YearRule;
  arrival: ArrivalRule;
}
export type LayerKey = "default" | "uk" | "acme";
export interface Layer {
  key: LayerKey;
  name: string;
}
export const layers: Layer[] = [
  { key: "default", name: "Default" },
  { key: "uk", name: "United Kingdom" },
  { key: "acme", name: "Acme in United Kingdom" },
];
export const types = [
  { id: "annual", name: "Annual leave", family: "Leave" },
  { id: "childcare", name: "Childcare leave", family: "Leave" },
  { id: "maternity", name: "Maternity leave", family: "Leave" },
  { id: "parental", name: "Parental leave", family: "Leave" },
  { id: "paternity", name: "Paternity leave", family: "Leave" },
  { id: "sickness", name: "Sickness", family: "Absence" },
];
export type FakeType = (typeof types)[number];
export const typeName = (id: string) =>
  types.find((type) => type.id === id)?.name ?? id;

const year: YearRule = {
  allowance: 20,
  cap: null,
  months: null,
  deficit: false,
  protectedBy: [],
};
const arrival: ArrivalRule = {
  unit: "weeks",
  allowance: 12,
  several: null,
  opens: 0,
  closes: { n: 1, of: "years" },
  blocks: null,
};
const leave: Settings = {
  approval: true,
  backdating: "none",
  counts: "no",
  year,
  arrival,
};
export const fresh = leave;
const per = (rule: Partial<ArrivalRule>): Settings => ({
  ...leave,
  counts: "arrival",
  arrival: { ...arrival, ...rule },
});
export type Book = Record<LayerKey, Record<string, Settings>>;
const seed: Book = {
  default: {
    annual: { ...leave, counts: "year" },
    maternity: leave,
    paternity: leave,
    parental: leave,
    sickness: { ...leave, approval: false, backdating: "unlimited" },
  },
  uk: {
    annual: {
      ...leave,
      counts: "year",
      year: {
        allowance: 20,
        cap: 5,
        months: 3,
        deficit: true,
        protectedBy: [
          { typeId: "maternity", months: 12 },
          { typeId: "parental", months: 12 },
          { typeId: "sickness", months: 18 },
        ],
      },
    },
    maternity: per({ allowance: 52, opens: 11, blocks: 1 }),
    paternity: per({ allowance: 2, closes: { n: 52, of: "weeks" }, blocks: 2 }),
    parental: per({ allowance: 18, closes: { n: 18, of: "years" } }),
    childcare: per({
      allowance: null,
      closes: { n: 3, of: "years" },
      blocks: 3,
    }),
  },
  acme: {
    paternity: per({ allowance: 1, closes: { n: 8, of: "weeks" }, blocks: 1 }),
    parental: per({
      unit: "days",
      allowance: 60,
      several: 90,
      closes: { n: 5, of: "years" },
    }),
  },
};

export function useBook() {
  const [book, setBook] = useState(seed);
  const set = (layer: LayerKey, typeId: string, entry: Settings | undefined) =>
    setBook((was) => {
      const entries = { ...was[layer] };
      if (entry) entries[typeId] = entry;
      else delete entries[typeId];
      return { ...was, [layer]: entries };
    });
  return { book, set };
}
export interface VariantProps {
  book: Book;
  set: ReturnType<typeof useBook>["set"];
  /** The layers shown, the Policy itself last. */
  stack: Layer[];
}
export function resolve(book: Book, stack: Layer[], typeId: string) {
  for (const layer of [...stack].reverse()) {
    const settings = book[layer.key][typeId];
    if (settings) return { settings, from: layer };
  }
  return undefined;
}

const plural = (n: number, unit: string) =>
  `${n} ${n === 1 ? unit.replace(/s$/, "") : unit}`;
export const spanText = ({ n, of }: Span) => plural(n, of);
export const amountText = (rule: ArrivalRule) =>
  rule.allowance === null
    ? "No limit but the Window"
    : `${plural(rule.allowance, rule.unit)} an Arrival${
        rule.several === null
          ? ""
          : `, ${rule.several} for two or more children`
      }`;
export const opensText = (rule: ArrivalRule) =>
  rule.opens === 0 ? "the day" : `${plural(rule.opens, "weeks")} before`;
export const windowText = (rule: ArrivalRule) =>
  `From ${opensText(rule)} to ${spanText(rule.closes)} after`;
export const blocksText = ({ blocks }: ArrivalRule) =>
  blocks === null
    ? "any number of Blocks"
    : `up to ${plural(blocks, "Blocks")}`;
export const approvalText = (settings: Settings) =>
  `${settings.approval ? "Approval in advance" : "No approval"} · ${
    settings.backdating === "none" ? "no backdating" : "backdated without limit"
  }`;
export const forText = (months: number | null) =>
  months === null ? "for good" : `for ${plural(months, "months")}`;
export const carryText = ({ cap, months, deficit }: YearRule) =>
  `${
    cap === null
      ? "Nothing carries over"
      : `Up to ${plural(cap, "days")} carry over${months === null ? "" : `, ${forText(months)}`}`
  }${deficit ? " · a deficit carries" : ""}`;
export const protectedText = (rules: Protect[]) =>
  rules
    .map(({ typeId, months }) => `${typeName(typeId)} ${forText(months)}`)
    .join(", ");
export const headline = (settings: Settings) =>
  settings.counts === "no"
    ? "Doesn’t count"
    : settings.counts === "year"
      ? `${plural(settings.year.allowance, "days")} a year`
      : amountText(settings.arrival);

const spanDays = ({ n, of }: Span) =>
  n * { weeks: 7, months: 30.44, years: 365.25 }[of];
export const ruleDays = {
  before: (r: ArrivalRule) => r.opens * 7,
  after: (r: ArrivalRule) => spanDays(r.closes),
};

/** Where `rule` gives less than `above`, in words: a note, never a refusal. */
export function lessThan(rule: ArrivalRule, above: ArrivalRule) {
  const less: string[] = [];
  if (rule.unit !== above.unit) {
    less.push(
      `counts in ${rule.unit}, not ${above.unit}, so Time can’t compare the Allowances`,
    );
  } else if (
    rule.allowance !== null &&
    (above.allowance === null || rule.allowance < above.allowance)
  ) {
    less.push(
      `${plural(rule.allowance, rule.unit)}, not ${above.allowance === null ? "unlimited" : above.allowance}`,
    );
  }
  if (rule.opens < above.opens) {
    less.push(`opens ${opensText(rule)}, not ${opensText(above)}`);
  }
  if (spanDays(rule.closes) < spanDays(above.closes) - 2) {
    less.push(
      `closes ${spanText(rule.closes)} after, not ${spanText(above.closes)}`,
    );
  }
  if (
    rule.blocks !== null &&
    (above.blocks === null || rule.blocks < above.blocks)
  ) {
    less.push(`${blocksText(rule)}, not ${blocksText(above)}`);
  }
  return less;
}

const dateText = (date: Date) =>
  date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
/** What the Window comes to for a child due 10 March 2027. */
export function exampleText(rule: ArrivalRule) {
  const from = new Date(Date.UTC(2027, 2, 10 - rule.opens * 7));
  const { n, of } = rule.closes;
  const to = new Date(
    Date.UTC(
      2027 + (of === "years" ? n : 0),
      2 + (of === "months" ? n : 0),
      10 + (of === "weeks" ? n * 7 : 0) - 1,
    ),
  );
  return `For a child due 10 Mar 2027, leave may be taken from ${dateText(from)} to ${dateText(to)}.`;
}
