// PROTOTYPE (#1553), throwaway. The people, requests and rules, in memory.
export type Kind = "wm" | "hrm" | "owner" | "hrteam";
export const kinds: Kind[] = ["wm", "hrm", "owner", "hrteam"];
export const kindNames: Record<Kind, { one: string; many: string }> = {
  wm: { one: "a Workforce manager", many: "Workforce managers" },
  hrm: { one: "an HR manager", many: "HR managers" },
  owner: { one: "the Account Owner", many: "Account Owner" },
  hrteam: { one: "the HR team", many: "The HR team" },
};
export const types = ["Annual leave", "Unpaid leave", "Study leave", "Parental leave"];

export interface Step {
  id: string;
  kinds: Kind[];
  types?: string[] | undefined;
  minDays?: number | undefined;
}
export interface Pass {
  stepId: string;
  by: string;
  on: string;
  override?: string;
  recorded?: boolean;
}
export interface Line {
  on: string;
  by: string;
  text: string;
  reason?: string | undefined;
}
export interface Request {
  id: string;
  worker: string;
  type: string;
  first: string;
  last: string;
  state: "requested" | "approved" | "declined" | "cancelled";
  steps: Step[];
  passed: Pass[];
  recordedBy?: string;
  history: Line[];
}
export interface User {
  id: string;
  name: string;
  email: string;
  label: string;
  admin?: boolean;
  hrteam?: boolean;
  roles: Partial<Record<string, Kind[]>>;
}
export interface Worker {
  id: string;
  name: string;
  role: string;
  country: string;
  account: string;
}
export interface Workflow {
  own: boolean;
  steps: Step[];
  history: Line[];
}

export const today = "2027-01-11";
export const accounts = [
  { id: "northwind", name: "Northwind Trading" },
  { id: "fabrikam", name: "Fabrikam Robotics" },
  { id: "contoso", name: "Contoso Health" },
];
const user = (id: string, name: string, label: string, rest: Partial<User>): User => ({
  id, name, label, email: `${id}@example.com`, roles: {}, ...rest,
});
export const users: User[] = [
  user("priya", "Priya Shah", "Account Owner", { roles: { northwind: ["owner"] } }),
  user("tom", "Tom Becker", "Workforce manager", { roles: { northwind: ["wm"] } }),
  user("hana", "Hana Ito", "HR manager, also a Worker", { roles: { northwind: ["hrm"] } }),
  user("marcus", "Marcus Lee", "HR team member (ours)", { hrteam: true }),
  user("ada", "Ada Okafor", "Administrator", { admin: true }),
  user("elena", "Elena Costa", "Worker", {}),
  user("lena", "Lena Vogt", "Owner of Fabrikam", { roles: { fabrikam: ["owner"] } }),
];
// Those who can be seen as; Lena only fills Fabrikam.
export const personas = users.filter(({ id }) => id !== "lena");
export const workers: Worker[] = [
  { id: "elena", name: "Elena Costa", role: "Designer", country: "PT", account: "northwind" },
  { id: "hana", name: "Hana Ito", role: "HR manager", country: "JP", account: "northwind" },
  { id: "jonas", name: "Jonas Weber", role: "Engineer", country: "DE", account: "northwind" },
  { id: "sofia", name: "Sofia Rossi", role: "Analyst", country: "IT", account: "northwind" },
  { id: "ben", name: "Ben Clarke", role: "Technician", country: "GB", account: "fabrikam" },
];
export const nameOf = (id: string) =>
  id === "system" ? "System" : (users.find((u) => u.id === id) ?? workers.find((w) => w.id === id))?.name ?? id;
export const workerOf = (id: string) => workers.find((w) => w.id === id)!;
export const accountName = (id: string) => accounts.find((a) => a.id === id)!.name;

export const defaultSteps: Step[] = [{ id: "default", kinds: [...kinds] }];
const northwind: Step[] = [
  { id: "s1", kinds: ["wm", "owner"] },
  { id: "s2", kinds: ["hrm"] },
  { id: "s3", kinds: ["owner", "hrteam"], minDays: 10 },
];
export const startWorkflows: Record<string, Workflow> = {
  northwind: {
    own: true,
    steps: northwind,
    history: [
      { on: "2026-12-14", by: "hana", text: "Added step 3: Account Owner or the HR team, at least 10 days" },
      { on: "2026-11-30", by: "priya", text: "Set up the Account’s own workflow, from a copy of the default" },
    ],
  },
  fabrikam: { own: false, steps: defaultSteps, history: [] },
  contoso: { own: false, steps: defaultSteps, history: [] },
};
const asked = (on: string, by: string): Line => ({ on, by, text: "Requested" });
export const startRequests: Request[] = [
  {
    id: "r1", worker: "elena", type: "Annual leave", first: "2027-02-08", last: "2027-02-19",
    state: "requested", steps: northwind,
    passed: [{ stepId: "s1", by: "tom", on: "2027-01-08" }],
    history: [{ on: "2027-01-08", by: "tom", text: "Approved step 1" }, asked("2027-01-07", "elena")],
  },
  {
    id: "r2", worker: "jonas", type: "Annual leave", first: "2027-02-01", last: "2027-02-03",
    state: "requested", steps: northwind, passed: [], history: [asked("2027-01-10", "jonas")],
  },
  {
    id: "r3", worker: "hana", type: "Annual leave", first: "2027-03-22", last: "2027-03-26",
    state: "requested", steps: northwind,
    passed: [{ stepId: "s1", by: "priya", on: "2027-01-06" }],
    history: [{ on: "2027-01-06", by: "priya", text: "Approved step 1" }, asked("2027-01-05", "hana")],
  },
  {
    id: "r4", worker: "sofia", type: "Unpaid leave", first: "2027-01-04", last: "2027-01-08",
    state: "requested", steps: northwind, passed: [], recordedBy: "hana",
    history: [{ on: "2027-01-11", by: "hana", text: "Recorded for Sofia Rossi" }],
  },
  {
    id: "r5", worker: "elena", type: "Annual leave", first: "2027-04-12", last: "2027-04-14",
    state: "approved", steps: northwind,
    passed: [{ stepId: "s1", by: "tom", on: "2026-12-16" }, { stepId: "s2", by: "hana", on: "2026-12-17" }],
    history: [
      { on: "2026-12-17", by: "hana", text: "Approved step 2, the last it needed" },
      { on: "2026-12-16", by: "tom", text: "Approved step 1" },
      asked("2026-12-15", "elena"),
    ],
  },
  {
    id: "r6", worker: "ben", type: "Annual leave", first: "2027-02-15", last: "2027-02-19",
    state: "requested", steps: defaultSteps, passed: [], history: [asked("2027-01-09", "ben")],
  },
  {
    id: "r7", worker: "elena", type: "Study leave", first: "2027-01-25", last: "2027-01-27",
    state: "declined", steps: northwind,
    passed: [{ stepId: "s1", by: "tom", on: "2027-01-05" }],
    history: [
      { on: "2027-01-06", by: "hana", text: "Declined at step 2", reason: "The course moved to March: ask again for the new dates." },
      { on: "2027-01-05", by: "tom", text: "Approved step 1" },
      asked("2027-01-04", "elena"),
    ],
  },
  {
    id: "r8", worker: "sofia", type: "Annual leave", first: "2027-05-10", last: "2027-05-20",
    state: "approved", steps: northwind,
    passed: [{ stepId: "s1", by: "tom", on: "2027-01-05" }, { stepId: "s2", by: "hana", on: "2027-01-06" }],
    history: [
      { on: "2027-01-08", by: "system", text: "Approved: step 3 was no longer needed, as it’s now 9 days" },
      { on: "2027-01-08", by: "sofia", text: "Cut from 10 days to 9" },
      { on: "2027-01-06", by: "hana", text: "Approved step 2" },
      { on: "2027-01-05", by: "tom", text: "Approved step 1" },
      asked("2027-01-04", "sofia"),
    ],
  },
];

const utc = (iso: string) => new Date(`${iso}T00:00:00Z`);
export function daysIn(first: string, last: string) {
  let n = 0;
  if (!first || !last) return 0;
  for (const d = utc(first); d <= utc(last); d.setUTCDate(d.getUTCDate() + 1))
    if (d.getUTCDay() % 6) n++;
  return n;
}
export const daysText = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;
export const short = (iso: string) =>
  utc(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
export const span = (r: { first: string; last: string }) =>
  r.first === r.last ? short(r.first) : `${short(r.first)} – ${short(r.last)}`;
export const lengthOf = (r: Request) => daysIn(r.first, r.last);

export const list = (words: string[], and = "or") =>
  words.length < 2 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} ${and} ${words.at(-1)}`;
export const stepWho = (s: Step) =>
  s.kinds.length ? list(s.kinds.map((k) => kindNames[k].many)).replace("or The", "or the") : "Nobody yet";
export const stepWhoOne = (s: Step) =>
  s.kinds.length ? list(s.kinds.map((k) => kindNames[k].one)) : "nobody yet";
export function conditionText(s: Step) {
  const parts = [
    ...(s.types?.length ? [`${list(s.types)}`] : []),
    ...(s.minDays ? [`at least ${daysText(s.minDays)}`] : []),
  ];
  return parts.join(", ");
}
export const applies = (s: Step, type: string, days: number) =>
  (!s.types?.length || s.types.includes(type)) && (!s.minDays || days >= s.minDays);

export type StepState = "passed" | "current" | "later" | "skipped" | "declined";
/** Every step of a request with where it stands. */
export function stepsOf(r: Request) {
  let found = false;
  return r.steps.map((step, i) => {
    const pass = r.passed.find((p) => p.stepId === step.id);
    let state: StepState = "later";
    if (!applies(step, r.type, lengthOf(r))) state = "skipped";
    else if (pass) state = "passed";
    else if (!found) {
      found = true;
      state = r.state === "declined" ? "declined" : "current";
    }
    return { step, n: i + 1, pass, state };
  });
}
export type Placed = ReturnType<typeof stepsOf>[number];
/** The steps a request not yet sent would pass. */
export const previewOf = (steps: Step[], type: string, days: number, recorder?: User, account = "northwind"): Placed[] => {
  let first = true;
  return steps.map((step, i) => {
    if (!applies(step, type, days)) return { step, n: i + 1, pass: undefined, state: "skipped" };
    const passes = first && recorder && holds(recorder, account, step);
    const state: StepState = passes ? "passed" : "later";
    first = false;
    return { step, n: i + 1, state, pass: passes ? { stepId: step.id, by: recorder.id, on: today, recorded: true } : undefined };
  });
};
export const currentOf = (r: Request) =>
  r.state === "requested" ? stepsOf(r).find((s) => s.state === "current") : undefined;

/** Whether a User's roles let them pass a step, the Owner's implicit two included. */
export function holds(u: User, account: string, s: Step) {
  const roles = u.roles[account] ?? [];
  return s.kinds.some(
    (k) =>
      (k === "hrteam" && u.hrteam) ||
      roles.includes(k) ||
      ((k === "wm" || k === "hrm") && roles.includes("owner")),
  );
}
export function canPass(u: User, r: Request, s: Step) {
  return u.id !== r.worker && !r.passed.some((p) => p.by === u.id) && holds(u, workerOf(r.worker).account, s);
}
export const waitsForMe = (u: User, r: Request) => {
  const at = currentOf(r);
  return at !== undefined && canPass(u, r, at.step);
};
export const eligible = (r: Request, s: Step) => users.filter((u) => canPass(u, r, s));
/** Why a User who sees a request can't decide it. */
export function whyNot(u: User, r: Request) {
  const at = currentOf(r);
  if (!at) return;
  if (u.id === r.worker) return "It’s yours, so another Approver decides it.";
  if (r.passed.some((p) => p.by === u.id))
    return "You approved an earlier step, so someone else decides this one.";
  return `Only ${stepWhoOne(at.step)} can decide this step.`;
}
export const manages = (u: User, w: Worker) => u.admin || u.hrteam || !!u.roles[w.account]?.length;
export const mayChange = (u: User, account: string) =>
  u.admin || !!u.roles[account]?.some((k) => k === "owner" || k === "hrm");
export const accountsOf = (u: User) => accounts.filter((a) => u.admin || !!u.roles[a.id]?.length);

/** Per step, what to warn of; and, over them all, too few people. */
export function warningsOf(steps: Step[], account: string) {
  const people = steps.map((s) => users.filter((u) => !u.hrteam && holds(u, account, s)));
  const perStep = steps.map((s, i) => {
    if (!s.kinds.length) return { level: "error" as const, text: "Choose at least one kind of approver." };
    if (s.kinds.includes("hrteam"))
      return s.kinds.length === 1
        ? { level: "note" as const, text: "Whether anyone can decide it depends on the Worker’s Country." }
        : undefined;
    if (!people[i]!.length)
      return { level: "warn" as const, text: "Nobody can decide this step now. Requests will wait here for an Administrator." };
    const empty = s.kinds.filter((k) => !users.some((u) => u.roles[account]?.includes(k)));
    if (empty.length && people[i]!.every((u) => u.roles[account]?.includes("owner")) && !(s.kinds.length === 1 && s.kinds[0] === "owner"))
      return { level: "warn" as const, text: `${accountName(account)} has no ${list(empty.map((k) => kindNames[k].many))}, so only the Account Owner can decide it.` };
    return undefined;
  });
  // Whether each step can have someone different, those of the HR team aside.
  const need = steps.map((s, i) => ({ s, ids: people[i]!.map((u) => u.id) })).filter(({ s }) => !s.kinds.includes("hrteam"));
  const fits = (i: number, used: string[]): boolean =>
    i === need.length || need[i]!.ids.some((id) => !used.includes(id) && fits(i + 1, [...used, id]));
  const tooFew = need.every(({ ids }) => ids.length) && !fits(0, []);
  const always = steps.some((s) => !s.types?.length && !s.minDays);
  return {
    perStep,
    overall: tooFew
      ? "Nobody may approve two steps of one request, and there are too few people here for these. Some requests will wait for an Administrator."
      : undefined,
    error: always ? undefined : "At least one step must have no conditions, so that every request is approved by someone.",
    blocked: !always || steps.some((s) => !s.kinds.length),
  };
}
