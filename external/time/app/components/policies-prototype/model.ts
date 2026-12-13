/**
 * PROTOTYPE (#662), throwaway: a placeholder model of Time's Policies as an
 * Administrator sets them, in memory. It follows #655 (global Types in two
 * Families; Policies stacking Default → Country → Account-in-Country, each
 * overriding Type by Type) and #661 (the Allowance, the Leave year per
 * layer, pro-rating by Start and Leaving date, signed Adjustments). It
 * borrows Team's Workers and Accounts (#660).
 */
import { type Iso, addDays } from "../my-time-prototype/model";
import { accountName, workers as teamWorkers } from "../team-prototype/model";

export type Family = "Leave" | "Absence";
export type Type = {
  id: string;
  name: string;
  family: Family;
  archived: boolean;
};
/** What a Policy sets for a Type it offers. */
export type Settings = {
  /** Needs approval in advance. */
  approval: boolean;
  /** How far back the Worker may start it: not at all, N days, or any. */
  backdating: "none" | number | "unlimited";
  /** Days a full Leave year, in halves; null when it doesn't count. */
  allowance: number | null;
};
/** A layer says nothing of a Type, sets it, or (a Country only) withdraws it. */
export type Entry = Settings | "withdrawn";
export type LeaveYear = { day: number; month: number };
export type Policy = {
  /** "default", a Country's code, or "<account>:<country>". */
  id: string;
  country: string | null;
  accountId: string | null;
  /** Null: the layer above's. The Default always has one. */
  leaveYear: LeaveYear | null;
  entries: Record<string, Entry>;
};
export type Adjustment = {
  id: string;
  workerId: string;
  typeId: string;
  /** The start of the Leave year it was made for. */
  anchor: Iso;
  days: number;
  reason: string;
  by: string;
  on: Iso;
};
export type Worker = {
  id: string;
  name: string;
  role: string;
  accountId: string | null;
  country: string;
  start: Iso;
  leaving?: Iso;
};

export const administrator = "Sam Carter";
export const today: Iso = "2026-06-10";

export const countries: Record<string, string> = {
  GB: "United Kingdom",
  FR: "France",
  US: "United States",
  DE: "Germany",
  IE: "Ireland",
};
export { accountName };
export { accounts } from "../team-prototype/model";

const starts: Record<string, { start: Iso; leaving?: Iso }> = {
  amara: { start: "2019-03-04" },
  ben: { start: "2026-05-05" },
  chloe: { start: "2022-09-01", leaving: "2026-09-30" },
  hana: { start: "2025-11-03" },
  idris: { start: "2026-05-18" },
};
export const workers: Worker[] = teamWorkers.map((worker) => ({
  ...worker,
  ...(starts[worker.id] ?? { start: "2021-01-11" }),
}));
export const workerOf = (id: string) =>
  workers.find((worker) => worker.id === id)!;

export const familyDefaults: Record<Family, Settings> = {
  Leave: { approval: true, backdating: "none", allowance: 20 },
  Absence: { approval: false, backdating: "unlimited", allowance: null },
};

export const initialTypes: Type[] = [
  { id: "annual", name: "Annual leave", family: "Leave", archived: false },
  { id: "study", name: "Study leave", family: "Leave", archived: false },
  { id: "unpaid", name: "Unpaid leave", family: "Leave", archived: false },
  { id: "toil", name: "Time off in lieu", family: "Leave", archived: false },
  { id: "rtt", name: "RTT", family: "Leave", archived: false },
  { id: "sabbatical", name: "Sabbatical", family: "Leave", archived: true },
  { id: "sick", name: "Sickness", family: "Absence", archived: false },
  {
    id: "appointment",
    name: "Medical appointment",
    family: "Absence",
    archived: false,
  },
];

const leave = (allowance: number | null): Settings => ({
  approval: true,
  backdating: "none",
  allowance,
});
export const initialPolicies: Policy[] = [
  {
    id: "default",
    country: null,
    accountId: null,
    leaveYear: { day: 1, month: 1 },
    entries: {
      annual: leave(20),
      unpaid: leave(null),
      toil: leave(0),
      sick: { approval: false, backdating: 7, allowance: null },
      appointment: { approval: false, backdating: 30, allowance: null },
    },
  },
  {
    id: "GB",
    country: "GB",
    accountId: null,
    leaveYear: null,
    entries: { annual: leave(28) },
  },
  {
    id: "FR",
    country: "FR",
    accountId: null,
    leaveYear: { day: 1, month: 6 },
    entries: { annual: leave(25), rtt: leave(10), appointment: "withdrawn" },
  },
  {
    id: "US",
    country: "US",
    accountId: null,
    leaveYear: null,
    entries: {
      annual: leave(15),
      sick: { approval: false, backdating: 7, allowance: 5 },
    },
  },
  {
    id: "acme:GB",
    country: "GB",
    accountId: "acme",
    leaveYear: { day: 1, month: 4 },
    entries: { annual: leave(30), study: leave(5) },
  },
  {
    id: "borealis:FR",
    country: "FR",
    accountId: "borealis",
    leaveYear: null,
    entries: { annual: leave(27) },
  },
];

export const initialAdjustments: Adjustment[] = [
  {
    id: "a1",
    workerId: "amara",
    typeId: "annual",
    anchor: "2026-04-01",
    days: 3,
    reason: "Carried over from last year, agreed with Priya",
    by: administrator,
    on: "2026-04-02",
  },
  {
    id: "a2",
    workerId: "amara",
    typeId: "toil",
    anchor: "2026-04-01",
    days: 1.5,
    reason: "Worked Saturday 16 May and the morning of the 17th at the show",
    by: administrator,
    on: "2026-05-19",
  },
  {
    id: "a3",
    workerId: "ben",
    typeId: "annual",
    anchor: "2026-04-01",
    days: -2,
    reason: "Two days sold back",
    by: administrator,
    on: "2026-05-05",
  },
];

// Naming and stacking.

export const kindOf = (policy: Policy) =>
  policy.accountId ? "Account" : policy.country ? "Country" : "Default";
/** A Policy has no name of its own: it's named by its layer (#655). */
export const policyName = (policy: Policy) =>
  policy.accountId
    ? `${accountName(policy.accountId)} in ${countries[policy.country!]}`
    : policy.country
      ? countries[policy.country]!
      : "Default";
export const policyId = (country: string | null, accountId: string | null) =>
  accountId ? `${accountId}:${country}` : (country ?? "default");

/** Default, then the Country's, then the Account's in that Country. */
export function stackOf(
  policies: Policy[],
  country: string | null,
  accountId: string | null,
) {
  return [
    policyId(null, null),
    ...(country ? [policyId(country, null)] : []),
    ...(country && accountId ? [policyId(country, accountId)] : []),
  ].flatMap((id) => policies.filter((policy) => policy.id === id));
}
/** The layers a Policy sits on top of, nearest last. */
export const aboveOf = (policies: Policy[], policy: Policy) =>
  stackOf(policies, policy.country, policy.accountId).filter(
    (layer) => layer.id !== policy.id,
  );

export type Resolved = { settings: Settings; from: Policy } | undefined;
/** What a stack of layers comes to for one Type: undefined is not offered. */
export function resolve(stack: Policy[], typeId: string): Resolved {
  let resolved: Resolved;
  for (const layer of stack) {
    const entry = layer.entries[typeId];
    if (entry === "withdrawn") resolved = undefined;
    else if (entry) resolved = { settings: entry, from: layer };
  }
  return resolved;
}
export function resolveLeaveYear(stack: Policy[]) {
  const from = [...stack].reverse().find((layer) => layer.leaveYear)!;
  return { leaveYear: from.leaveYear!, from };
}

/** The Workers a Policy is a layer of. */
export const workersUnder = (policy: Policy) =>
  workers.filter(
    (worker) =>
      (policy.country === null || worker.country === policy.country) &&
      (policy.accountId === null || worker.accountId === policy.accountId),
  );
/** The Workers who get a Type's settings from exactly this layer. */
export const workersFrom = (
  policies: Policy[],
  policy: Policy,
  typeId: string,
) =>
  workers.filter(
    (worker) =>
      resolve(stackOf(policies, worker.country, worker.accountId), typeId)?.from
        .id === policy.id,
  );

// Text.

const months = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
export const monthNames = months;
export const leaveYearText = ({ day, month }: LeaveYear) =>
  `${day} ${months[month - 1]}`;
export const daysText = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;
export const signed = (n: number) => (n > 0 ? `+${n}` : `−${Math.abs(n)}`);
export const approvalText = (settings: Settings) =>
  settings.approval ? "Approval in advance" : "No approval";
export const backdatingText = ({ backdating }: Settings) =>
  backdating === "none"
    ? "No backdating"
    : backdating === "unlimited"
      ? "Backdated without limit"
      : `Backdated up to ${daysText(backdating)}`;
export const allowanceText = ({ allowance }: Settings) =>
  allowance === null
    ? "Doesn’t count"
    : allowance === 0
      ? "Counts, no Allowance"
      : `${daysText(allowance)} a year`;
export const settingsText = (settings: Settings) =>
  [approvalText(settings), backdatingText(settings), allowanceText(settings)]
    .join(" · ")
    .replace(/ · (\w)/g, (_, letter: string) => ` · ${letter.toLowerCase()}`);
const dateFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  day: "numeric",
  month: "short",
  year: "numeric",
});
export const fmtDate = (iso: Iso) =>
  dateFormat.format(new Date(`${iso}T00:00:00Z`));

// The Leave year and the Entitlement (#661).

const pad = (n: number) => String(n).padStart(2, "0");
const dayNumber = (iso: Iso) => Date.parse(`${iso}T00:00:00Z`) / 86_400_000;
/** The Leave year containing `on`, as its first and last days. */
export function leaveYearOf({ day, month }: LeaveYear, on: Iso) {
  const year = Number(on.slice(0, 4));
  const inYear = `${year}-${pad(month)}-${pad(day)}`;
  const start = inYear <= on ? inYear : `${year - 1}-${pad(month)}-${pad(day)}`;
  const next = `${Number(start.slice(0, 4)) + 1}-${pad(month)}-${pad(day)}`;
  return { start, end: addDays(next, -1) };
}

export type Entitlement = {
  type: Type;
  year: { start: Iso; end: Iso };
  allowance: number;
  from: Policy;
  /** The Allowance after pro-rating. */
  proRated: number;
  /** Why it was pro-rated, when it was. */
  proRating?: string;
  adjustments: Adjustment[];
  total: number;
};
/**
 * A Worker's Entitlement for a Type that counts, in their Leave year
 * containing `on`: the Allowance, pro-rated by calendar days between their
 * Start date and Leaving date and rounded up to a half day, plus their
 * Adjustments. Undefined when their Effective Policy doesn't count it.
 */
export function entitlementOf(
  policies: Policy[],
  adjustments: Adjustment[],
  worker: Worker,
  type: Type,
  on: Iso = today,
): Entitlement | undefined {
  const stack = stackOf(policies, worker.country, worker.accountId);
  const resolved = resolve(stack, type.id);
  if (!resolved || resolved.settings.allowance === null) return undefined;
  const year = leaveYearOf(resolveLeaveYear(stack).leaveYear, on);
  const from = worker.start > year.start ? worker.start : year.start;
  const to =
    worker.leaving && worker.leaving < year.end ? worker.leaving : year.end;
  const share =
    Math.max(0, dayNumber(to) - dayNumber(from) + 1) /
    (dayNumber(year.end) - dayNumber(year.start) + 1);
  const allowance = resolved.settings.allowance;
  const proRated = Math.ceil(allowance * share * 2) / 2;
  const reasons = [
    ...(from !== year.start ? [`started ${fmtDate(worker.start)}`] : []),
    ...(to !== year.end ? [`leaving ${fmtDate(worker.leaving!)}`] : []),
  ];
  const theirs = adjustments.filter(
    (adjustment) =>
      adjustment.workerId === worker.id &&
      adjustment.typeId === type.id &&
      adjustment.anchor >= year.start &&
      adjustment.anchor <= year.end,
  );
  return {
    type,
    year,
    allowance,
    from: resolved.from,
    proRated,
    proRating: reasons.length > 0 ? reasons.join(", ") : undefined,
    adjustments: theirs,
    total: proRated + theirs.reduce((sum, { days }) => sum + days, 0),
  };
}
export const entitlementsOf = (
  policies: Policy[],
  adjustments: Adjustment[],
  types: Type[],
  worker: Worker,
  on: Iso = today,
) =>
  types.flatMap(
    (type) => entitlementOf(policies, adjustments, worker, type, on) ?? [],
  );
/** The Leave year a Worker is in, and the next, for an Adjustment to land in. */
export function leaveYearsOf(policies: Policy[], worker: Worker) {
  const { leaveYear } = resolveLeaveYear(
    stackOf(policies, worker.country, worker.accountId),
  );
  const current = leaveYearOf(leaveYear, today);
  return [current, leaveYearOf(leaveYear, addDays(current.end, 1))];
}
