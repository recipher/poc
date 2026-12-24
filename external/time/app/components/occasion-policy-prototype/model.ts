/**
 * PROTOTYPE, throwaway: made-up Policies in memory, and how each
 * variant words them.
 */
import { useState } from "react";

import { hoursText } from "../../lib/policies";

export type Unit = "days" | "hours" | "weeks" | "calendarDays";
export type Span = "weeks" | "months" | "years";
export interface Case {
  id: string;
  name: string;
  /** `null`: no fixed amount. */
  allowance: number | null;
  deadline: { kind: "start" | "finish"; count: number; unit: Span } | null;
  mostBlocks: number | null;
}
export interface Occasion {
  per: "occasion";
  unit: Unit;
  proRate: boolean;
  /** One unnamed amount, or a list of Cases. */
  listed: boolean;
  cases: Case[];
}
export interface Rolling {
  per: "rolling";
  unit: Unit;
  proRate: boolean;
  allowance: number;
  length: number;
  lengthUnit: "months" | "weeks";
  direction: "forward" | "backward";
}
export type Counting =
  | { per: "none" }
  | { per: "leaveYear"; allowance: number }
  | { per: "arrival" }
  | Occasion
  | Rolling;
export interface Settings {
  approval: boolean;
  backdating: "none" | "unlimited" | number;
  counting: Counting;
}
export interface Layer {
  key: string;
  name: string;
}
export interface Type {
  id: string;
  name: string;
  family: "Leave" | "Absence";
}

let made = 0;
export const newCase = (over: Partial<Case> = {}): Case => ({
  id: `c${++made}`,
  name: "",
  allowance: 1,
  deadline: null,
  mostBlocks: null,
  ...over,
});
const start4 = { kind: "start", count: 4, unit: "weeks" } as const;
const c = (
  name: string,
  allowance: number | null,
  deadline: Case["deadline"] = null,
  mostBlocks: number | null = null,
) => newCase({ name, allowance, deadline, mostBlocks });

const occasion = (unit: Unit, cases: Case[], listed = true): Occasion => ({
  per: "occasion",
  unit,
  proRate: false,
  listed,
  cases,
});
const rolling = (
  unit: Unit,
  allowance: number,
  direction: Rolling["direction"],
): Rolling => ({
  per: "rolling",
  unit,
  allowance,
  proRate: true,
  length: 12,
  lengthUnit: "months",
  direction,
});
const settings = (
  counting: Counting,
  approval = true,
  backdating: Settings["backdating"] = 7,
): Settings => ({ approval, backdating, counting });

const spain = () => [
  c("Death of a partner, parent or child", 10, start4),
  c("Death of another relative", 3, start4),
  c("Death of another relative, with travel", 5, start4),
  c("Serious illness, hospital stay or surgery of a relative", 5),
  c("Moving home", 1),
  c("Unavoidable public duty", null),
  c("Prenatal examination or adoption session", null),
  c("Can’t reach work", 4),
  c("Accompanying someone at an assisted death", 1),
];

export type Entries = Record<string, Settings>;
export interface World {
  key: string;
  name: string;
  layers: Layer[];
  types: Type[];
  entries: Record<string, Entries>;
}
const annual: Type = { id: "annual", name: "Annual leave", family: "Leave" };
const defaults: Entries = {
  annual: settings({ per: "leaveYear", allowance: 20 }, true, "none"),
};
const acme = "Acme Construction";

export const worlds: World[] = [
  {
    key: "es",
    name: "Spain",
    layers: [
      { key: "default", name: "Default" },
      { key: "es", name: "Spain" },
      { key: "acme-es", name: `${acme} in Spain` },
    ],
    types: [
      annual,
      { id: "permisos", name: "Family and personal leave", family: "Leave" },
      { id: "marriage", name: "Marriage leave", family: "Leave" },
    ],
    entries: {
      default: defaults,
      es: {
        annual: settings({ per: "leaveYear", allowance: 22 }, true, "none"),
        permisos: settings(occasion("days", spain())),
        marriage: settings(
          occasion("calendarDays", [c("", 15)], false),
          true,
          "none",
        ),
      },
      "acme-es": {
        permisos: settings(
          occasion("days", [
            ...spain()
              .filter(({ name }) => name !== "Can’t reach work")
              .map((one) =>
                one.name === "Death of another relative"
                  ? { ...one, allowance: 5 }
                  : one.name.startsWith("Serious illness")
                    ? { ...one, allowance: 4, mostBlocks: 2 }
                    : one,
              ),
            c("Death of a close friend", 1, start4),
          ]),
        ),
      },
    },
  },
  {
    key: "nl",
    name: "Netherlands",
    layers: [
      { key: "default", name: "Default" },
      { key: "nl", name: "Netherlands" },
      { key: "acme-nl", name: `${acme} in Netherlands` },
    ],
    types: [
      annual,
      { id: "short", name: "Short-term care leave", family: "Leave" },
      { id: "long", name: "Long-term care leave", family: "Leave" },
      { id: "calamity", name: "Calamity leave", family: "Absence" },
    ],
    entries: {
      default: defaults,
      nl: {
        short: settings(rolling("hours", 80 * 60, "forward")),
        long: settings(rolling("hours", 240 * 60, "forward"), true, "none"),
        calamity: settings(
          occasion("hours", [c("", null)], false),
          false,
          "unlimited",
        ),
      },
      "acme-nl": {
        short: settings(rolling("hours", 60 * 60, "backward")),
      },
    },
  },
  {
    key: "gb",
    name: "United Kingdom",
    layers: [
      { key: "default", name: "Default" },
      { key: "gb", name: "United Kingdom" },
      { key: "acme-gb", name: `${acme} in United Kingdom` },
    ],
    types: [
      annual,
      { id: "carers", name: "Carer’s leave", family: "Leave" },
      {
        id: "bereavement",
        name: "Parental bereavement leave",
        family: "Leave",
      },
    ],
    entries: {
      default: defaults,
      gb: {
        carers: settings(rolling("days", 5, "backward"), true, "none"),
        bereavement: settings(
          occasion(
            "weeks",
            [c("", 2, { kind: "finish", count: 56, unit: "weeks" }, 2)],
            false,
          ),
          false,
          "unlimited",
        ),
      },
      "acme-gb": {},
    },
  },
];

export function useWorld(world: World) {
  const [entries, setEntries] = useState(world.entries);
  return {
    entries,
    set: (layer: string, type: string, to: Settings | undefined) =>
      setEntries((was) => {
        const mine = { ...was[layer] };
        if (to) mine[type] = to;
        else delete mine[type];
        return { ...was, [layer]: mine };
      }),
  };
}
export const resolve = (
  entries: Record<string, Entries>,
  stack: Layer[],
  type: string,
) => {
  const from = stack.filter(({ key }) => entries[key]?.[type]).at(-1);
  return from && { from, settings: entries[from.key]![type]! };
};

export const plural = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`;
export const amount = (n: number | null, unit: Unit) =>
  n === null
    ? "No fixed amount"
    : unit === "hours"
      ? hoursText(n)
      : unit === "weeks"
        ? plural(n, "week")
        : unit === "calendarDays"
          ? plural(n, "calendar day")
          : plural(n, "day");
export const deadlineText = (d: Case["deadline"]) =>
  d && `${d.kind} within ${plural(d.count, d.unit.slice(0, -1))}`;
export const blocksText = (n: number | null) =>
  n === null ? null : `up to ${plural(n, "Block")}`;
/** "10 days · start within 4 weeks". */
export const caseText = (one: Case, unit: Unit) =>
  [
    amount(one.allowance, unit),
    deadlineText(one.deadline),
    blocksText(one.mostBlocks),
  ]
    .filter(Boolean)
    .join(" · ");
export const approvalText = ({ approval, backdating }: Settings) =>
  `${approval ? "Needs approval" : "No approval"} · ${
    backdating === "none"
      ? "not backdated"
      : backdating === "unlimited"
        ? "backdated, no limit"
        : `backdated up to ${plural(backdating, "day")}`
  }`;
export const periodText = (r: Rolling) =>
  r.direction === "forward"
    ? `${amount(r.allowance, r.unit)} in ${plural(r.length, r.lengthUnit.slice(0, -1))} from the first day taken`
    : `${amount(r.allowance, r.unit)} in any ${plural(r.length, r.lengthUnit.slice(0, -1))}`;
export const rangeText = ({ cases, unit }: Occasion) => {
  const amounts = cases.flatMap((x) =>
    x.allowance === null ? [] : [x.allowance],
  );
  if (amounts.length === 0) return "No fixed amount";
  const low = Math.min(...amounts);
  const high = Math.max(...amounts);
  return `${low === high ? "" : `${unit === "hours" ? hoursText(low) : low} to `}${amount(high, unit)} an Occasion`;
};
export const headline = ({ counting: k }: Settings) =>
  k.per === "none"
    ? "Doesn’t count"
    : k.per === "leaveYear"
      ? `${plural(k.allowance, "day")} a year`
      : k.per === "arrival"
        ? "Per Arrival, as today"
        : k.per === "rolling"
          ? periodText(k)
          : k.listed
            ? rangeText(k)
            : k.cases[0]!.allowance === null
              ? "No fixed amount, per Occasion"
              : `${amount(k.cases[0]!.allowance, k.unit)} an Occasion`;

export const lowerFirst = (text: string) =>
  text.charAt(0).toLowerCase() + text.slice(1);

export interface CaseDiff {
  /** Both, or one where it's added or removed. */
  own?: Case;
  above?: Case;
  changes: string[];
  /** What the layer above says in place of each change. */
  was: string[];
  less: boolean;
}
const less = (own: number | null, above: number | null) =>
  own !== null && (above === null || own < above);
/** By name, as renaming a Case is removing it and adding another. */
export function diffCases(own: Occasion, above: Occasion): CaseDiff[] {
  const sameUnit = own.unit === above.unit;
  return [
    ...own.cases.map((one): CaseDiff => {
      const was = above.cases.find(({ name }) => name === one.name);
      if (!was) return { own: one, changes: [], was: [], less: false };
      const changes = [
        ...(one.allowance !== was.allowance || !sameUnit
          ? [
              `${amount(one.allowance, own.unit)}, not ${amount(was.allowance, above.unit).toLowerCase()}`,
            ]
          : []),
        ...(deadlineText(one.deadline) !== deadlineText(was.deadline)
          ? [
              `${deadlineText(one.deadline) ?? "no Deadline"}, not ${deadlineText(was.deadline) ?? "none"}`,
            ]
          : []),
        ...(one.mostBlocks !== was.mostBlocks
          ? [
              `${blocksText(one.mostBlocks) ?? "any number of Blocks"}, not ${blocksText(was.mostBlocks) ?? "any number"}`,
            ]
          : []),
      ];
      return {
        own: one,
        above: was,
        changes,
        was: [
          ...(one.allowance !== was.allowance || !sameUnit
            ? [amount(was.allowance, above.unit)]
            : []),
          ...(deadlineText(one.deadline) !== deadlineText(was.deadline)
            ? [deadlineText(was.deadline) ?? "no Deadline"]
            : []),
          ...(one.mostBlocks !== was.mostBlocks
            ? [blocksText(was.mostBlocks) ?? "any number of Blocks"]
            : []),
        ],
        less: sameUnit && less(one.allowance, was.allowance),
      };
    }),
    ...above.cases
      .filter(({ name }) => !own.cases.some((one) => one.name === name))
      .map((was): CaseDiff => ({
        above: was,
        changes: [],
        was: [],
        less: true,
      })),
  ];
}
export const rollingDiff = (own: Rolling, above: Rolling) => [
  ...(own.allowance !== above.allowance || own.unit !== above.unit
    ? [
        `${amount(own.allowance, own.unit)}, not ${amount(above.allowance, above.unit)}`,
      ]
    : []),
  ...(own.length !== above.length || own.lengthUnit !== above.lengthUnit
    ? [
        `over ${plural(own.length, own.lengthUnit.slice(0, -1))}, not ${plural(above.length, above.lengthUnit.slice(0, -1))}`,
      ]
    : []),
  ...(own.direction !== above.direction
    ? [
        own.direction === "backward"
          ? "back from each day, not forward from the first day taken"
          : "forward from the first day taken, not back from each day",
      ]
    : []),
  ...(own.proRate !== above.proRate
    ? [own.proRate ? "pro-rated" : "not pro-rated"]
    : []),
];
/** What `own` changes of `above`, a phrase each; none if they count differently. */
export function changesOf(own: Settings, above: Settings): string[] {
  const a = own.counting;
  const b = above.counting;
  if (a.per === "rolling" && b.per === "rolling") return rollingDiff(a, b);
  if (a.per === "occasion" && b.per === "occasion") {
    return diffCases(a, b).flatMap((d) =>
      !d.own
        ? [`without ${d.above!.name || "the single amount"}`]
        : !d.above
          ? [
              `adds ${d.own.name || "a single amount"}, ${caseText(d.own, a.unit)}`,
            ]
          : d.changes.length > 0
            ? [`${d.own.name ? `${d.own.name}: ` : ""}${d.changes.join("; ")}`]
            : [],
    );
  }
  if (a.per === "leaveYear" && b.per === "leaveYear") {
    return a.allowance === b.allowance
      ? []
      : [`${headline(own)}, not ${b.allowance}`];
  }
  return a.per === b.per ? [] : ["counted another way"];
}

export const fresh = (per: Counting["per"], was: Counting): Counting =>
  per === was.per
    ? was
    : per === "none"
      ? { per }
      : per === "arrival"
        ? { per }
        : per === "leaveYear"
          ? { per, allowance: 20 }
          : per === "rolling"
            ? rolling("days", 5, "forward")
            : occasion("days", [newCase()], false);
