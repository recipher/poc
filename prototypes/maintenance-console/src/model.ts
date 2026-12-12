// PROTOTYPE, throwaway. An in-memory stand-in for one stage's Maintenance
// switch (ADR 0048, 0054) and its buffered subscribers' event source
// mappings, following scripts/maintenance/maintenance.ts: `on` writes the
// switch then pauses writers, `off` resumes them then clears it, and
// `announce` touches no writer. Nothing here reaches AWS: each action
// records the SSM and Lambda calls a real console would make.

export const apps = [
  { slug: "home", label: "Home" },
  { slug: "worker", label: "Worker" },
  { slug: "account", label: "Account" },
  { slug: "holidays", label: "Holidays", external: true },
  { slug: "entities", label: "Legal Entities", external: true },
  { slug: "access", label: "Access" },
  { slug: "service", label: "Service" },
  { slug: "inbox", label: "Inbox" },
  { slug: "settings", label: "Settings" },
] as const;

export type AppSlug = (typeof apps)[number]["slug"];
export type Target = AppSlug | "suite";

export const targets: Target[] = ["suite", ...apps.map((a) => a.slug)];

export const label = (t: Target) =>
  t === "suite" ? "Pock (whole suite)" : apps.find((a) => a.slug === t)!.label;

export const shortLabel = (t: Target) =>
  t === "suite" ? "Pock" : apps.find((a) => a.slug === t)!.label;

export type Entry = { since: string; until?: string; message?: string };
export type PlannedEntry = { at: string; until?: string; message?: string };
export type Switch = {
  suite?: Entry;
  apps?: Partial<Record<AppSlug, Entry>>;
  planned?: { suite?: PlannedEntry; apps?: Partial<Record<AppSlug, PlannedEntry>> };
};

type Owner = AppSlug | "shell";

/** infra/writers.ts, copied. */
export const writers: Record<
  Owner,
  { subscribers: { name: string; buffered: boolean }[]; jobs: string[] }
> = {
  worker: { subscribers: [{ name: "WorkerSubscriber", buffered: true }], jobs: ["WorkerOutboxSweep"] },
  account: { subscribers: [{ name: "AccountSubscriber", buffered: true }], jobs: ["AccountOutboxSweep"] },
  home: { subscribers: [{ name: "HomeSubscriber", buffered: true }], jobs: [] },
  settings: { subscribers: [{ name: "SettingsSubscriber", buffered: true }], jobs: ["SettingsOutboxSweep"] },
  inbox: { subscribers: [{ name: "InboxSubscriber", buffered: true }], jobs: [] },
  access: { subscribers: [{ name: "AccessSubscriber", buffered: true }], jobs: [] },
  service: { subscribers: [{ name: "ServiceSubscriber", buffered: false }], jobs: ["ServiceRetention"] },
  shell: { subscribers: [{ name: "NudgeForwarder", buffered: false }], jobs: [] },
  holidays: { subscribers: [], jobs: [] },
  entities: { subscribers: [{ name: "EntitiesSubscriber", buffered: true }], jobs: ["EntitiesOutboxSweep"] },
};

export type Subscriber = { name: string; owner: Owner; buffered: boolean };
export const subscribers: Subscriber[] = Object.entries(writers).flatMap(
  ([owner, w]) => w.subscribers.map((s) => ({ ...s, owner: owner as Owner })),
);

export type Call = { service: "SSM" | "Lambda"; text: string };
export type LogEntry = { at: string; action: string; calls: Call[]; notes: string[] };

export type Stage = {
  name: string;
  sw: Switch;
  /**
   * Each buffered subscriber's event source mapping, enabled or not, by
   * name; absent when the stage has none (an External App not re-vendored,
   * or the platform not deployed there).
   */
  mappings: Record<string, boolean | undefined>;
  log: LogEntry[];
};

export const parameter = (stage: string) => `/poc/${stage}/platform/maintenance`;

// --- reading ---------------------------------------------------------------

export const entryOf = (sw: Switch, t: Target) =>
  t === "suite" ? sw.suite : sw.apps?.[t];
export const plannedOf = (sw: Switch, t: Target) =>
  t === "suite" ? sw.planned?.suite : sw.planned?.apps?.[t];

/** Whether `owner` is shut: by the suite's entry, or its own. */
export const underMaintenance = (sw: Switch, owner: Owner | "suite") =>
  owner === "suite" ? !!sw.suite : !!sw.suite || (owner !== "shell" && !!sw.apps?.[owner]);

export type Status =
  | { kind: "open" }
  | { kind: "announced"; entry: PlannedEntry; due: boolean }
  | { kind: "shut"; entry: Entry; bySuite: boolean };

/** What Users see of `t` now: shut (its own entry, or the suite's), announced, or open. */
export function statusOf(sw: Switch, t: Target, now: Date): Status {
  const own = entryOf(sw, t);
  if (own) return { kind: "shut", entry: own, bySuite: false };
  if (t !== "suite" && sw.suite) return { kind: "shut", entry: sw.suite, bySuite: true };
  const p = plannedOf(sw, t);
  if (p) return { kind: "announced", entry: p, due: new Date(p.at) <= now };
  return { kind: "open" };
}

/** The buffered subscribers a command on `t` pauses or resumes. */
export const targeted = (t: Target) =>
  subscribers.filter((s) => s.buffered && (t === "suite" || s.owner === t));

/** What a target's writers do while it's shut, in a line each. */
export function writersOf(t: Target) {
  const owners: Owner[] = t === "suite" ? (Object.keys(writers) as Owner[]) : [t];
  return owners.flatMap((o) => [
    ...writers[o].subscribers.map((s) =>
      s.buffered ? `${s.name} pauses: events wait in its queue` : `${s.name} drops what reaches it`,
    ),
    ...writers[o].jobs.map((j) => `${j} skips its runs`),
  ]);
}

export type Warning = { target?: Target; text: string; tone: "warn" | "danger" };

const day = 86_400_000;

/** What `status` warns about, and what it flags as disagreeing. */
export function warnings(stage: Stage, now: Date): Warning[] {
  const out: Warning[] = [];
  for (const t of targets) {
    const e = entryOf(stage.sw, t);
    if (e) {
      const days = Math.floor((now.getTime() - new Date(e.since).getTime()) / day);
      if (days >= 7)
        out.push({
          target: t,
          tone: "danger",
          text: `${shortLabel(t)} has been under Maintenance for ${days} days: its events wait in SQS for 14 at most.`,
        });
      if (e.until && new Date(e.until) < now)
        out.push({
          target: t,
          tone: "warn",
          text: `${shortLabel(t)} was expected back ${ago(e.until, now)}: reopen it, or set a new end.`,
        });
    }
    const p = plannedOf(stage.sw, t);
    if (p && new Date(p.at) <= now && !underMaintenance(stage.sw, t === "suite" ? "suite" : t))
      out.push({
        target: t,
        tone: "warn",
        text: `${shortLabel(t)}’s Planned Maintenance was due ${ago(p.at, now)}. Nothing starts by itself: shut it, or withdraw the announcement.`,
      });
  }
  for (const s of subscribers.filter((s) => s.buffered)) {
    const enabled = stage.mappings[s.name];
    const shut = underMaintenance(stage.sw, s.owner);
    if (enabled === undefined)
      out.push({
        target: s.owner === "shell" ? "suite" : s.owner,
        tone: "danger",
        text: `${s.name} has no event source mapping on ${stage.name}, so it can’t be paused: ${remedy(s, stage.name)}.`,
      });
    else if (enabled === shut)
      out.push({
        target: s.owner === "shell" ? "suite" : s.owner,
        tone: "danger",
        text: enabled
          ? `${s.name} is running though ${ownerLabel(s.owner)} is under Maintenance.`
          : `${s.name} is paused though ${ownerLabel(s.owner)} is open: its events are waiting.`,
      });
  }
  return out;
}

/** How a subscriber with no mapping on `stage` gets one, as the script says. */
export const remedy = (s: Subscriber, stage: string) =>
  s.owner !== "shell" && apps.find((a) => a.slug === s.owner && "external" in a)
    ? `re-vendor ${label(s.owner)} (npm run vendor in external/${s.owner}) and deploy it to ${stage}`
    : `deploy the platform to ${stage} first`;

/** One writer as `status` reports it. */
export type WriterRow = {
  name: string;
  owner: Owner;
  kind: "subscriber" | "job";
  buffered: boolean;
  /**
   * running/paused: a buffered subscriber's mapping; missing: it has none;
   * dropping/live: an unbuffered subscriber, by whether its owner is shut;
   * skipping/scheduled: a job, likewise.
   */
  state: "running" | "paused" | "missing" | "dropping" | "live" | "skipping" | "scheduled";
  /** Whether its mapping disagrees with the switch, or is missing. */
  flagged: boolean;
};

/** Every writer on `stage`, with what `status` says of it. */
export function writerRows(stage: Stage): WriterRow[] {
  return (Object.keys(writers) as Owner[]).flatMap((owner) => {
    const shut = underMaintenance(stage.sw, owner);
    return [
      ...writers[owner].subscribers.map((s): WriterRow => {
        if (!s.buffered)
          return { ...s, owner, kind: "subscriber", state: shut ? "dropping" : "live", flagged: false };
        const enabled = stage.mappings[s.name];
        return {
          ...s,
          owner,
          kind: "subscriber",
          state: enabled === undefined ? "missing" : enabled ? "running" : "paused",
          flagged: enabled === undefined || enabled === shut,
        };
      }),
      ...writers[owner].jobs.map(
        (name): WriterRow => ({
          name,
          owner,
          kind: "job",
          buffered: false,
          state: shut ? "skipping" : "scheduled",
          flagged: false,
        }),
      ),
    ];
  });
}

export const ownerLabel = (o: Owner) => (o === "shell" ? "Shell" : label(o));

// --- writing ---------------------------------------------------------------

export type Command =
  | { kind: "on"; target: Target; until?: string; message?: string }
  | { kind: "off"; target: Target }
  | { kind: "announce"; target: Target; at: string; until?: string; message?: string }
  | { kind: "unannounce"; target: Target }
  | { kind: "resync"; name: string; enabled: boolean };

/** Why `c` would be refused, or undefined. Mirrors the script's checks. */
export function refusal(c: Command, now: Date): string | undefined {
  if (c.kind === "announce") {
    if (!c.at || Number.isNaN(Date.parse(c.at))) return "Give a start time.";
    if (new Date(c.at) <= now) return "The start must be ahead.";
    if (c.until && new Date(c.until) <= new Date(c.at)) return "The end must be after the start.";
  }
  if (c.kind === "on" && c.until && new Date(c.until) <= now) return "The end must be ahead.";
  return undefined;
}

const clone = <T,>(x: T): T => structuredClone(x);

function put(sw: Switch, t: Target, e: Entry | undefined) {
  if (t === "suite") {
    if (e) sw.suite = e;
    else delete sw.suite;
  } else {
    sw.apps ??= {};
    if (e) sw.apps[t] = e;
    else delete sw.apps[t];
    if (Object.keys(sw.apps).length === 0) delete sw.apps;
  }
}

function putPlanned(sw: Switch, t: Target, p: PlannedEntry | undefined) {
  sw.planned ??= {};
  if (t === "suite") {
    if (p) sw.planned.suite = p;
    else delete sw.planned.suite;
  } else {
    sw.planned.apps ??= {};
    if (p) sw.planned.apps[t] = p;
    else delete sw.planned.apps[t];
    if (Object.keys(sw.planned.apps).length === 0) delete sw.planned.apps;
  }
  if (Object.keys(sw.planned).length === 0) delete sw.planned;
}

const tidy = (o: Record<string, string | undefined>) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== ""));

/** What running `c` on `stage` leaves, with the calls it made. */
export function run(stage: Stage, c: Command, now: Date): Stage {
  const next = clone(stage);
  const calls: Call[] = [];
  const notes: string[] = [];
  const name = parameter(stage.name);
  const writeSwitch = () => {
    if (JSON.stringify(next.sw) !== JSON.stringify(stage.sw))
      calls.push({ service: "SSM", text: `PutParameter ${name}` });
    else notes.push("The switch was already so: not written.");
  };
  const setMapping = (s: Subscriber, enabled: boolean) => {
    if (next.mappings[s.name] === undefined) {
      notes.push(`No event source mapping for ${s.name}: ${remedy(s, stage.name)}.`);
      return;
    }
    if (next.mappings[s.name] === enabled) return;
    next.mappings[s.name] = enabled;
    calls.push({
      service: "Lambda",
      text: `UpdateEventSourceMapping ${s.name} Enabled=${enabled}`,
    });
  };
  let action = "";

  switch (c.kind) {
    case "on": {
      const p = plannedOf(next.sw, c.target);
      const old = entryOf(next.sw, c.target);
      put(next.sw, c.target, {
        since: old?.since ?? now.toISOString(),
        ...tidy({
          until: c.until || old?.until || p?.until,
          message: c.message || old?.message || p?.message,
        }),
      } as Entry);
      if (p) {
        putPlanned(next.sw, c.target, undefined);
        notes.push("Cleared its announcement, carrying its end and message.");
      }
      writeSwitch();
      for (const s of targeted(c.target)) setMapping(s, false);
      action = `Shut ${label(c.target)}`;
      break;
    }
    case "off": {
      put(next.sw, c.target, undefined);
      for (const s of targeted(c.target))
        if (!underMaintenance(next.sw, s.owner)) setMapping(s, true);
      // Resume, then clear: put the switch call after the mapping calls.
      writeSwitch();
      action = `Reopen ${label(c.target)}`;
      break;
    }
    case "announce": {
      putPlanned(next.sw, c.target, { at: c.at, ...tidy({ until: c.until, message: c.message }) } as PlannedEntry);
      writeSwitch();
      if (underMaintenance(next.sw, c.target === "suite" ? "suite" : c.target))
        notes.push(`${shortLabel(c.target)} is under Maintenance now: its banner shows once it’s reopened.`);
      action = `Announce maintenance of ${label(c.target)}`;
      break;
    }
    case "unannounce": {
      putPlanned(next.sw, c.target, undefined);
      writeSwitch();
      action = `Withdraw the announcement for ${label(c.target)}`;
      break;
    }
    case "resync": {
      const s = subscribers.find((x) => x.name === c.name)!;
      setMapping(s, c.enabled);
      action = `${c.enabled ? "Resume" : "Pause"} ${c.name}`;
      break;
    }
  }
  next.log = [{ at: now.toISOString(), action, calls, notes }, ...stage.log];
  return next;
}

// --- time ------------------------------------------------------------------

const fmtDay: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" };
const fmtClock: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit" };

/** "Tue 15 Dec, 18:00", in the browser's zone; the time alone on `after`'s day. */
export function when(iso: string, after?: string) {
  const d = new Date(iso);
  const same = after && new Date(after).toDateString() === d.toDateString();
  return d.toLocaleString(undefined, same ? fmtClock : { ...fmtDay, ...fmtClock });
}

function span(ms: number) {
  const m = Math.round(Math.abs(ms) / 60_000);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h} h${m % 60 ? ` ${m % 60} min` : ""}`;
  return `${Math.floor(h / 24)} days`;
}
export const ago = (iso: string, now: Date) => `${span(now.getTime() - new Date(iso).getTime())} ago`;
export const fromNow = (iso: string, now: Date) => {
  const ms = new Date(iso).getTime() - now.getTime();
  return ms >= 0 ? `in ${span(ms)}` : `${span(ms)} ago`;
};

/** A <input type=datetime-local> value as ISO, and back. */
export const fromLocal = (v: string) => (v ? new Date(v).toISOString() : undefined);
export const toLocal = (iso?: string) => {
  if (!iso) return "";
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

// --- sample stages ---------------------------------------------------------

/** Two stages in believable states, as of `now`. */
export function seed(now: Date): Record<string, Stage> {
  const h = (n: number) => new Date(now.getTime() + n * 3_600_000).toISOString();
  const allOn = () => Object.fromEntries(subscribers.filter((s) => s.buffered).map((s) => [s.name, true]));
  const production: Stage = {
    name: "production",
    sw: {
      apps: {
        entities: {
          since: h(-26),
          until: h(6),
          message: "We’re moving Pay groups to their new structure. Schedules will be back this afternoon.",
        },
      },
      planned: {
        suite: {
          at: h(4 * 24 + 6),
          until: h(4 * 24 + 8),
          message: "We’re upgrading the database. Save your work before then.",
        },
        apps: { holidays: { at: h(-1), until: h(2) } },
      },
    },
    mappings: { ...allOn(), EntitiesSubscriber: false, AccountSubscriber: false },
    log: [],
  };
  const qa: Stage = {
    name: "qa",
    sw: { apps: { worker: { since: h(-9 * 24), message: "Rehearsing the Worker migration." } } },
    // Legal Entities hasn't been re-vendored and deployed to qa since its
    // subscriber moved onto a queue.
    mappings: { ...allOn(), WorkerSubscriber: false, EntitiesSubscriber: undefined },
    log: [],
  };
  return { production, qa };
}
