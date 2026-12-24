/** PROTOTYPE, throwaway: made-up Policies, in memory, and the sums behind the previews. */
import { useState } from "react";

export type LeaveYear =
  | { kind: "fixed"; day: number; month: number }
  | { kind: "start"; months: number };
export interface Step {
  /** Length of service, in whole months. */
  months: number;
  amount: number;
}
export interface Waiting {
  months: number;
  variant: "nothingUntilEnd" | "creditedAtEnd";
}
export interface Leave {
  unit: "days" | "hours";
  allowance: number;
  steps: Step[];
  countsFrom: "reached" | "next";
  waiting?: Waiting;
}
export interface Layer {
  key: string;
  name: string;
  workers: number;
  leaveYear?: LeaveYear;
  leave?: Leave;
}
export interface World {
  key: string;
  label: string;
  /** The Start date the previews begin from. */
  start: string;
  layers: [Layer, Layer, Layer];
}

const plain = (allowance: number): Leave => ({
  unit: "days",
  allowance,
  steps: [],
  countsFrom: "reached",
});
const standard: Layer = {
  key: "default",
  name: "Default",
  workers: 412,
  leaveYear: { kind: "fixed", day: 1, month: 1 },
  leave: plain(25),
};
const run = (first: number, every: number, from: number, to: number): Step[] =>
  Array.from({ length: to - from + 1 }, (_, i) => ({
    months: first + every * i,
    amount: from + i,
  }));
const japan: Leave = {
  ...plain(10),
  steps: [
    [18, 11],
    [30, 12],
    [42, 14],
    [54, 16],
    [66, 18],
    [78, 20],
  ].map(([months, amount]) => ({ months: months!, amount: amount! })),
  waiting: { months: 6, variant: "nothingUntilEnd" },
};
export const worlds: World[] = [
  {
    key: "jp",
    label: "Japan",
    start: "2026-04-01",
    layers: [
      standard,
      {
        key: "jp",
        name: "Japan",
        workers: 38,
        leaveYear: { kind: "start", months: 6 },
        leave: japan,
      },
      {
        key: "jp-acme",
        name: "Acme in Japan",
        workers: 12,
        leave: {
          ...japan,
          allowance: 12,
          steps: [
            { months: 18, amount: 13 },
            { months: 42, amount: 15 },
            { months: 54, amount: 17 },
            { months: 78, amount: 22 },
          ],
          waiting: { months: 3, variant: "nothingUntilEnd" },
        },
      },
    ],
  },
  {
    key: "at",
    label: "Austria",
    start: "2026-09-14",
    layers: [
      standard,
      {
        key: "at",
        name: "Austria",
        workers: 21,
        leaveYear: { kind: "start", months: 0 },
        leave: { ...plain(30), steps: [{ months: 300, amount: 36 }] },
      },
      {
        key: "at-acme",
        name: "Acme in Austria",
        workers: 9,
        leaveYear: { kind: "fixed", day: 1, month: 1 },
      },
    ],
  },
  {
    key: "kr",
    label: "South Korea",
    start: "2026-03-02",
    layers: [
      standard,
      {
        key: "kr",
        name: "South Korea",
        workers: 17,
        leaveYear: { kind: "start", months: 0 },
        leave: { ...plain(15), steps: run(36, 24, 16, 25) },
      },
      { key: "kr-acme", name: "Acme in South Korea", workers: 6 },
    ],
  },
  {
    key: "gb",
    label: "UK, contractual",
    start: "2026-07-01",
    layers: [
      standard,
      {
        key: "gb",
        name: "United Kingdom",
        workers: 160,
        leave: { ...plain(25), steps: run(12, 12, 26, 30), countsFrom: "next" },
      },
      {
        key: "gb-acme",
        name: "Acme in United Kingdom",
        workers: 44,
        leave: {
          unit: "hours",
          allowance: 187.5,
          steps: [
            { months: 24, amount: 202.5 },
            { months: 60, amount: 225 },
          ],
          countsFrom: "reached",
        },
      },
    ],
  },
];

export function useWorld(world: World) {
  const [layers, setLayers] = useState<Layer[]>(world.layers);
  return {
    layers,
    set: (key: string, patch: Partial<Layer>) =>
      setLayers((was) =>
        was.map((layer) =>
          layer.key === key ? { ...layer, ...patch } : layer,
        ),
      ),
  };
}

/** The nearest of `stack` that sets `part`, and what it sets. */
export function resolve<K extends "leaveYear" | "leave">(
  stack: readonly Layer[],
  part: K,
): { value: NonNullable<Layer[K]>; from: Layer } | undefined {
  const from = [...stack].reverse().find((layer) => layer[part]);
  return from && { value: from[part] as NonNullable<Layer[K]>, from };
}

export const monthNames =
  "January February March April May June July August September October November December".split(
    " ",
  );
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
export const lengthText = (months: number) =>
  [
    months >= 12 && plural(Math.floor(months / 12), "year"),
    months % 12 > 0 && plural(months % 12, "month"),
  ]
    .filter(Boolean)
    .join(" ") || "the start";
export const amountText = (amount: number, unit: Leave["unit"]) => {
  if (unit === "days") return plural(amount, "day");
  const minutes = Math.round((amount % 1) * 60);
  return `${Math.floor(amount)}h${minutes ? ` ${minutes}m` : ""}`;
};
export const leaveYearText = (year: LeaveYear) =>
  year.kind === "fixed"
    ? `${year.day} ${monthNames[year.month - 1]}`
    : year.months === 0
      ? "Each Worker’s Start date"
      : `${plural(year.months, "month")} after each Worker’s Start date`;
export const countsFromText = (leave: Leave) =>
  leave.countsFrom === "reached"
    ? "Counts for the Leave year it’s reached in"
    : "Counts from the next Leave year";
export const waitingText = (waiting: Waiting | undefined) =>
  waiting ? `Waiting period of ${plural(waiting.months, "month")}` : "";
export const sameYear = (a: LeaveYear, b: LeaveYear) =>
  JSON.stringify(a) === JSON.stringify(b);

export const giving = (leave: Leave, months: number) =>
  leave.steps.reduce(
    (was, step) => (step.months <= months ? step.amount : was),
    leave.allowance,
  );
/** The first length of service at which `leave` gives less than `above`. */
export function firstLess(leave: Leave, above: Leave) {
  if (leave.unit !== above.unit) return undefined;
  const at = [0, ...leave.steps, ...above.steps]
    .map((step) => (typeof step === "number" ? step : step.months))
    .sort((a, b) => a - b)
    .find((months) => giving(leave, months) < giving(above, months));
  return at === undefined
    ? undefined
    : { months: at, here: giving(leave, at), there: giving(above, at) };
}
/** What's wrong with each of `steps`, by its place, and them in order. */
export function check(leave: Leave) {
  const errors: Record<number, string> = {};
  const order = leave.steps
    .map((step, index) => ({ ...step, index }))
    .sort((a, b) => a.months - b.months);
  order.forEach((step, place) => {
    const before = order[place - 1];
    if (!(step.months >= 1 && step.months <= 600))
      errors[step.index] = "1 month to 50 years";
    else if (before?.months === step.months)
      errors[step.index] =
        `There’s already a Step at ${lengthText(step.months)}`;
    else if (!(step.amount > (before?.amount ?? leave.allowance)))
      errors[step.index] =
        `More than the ${amountText(before?.amount ?? leave.allowance, leave.unit)} before it`;
  });
  return {
    errors,
    steps: order.map(({ months, amount }) => ({ months, amount })),
  };
}

const day = 86_400_000;
const parse = (date: string) => new Date(`${date}T00:00:00Z`);
export function addMonths(from: Date, months: number) {
  const first = new Date(
    Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + months, 1),
  );
  const last = new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
  ).getUTCDate();
  first.setUTCDate(Math.min(from.getUTCDate(), last));
  return first;
}
const before = (date: Date) => new Date(date.getTime() - day);
export const dateText = (date: Date) =>
  `${date.getUTCDate()} ${monthNames[date.getUTCMonth()]!.slice(0, 3)} ${date.getUTCFullYear()}`;

export interface Year {
  first: Date;
  last: Date;
  /** The Allowance of the whole year, and what this Worker has of it. */
  allowance: number;
  has: number;
  /** The Step reached within it, and when. */
  reached: { months: number; on: Date } | undefined;
}
/** A Worker's first `count` Leave years from `start`. */
export function yearsOf(
  leaveYear: LeaveYear,
  leave: Leave,
  start: string,
  count: number,
): Year[] {
  const from = parse(start);
  if (Number.isNaN(from.getTime())) return [];
  const bound = (n: number) => {
    if (leaveYear.kind === "start")
      return addMonths(
        from,
        leaveYear.months + 12 * (n - (leaveYear.months > 0 ? 1 : 0)),
      );
    const own = Date.UTC(
      from.getUTCFullYear(),
      leaveYear.month - 1,
      leaveYear.day,
    );
    return new Date(
      Date.UTC(
        from.getUTCFullYear() + n - (own > from.getTime() ? 1 : 0),
        leaveYear.month - 1,
        leaveYear.day,
      ),
    );
  };
  return Array.from({ length: count }, (_, n) => {
    const first = bound(n);
    const last = before(bound(n + 1));
    const begins = first < from ? from : first;
    const measured = leave.countsFrom === "reached" ? last : begins;
    const allowance = leave.steps.reduce(
      (was, step) =>
        addMonths(from, step.months) <= measured ? step.amount : was,
      leave.allowance,
    );
    const over = leave.waiting && addMonths(from, leave.waiting.months);
    const counted =
      over && leave.waiting!.variant === "nothingUntilEnd" && over > begins
        ? over
        : begins;
    const share = Math.max(
      0,
      Math.min(
        1,
        (last.getTime() + day - counted.getTime()) /
          (last.getTime() + day - first.getTime()),
      ),
    );
    const step = leave.steps
      .map(({ months }) => ({ months, on: addMonths(from, months) }))
      .filter(({ on }) => on >= first && on <= last)
      .at(-1);
    return {
      first,
      last,
      allowance,
      has: Math.ceil(allowance * share * 2 - 1e-9) / 2,
      reached: step,
    };
  });
}

/** The note where a Waiting period doesn't match when the Leave year starts. */
export function waitingNote(leaveYear: LeaveYear, leave: Leave) {
  if (leaveYear.kind !== "start") return undefined;
  const { months } = leaveYear;
  const { waiting } = leave;
  if (waiting === undefined)
    return months === 0
      ? undefined
      : `Annual leave has no Waiting period, so a Worker has a share of it for their first ${plural(months, "month")}, and a full Allowance after that.`;
  if (months === 0) return undefined;
  if (waiting.months !== months)
    return `Annual leave’s Waiting period is ${plural(waiting.months, "month")}, but the first full Leave year starts after ${months}. ${
      waiting.months < months
        ? "A Worker has a share of it in between."
        : `A Worker waits ${plural(waiting.months - months, "month")} into that year, and loses the share for it.`
    }`;
  return waiting.variant === "creditedAtEnd"
    ? "Annual leave is earned during its Waiting period, so a Worker gets that share on top of the full Allowance when the Leave year starts. To give only the full Allowance, choose “Nothing is earned until it ends”."
    : undefined;
}
export const movingText = (workers: number) =>
  `This moves the Leave years of ${plural(workers, "Worker")}. Leave years that have ended stay as they are. The time between the last of those and the new start gives a share of the Allowance, and anything left of it carries over.`;
