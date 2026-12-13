/**
 * PROTOTYPE (#660), throwaway: a placeholder model of a team's Leave and
 * Absence as an Approver sees it, in memory. Several Workers in two Accounts
 * and none, three Countries, and three people to look as: an Account Owner,
 * a Workforce manager and an Administrator. It borrows My time's Types and
 * date helpers (#659) and follows #656 to #658; the Entitlement is still a
 * flat number of days a calendar leave year (#661).
 */
import {
  type Balance,
  type Draft,
  type Iso,
  type TimeOff as OwnTimeOff,
  type Type,
  addDays,
  days,
  eachDay,
  fmtDay,
  rangeText,
  typeOf,
  types,
  weekdayOf,
  yearOf,
} from "../my-time-prototype/model";

export type Country = "GB" | "FR" | "US";
export type Worker = {
  id: string;
  name: string;
  role: string;
  /** No Account: Unallocated. */
  accountId: string | null;
  country: Country;
};
export type TimeOff = OwnTimeOff & { workerId: string };
export type TeamDraft = Draft & { workerId: string };

export const accounts = [
  { id: "acme", name: "Acme Robotics" },
  { id: "borealis", name: "Borealis Foods" },
];
export const accountName = (id: string | null) =>
  accounts.find((account) => account.id === id)?.name ?? "Unallocated";

export const workers: Worker[] = [
  {
    id: "amara",
    name: "Amara Okafor",
    role: "Engineer",
    accountId: "acme",
    country: "GB",
  },
  {
    id: "ben",
    name: "Ben Whitaker",
    role: "Technician",
    accountId: "acme",
    country: "GB",
  },
  {
    id: "chloe",
    name: "Chloé Martin",
    role: "Designer",
    accountId: "acme",
    country: "FR",
  },
  {
    id: "hana",
    name: "Hana Sato",
    role: "Engineer",
    accountId: "acme",
    country: "GB",
  },
  {
    id: "luca",
    name: "Luca Romano",
    role: "Engineer",
    accountId: "acme",
    country: "GB",
  },
  {
    id: "priya",
    name: "Priya Shah",
    role: "Operations lead",
    accountId: "acme",
    country: "GB",
  },
  {
    id: "tomasz",
    name: "Tomasz Nowak",
    role: "Technician",
    accountId: "acme",
    country: "GB",
  },
  {
    id: "jonas",
    name: "Jonas Berg",
    role: "Buyer",
    accountId: "borealis",
    country: "GB",
  },
  {
    id: "maya",
    name: "Maya Patel",
    role: "Planner",
    accountId: "borealis",
    country: "US",
  },
  {
    id: "owen",
    name: "Owen Price",
    role: "Analyst",
    accountId: "borealis",
    country: "US",
  },
  {
    id: "ruth",
    name: "Ruth Mensah",
    role: "Chef",
    accountId: "borealis",
    country: "GB",
  },
  {
    id: "elena",
    name: "Elena Rossi",
    role: "Contractor",
    accountId: null,
    country: "FR",
  },
  {
    id: "idris",
    name: "Idris Khan",
    role: "Consultant",
    accountId: null,
    country: "GB",
  },
];
export const workerOf = (id: string) =>
  workers.find((worker) => worker.id === id)!;

export type Viewer = {
  id: string;
  name: string;
  kind: "Account Owner" | "Workforce manager" | "Administrator";
  /** The Accounts whose Workers are their team; an Administrator has all. */
  accountIds: string[];
  /** The Worker they are themself, whose time off they can't decide (#657). */
  workerId?: string;
};
export const viewers: Viewer[] = [
  {
    id: "priya",
    name: "Priya Shah",
    kind: "Account Owner",
    accountIds: ["acme"],
    workerId: "priya",
  },
  {
    id: "dele",
    name: "Dele Adeyemi",
    kind: "Workforce manager",
    accountIds: ["acme", "borealis"],
  },
  { id: "sam", name: "Sam Carter", kind: "Administrator", accountIds: [] },
];
export const teamOf = (viewer: Viewer) =>
  workers.filter(
    (worker) =>
      viewer.kind === "Administrator" ||
      (worker.accountId !== null &&
        viewer.accountIds.includes(worker.accountId)),
  );
/** The groups a viewer's team falls into: their Accounts, and Unallocated. */
export const groupsOf = (viewer: Viewer) =>
  [...new Set(teamOf(viewer).map((worker) => worker.accountId))].map((id) => ({
    id,
    name: accountName(id),
    workers: teamOf(viewer).filter((worker) => worker.accountId === id),
  }));
/** `can_decide_time`: an Approver decides anyone's on their team but their own. */
export const mayDecide = (viewer: Viewer, workerId: string) =>
  viewer.workerId !== workerId;

const holidays: Record<Country, Record<Iso, string>> = {
  GB: {
    "2026-01-01": "New Year’s Day",
    "2026-04-03": "Good Friday",
    "2026-04-06": "Easter Monday",
    "2026-05-04": "Early May bank holiday",
    "2026-05-25": "Spring bank holiday",
    "2026-08-31": "Summer bank holiday",
    "2026-12-25": "Christmas Day",
    "2026-12-28": "Boxing Day (substitute day)",
  },
  FR: {
    "2026-01-01": "Jour de l’An",
    "2026-04-06": "Lundi de Pâques",
    "2026-05-01": "Fête du Travail",
    "2026-05-08": "Victoire 1945",
    "2026-05-14": "Ascension",
    "2026-05-25": "Lundi de Pentecôte",
    "2026-07-14": "Fête nationale",
    "2026-11-11": "Armistice",
    "2026-12-25": "Noël",
  },
  US: {
    "2026-01-01": "New Year’s Day",
    "2026-01-19": "Martin Luther King Jr. Day",
    "2026-05-25": "Memorial Day",
    "2026-06-19": "Juneteenth",
    "2026-07-03": "Independence Day (observed)",
    "2026-09-07": "Labor Day",
    "2026-11-26": "Thanksgiving",
    "2026-12-25": "Christmas Day",
  },
};
const closures: Record<string, Record<Iso, string>> = {
  acme: {
    "2026-12-29": "Christmas shutdown",
    "2026-12-30": "Christmas shutdown",
    "2026-12-31": "Christmas shutdown",
  },
};

export type DayKind =
  | { kind: "working" }
  | { kind: "weekend" }
  | { kind: "holiday"; name: string }
  | { kind: "closure"; name: string };
/** What a day is to one Worker: their own Country's, their Account's (#656). */
export function dayKind(worker: Worker, iso: Iso): DayKind {
  if (weekdayOf(iso) > 4) return { kind: "weekend" };
  const closure = closures[worker.accountId ?? ""]?.[iso];
  if (closure) return { kind: "closure", name: closure };
  const holiday = holidays[worker.country][iso];
  return holiday ? { kind: "holiday", name: holiday } : { kind: "working" };
}

export const isLive = (t: TimeOff) =>
  t.state === "Requested" || t.state === "Approved" || t.state === "Recorded";

type Half = "am" | "pm";
function halvesOf(t: Draft, today: Iso) {
  const end = t.end ?? (t.start > today ? t.start : today);
  const halves: { day: Iso; half: Half }[] = [];
  for (const day of eachDay(t.start, end)) {
    if (!(day === t.start && t.fromAfternoon)) halves.push({ day, half: "am" });
    if (!(day === end && t.untilMidday && t.end !== null)) {
      halves.push({ day, half: "pm" });
    }
  }
  return halves;
}
const key = ({ day, half }: { day: Iso; half: Half }) => `${day}:${half}`;

/** Who holds each of one Worker's half days: live time off only. */
export function held(
  workerId: string,
  all: TimeOff[],
  today: Iso,
  except?: string,
) {
  const map = new Map<string, TimeOff>();
  const ordered = all
    .filter((t) => t.workerId === workerId && isLive(t) && t.id !== except)
    .sort((a, b) => Number(a.end === null) - Number(b.end === null));
  for (const t of ordered) {
    for (const half of halvesOf(t, today)) {
      if (!map.has(key(half))) map.set(key(half), t);
    }
  }
  return map;
}

function countedDays(
  t: TeamDraft & { id?: string },
  all: TimeOff[],
  today: Iso,
) {
  const worker = workerOf(t.workerId);
  const others =
    t.end === null ? held(t.workerId, all, today, t.id) : undefined;
  const byDay = new Map<Iso, number>();
  for (const half of halvesOf(t, today)) {
    if (dayKind(worker, half.day).kind !== "working") continue;
    if (others?.has(key(half))) continue;
    byDay.set(half.day, (byDay.get(half.day) ?? 0) + 0.5);
  }
  return [...byDay].map(([day, amount]) => ({ day, amount }));
}
export const countOf = (
  t: TeamDraft & { id?: string },
  all: TimeOff[],
  today: Iso,
) => countedDays(t, all, today).reduce((sum, { amount }) => sum + amount, 0);

/** One Worker's balance of a counted Type for 2026, as My time works it out. */
export function balanceOf(
  workerId: string,
  type: Type,
  all: TimeOff[],
  today: Iso,
  year = 2026,
): Balance {
  const balance: Balance = {
    type,
    year,
    entitlement: type.entitlement ?? 0,
    taken: 0,
    booked: 0,
    pending: 0,
    remaining: 0,
  };
  for (const t of all) {
    if (t.workerId !== workerId || t.typeId !== type.id || !isLive(t)) continue;
    for (const { day, amount } of countedDays(t, all, today)) {
      if (yearOf(day) !== year) continue;
      if (t.state === "Requested") balance.pending += amount;
      else if (day < today) balance.taken += amount;
      else balance.booked += amount;
    }
  }
  balance.remaining =
    balance.entitlement - balance.taken - balance.booked - balance.pending;
  return balance;
}
export const balancesOf = (
  workerId: string,
  all: TimeOff[],
  today: Iso,
  year = 2026,
) =>
  types
    .filter((type) => type.entitlement !== undefined)
    .map((type) => balanceOf(workerId, type, all, today, year));

/**
 * Who else in the Worker's group is off while this is: the clash an Approver
 * weighs. Requested counts, since two pending requests can clash.
 */
export function clashesOf(
  t: TeamDraft & { id?: string },
  all: TimeOff[],
  today: Iso,
) {
  const worker = workerOf(t.workerId);
  const group = workers.filter((other) => other.accountId === worker.accountId);
  const mine = new Set(countedDays(t, all, today).map(({ day }) => day));
  const others: { worker: Worker; timeOff: TimeOff; days: Iso[] }[] = [];
  const offByDay = new Map<Iso, number>();
  for (const other of group) {
    if (other.id === worker.id) continue;
    const seen = new Set<Iso>();
    for (const o of all) {
      if (o.workerId !== other.id || !isLive(o) || o.id === t.id) continue;
      const shared = countedDays(o, all, today)
        .map(({ day }) => day)
        .filter((day) => mine.has(day));
      if (shared.length === 0) continue;
      others.push({ worker: other, timeOff: o, days: shared });
      for (const day of shared) seen.add(day);
    }
    for (const day of seen) offByDay.set(day, (offByDay.get(day) ?? 0) + 1);
  }
  let peak = { day: "" as Iso, off: 0 };
  for (const [day, off] of offByDay) {
    if (off > peak.off || (off === peak.off && day < peak.day)) {
      peak = { day, off };
    }
  }
  return {
    others,
    peak,
    groupSize: group.length,
    groupName: accountName(worker.accountId),
  };
}

/** How many of these Workers are off on a day, Requested apart. */
export function offOn(day: Iso, among: Worker[], all: TimeOff[], today: Iso) {
  let settled = 0;
  let requested = 0;
  for (const worker of among) {
    if (dayKind(worker, day).kind !== "working") continue;
    const holders = held(worker.id, all, today);
    const holder = holders.get(`${day}:am`) ?? holders.get(`${day}:pm`);
    if (!holder) continue;
    if (holder.state === "Requested") requested++;
    else settled++;
  }
  return { settled, requested };
}

export type Check = {
  count: number;
  errors: string[];
  warnings: string[];
  remainingAfter?: number;
  becomes: "Approved" | "Recorded";
};

/**
 * Whether an Approver may record this for a Worker, fresh or in place of
 * `replacing`. No backdating limit binds them (#658); overlap still does.
 */
export function check(
  draft: TeamDraft,
  all: TimeOff[],
  today: Iso,
  replacing?: string,
): Check {
  const type = typeOf(draft.typeId);
  const worker = workerOf(draft.workerId);
  const first = worker.name.split(" ")[0];
  const errors: string[] = [];
  const warnings: string[] = [];
  const end = draft.end;
  if (end !== null && end < draft.start) {
    errors.push("The last day is before the first.");
  }
  if (end === draft.start && draft.fromAfternoon && draft.untilMidday) {
    errors.push("One day is the morning or the afternoon, not neither.");
  }
  if (end === null && (type.approval || draft.start > today)) {
    errors.push(
      type.approval
        ? `${type.name} needs a last day.`
        : "Only an Absence that has started can be left without a last day.",
    );
  }
  const others = all.filter((t) => t.id !== replacing);
  let count = 0;
  let remainingAfter: number | undefined;
  if (errors.length === 0) {
    const holders = held(draft.workerId, others, today);
    const clash = new Set<TimeOff>();
    if (end !== null) {
      for (const half of halvesOf(draft, today)) {
        const holder = holders.get(key(half));
        if (holder) clash.add(holder);
      }
    }
    for (const t of clash) {
      errors.push(
        `It overlaps ${first}’s ${typeOf(t.typeId).name} (${t.state}) of ${rangeText(t)}. Cancel or cut that first.`,
      );
    }
    count = countOf(draft, others, today);
    if (count === 0 && clash.size === 0) {
      errors.push(`There are no Working days for ${first} in it.`);
    }
    if (type.entitlement !== undefined) {
      remainingAfter =
        balanceOf(draft.workerId, type, others, today).remaining - count;
      if (remainingAfter < 0) {
        warnings.push(
          `That’s ${days(-remainingAfter)} more ${type.name} than ${first} has left.`,
        );
      }
    }
    if (type.backdating !== "unlimited") {
      const earliest =
        type.backdating === "none" ? today : addDays(today, -type.backdating);
      if (draft.start < earliest) {
        warnings.push(
          `${first} couldn’t enter this: ${type.name} ${type.backdating === "none" ? "can’t start in the past" : `goes back only to ${fmtDay(earliest)}`}. You can.`,
        );
      }
    }
  }
  return {
    count,
    errors,
    warnings,
    remainingAfter,
    becomes: type.approval ? "Approved" : "Recorded",
  };
}

export const initialToday: Iso = "2026-06-10";

const seed = (
  id: string,
  workerId: string,
  typeId: string,
  start: Iso,
  end: Iso | null,
  state: TimeOff["state"],
  on: Iso,
  halves: Partial<Pick<TimeOff, "fromAfternoon" | "untilMidday">> = {},
): TimeOff => {
  const type = typeOf(typeId);
  const worker = workerOf(workerId);
  const decider =
    worker.accountId === null
      ? "Sam Carter"
      : worker.id === "priya"
        ? "Dele Adeyemi"
        : "Priya Shah";
  const history = [
    { on, by: worker.name, what: type.approval ? "Requested" : "Reported" },
  ];
  if (state === "Approved" || state === "Declined") {
    history.push({ on: addDays(on, 1), by: decider, what: state });
  }
  return {
    id,
    workerId,
    typeId,
    start,
    end,
    fromAfternoon: false,
    untilMidday: false,
    ...halves,
    state,
    history,
  };
};

export const initialTimeOff: TimeOff[] = [
  // Acme Robotics. Late August is the pinch: Luca is booked, Amara and
  // Tomasz both ask.
  seed(
    "a1",
    "amara",
    "annual",
    "2026-02-16",
    "2026-02-20",
    "Approved",
    "2026-01-12",
  ),
  seed(
    "a2",
    "amara",
    "annual",
    "2026-06-15",
    "2026-06-19",
    "Approved",
    "2026-05-11",
  ),
  seed(
    "a3",
    "amara",
    "annual",
    "2026-08-24",
    "2026-09-01",
    "Requested",
    "2026-06-08",
  ),
  seed(
    "t1",
    "tomasz",
    "annual",
    "2026-08-24",
    "2026-08-28",
    "Requested",
    "2026-06-09",
  ),
  seed(
    "t2",
    "tomasz",
    "sick",
    "2026-05-18",
    "2026-05-20",
    "Recorded",
    "2026-05-18",
  ),
  seed(
    "l1",
    "luca",
    "annual",
    "2026-08-26",
    "2026-09-04",
    "Approved",
    "2026-04-14",
  ),
  seed(
    "l2",
    "luca",
    "study",
    "2026-06-17",
    "2026-06-18",
    "Approved",
    "2026-05-20",
  ),
  seed(
    "c1",
    "chloe",
    "annual",
    "2026-07-13",
    "2026-07-24",
    "Approved",
    "2026-03-30",
  ),
  seed(
    "c2",
    "chloe",
    "appointment",
    "2026-06-12",
    "2026-06-12",
    "Recorded",
    "2026-06-05",
    { untilMidday: true },
  ),
  // Sickness, still open, running into Leave booked for Friday (#658).
  seed("b1", "ben", "sick", "2026-06-09", null, "Recorded", "2026-06-09"),
  seed(
    "b2",
    "ben",
    "annual",
    "2026-06-12",
    "2026-06-15",
    "Approved",
    "2026-05-22",
  ),
  // Asked late: its dates have passed and it still wants a decision.
  seed(
    "h1",
    "hana",
    "annual",
    "2026-06-04",
    "2026-06-05",
    "Requested",
    "2026-06-03",
  ),
  seed(
    "h2",
    "hana",
    "annual",
    "2026-06-22",
    "2026-06-26",
    "Approved",
    "2026-05-15",
  ),
  // The Account Owner's own: not hers to decide.
  seed(
    "p1",
    "priya",
    "annual",
    "2026-07-06",
    "2026-07-10",
    "Requested",
    "2026-06-08",
  ),
  seed(
    "p2",
    "priya",
    "annual",
    "2026-04-07",
    "2026-04-10",
    "Approved",
    "2026-03-02",
  ),
  // Borealis Foods.
  seed(
    "m1",
    "maya",
    "annual",
    "2026-06-22",
    "2026-06-26",
    "Requested",
    "2026-06-05",
  ),
  seed(
    "j1",
    "jonas",
    "annual",
    "2026-06-15",
    "2026-06-17",
    "Approved",
    "2026-05-27",
  ),
  seed(
    "j2",
    "jonas",
    "sick",
    "2026-06-03",
    "2026-06-03",
    "Recorded",
    "2026-06-03",
  ),
  seed(
    "o1",
    "owen",
    "study",
    "2026-06-18",
    "2026-06-18",
    "Requested",
    "2026-06-09",
    { fromAfternoon: true },
  ),
  seed(
    "r1",
    "ruth",
    "annual",
    "2026-06-24",
    "2026-07-03",
    "Approved",
    "2026-04-28",
  ),
  seed(
    "r2",
    "ruth",
    "unpaid",
    "2026-05-11",
    "2026-05-12",
    "Declined",
    "2026-05-01",
  ),
  // Unallocated: only an Administrator's to decide.
  seed(
    "i1",
    "idris",
    "annual",
    "2026-06-29",
    "2026-07-03",
    "Requested",
    "2026-06-02",
  ),
  seed(
    "e1",
    "elena",
    "sick",
    "2026-06-08",
    "2026-06-09",
    "Recorded",
    "2026-06-08",
  ),
];
