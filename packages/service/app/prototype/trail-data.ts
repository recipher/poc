// PROTOTYPE, throw away: fake Users, Sessions and Page views for the Trail
// page prototype (issue #330). Nothing here reads a database.

export type Via = "open" | "bridge" | "navigation" | "link" | "history" | "app";

export interface PageView {
  id: string;
  tab: string;
  app: string;
  /** Unmigrated Applications leave the Shell: Location is their address. */
  unmigrated?: boolean;
  location: string;
  title: string;
  via: Via;
  time: string; // ISO, browser clock
}

export interface Session {
  sid: string;
  sub: string;
  impersonator?: string;
  start: string;
  /** Undefined while the Session is still live. */
  end?: string;
  ended?: "signed out" | "expired";
  pageViews: PageView[];
}

export interface User {
  sub: string;
  name: string;
  email: string;
}

export const users: User[] = [
  { sub: "auth0|6571a2", name: "Ana Ruiz", email: "ana.ruiz@example.com" },
  { sub: "auth0|6571b9", name: "Ben Okafor", email: "ben@example.com" },
  { sub: "auth0|6571c4", name: "Chloe Martin", email: "chloe.m@example.com" },
];

export const appNames: Record<string, string> = {
  home: "Home",
  worker: "Worker",
  account: "Account",
  access: "Access",
  settings: "Settings",
  inbox: "Inbox",
  service: "Service",
  holidays: "Holidays",
  payroll: "Payroll (legacy)",
};

let n = 0;
function pv(
  tab: string,
  time: string,
  app: string,
  location: string,
  title: string,
  via: Via,
  unmigrated = false,
): PageView {
  n += 1;
  return {
    id: `pv${n}`,
    tab,
    app,
    location,
    title,
    via,
    time: `2026-12-07T${time}Z`,
    unmigrated,
  };
}

// Ana's busy morning: two tabs, a Bridge arrival, a long gap, a redacted
// token, and leaving for an Unmigrated Application.
const anaMorning: PageView[] = [
  pv("t1", "09:02:11", "home", "/", "Home", "open"),
  pv("t1", "09:02:40", "worker", "/workers?q=okafor", "Workers", "navigation"),
  pv("t1", "09:02:58", "worker", "/workers/481", "Ben Okafor · Worker", "app"),
  pv("t1", "09:03:30", "worker", "/workers/481?tab=documents", "Ben Okafor · Documents", "app"),
  pv("t1", "09:04:05", "account", "/accounts/77", "Northwind Ltd · Account", "link"),
  pv("t2", "09:04:20", "account", "/accounts/77/workers", "Northwind Ltd · Workers", "bridge"),
  pv("t1", "09:05:12", "worker", "/workers/481?tab=documents", "Ben Okafor · Documents", "history"),
  pv("t2", "09:06:01", "holidays", "/requests?year=2026", "Holiday requests", "navigation"),
  pv("t2", "09:06:44", "holidays", "/requests/2026-118", "Request 2026-118", "app"),
  // 31 minute gap
  pv("t1", "09:37:50", "settings", "/email/confirm?token=redacted", "Confirm your email", "open"),
  pv("t1", "09:38:02", "settings", "/", "Settings", "app"),
  pv("t1", "09:39:15", "inbox", "/", "Inbox (3)", "navigation"),
  pv("t1", "09:39:40", "payroll", "https://payroll.example.com/run/2026-12", "Payroll", "navigation", true),
];

const anaYesterday: PageView[] = [
  pv("t9", "16:10:00", "home", "/", "Home", "open"),
  pv("t9", "16:10:30", "access", "/users?q=chloe", "Access", "navigation"),
  pv("t9", "16:11:02", "access", "/users/6571c4", "Chloe Martin · Access", "app"),
].map((p) => ({ ...p, time: p.time.replace("12-07", "12-06") }));

const benSession: PageView[] = [
  pv("b1", "11:00:05", "worker", "/workers/481", "Ben Okafor · Worker", "bridge"),
  pv("b1", "11:00:44", "worker", "/workers/481#notes", "Ben Okafor · Worker", "app"),
  pv("b1", "11:01:20", "home", "/", "Home", "navigation"),
];

// Local dev only: an Administrator Impersonating Chloe.
const chloeImpersonated: PageView[] = [
  pv("c1", "14:20:00", "home", "/", "Home", "open"),
  pv("c1", "14:20:31", "settings", "/", "Settings", "navigation"),
  pv("c1", "14:21:10", "settings", "/notifications", "Notification settings", "app"),
];

export const sessions: Session[] = [
  {
    sid: "s-9f2c41e0",
    sub: "auth0|6571a2",
    start: "2026-12-07T09:01:58Z",
    pageViews: anaMorning,
  },
  {
    sid: "s-77ab03d1",
    sub: "auth0|6571a2",
    start: "2026-12-06T16:09:47Z",
    end: "2026-12-06T16:40:12Z",
    ended: "signed out",
    pageViews: anaYesterday,
  },
  {
    sid: "s-1c0de5a9",
    sub: "auth0|6571b9",
    start: "2026-12-07T10:59:51Z",
    end: "2026-12-07T19:00:00Z",
    ended: "expired",
    pageViews: benSession,
  },
  {
    sid: "s-4e11aa02",
    sub: "auth0|6571c4",
    impersonator: "auth0|6571a2",
    start: "2026-12-07T14:19:40Z",
    end: "2026-12-07T14:25:00Z",
    ended: "signed out",
    pageViews: chloeImpersonated,
  },
];

export const userBySub = (sub: string) => users.find((u) => u.sub === sub);

export function sessionsFor(sub: string) {
  return sessions
    .filter((s) => s.sub === sub || s.impersonator === sub)
    .sort((a, b) => b.start.localeCompare(a.start));
}

export function findUsers(q: string) {
  const query = q.trim().toLowerCase();
  if (!query) return [];
  return users.filter(
    (u) =>
      u.name.toLowerCase().includes(query) ||
      u.email.toLowerCase().includes(query) ||
      u.sub.toLowerCase().includes(query),
  );
}

export const clock = (iso: string) => iso.slice(11, 19);
export const day = (iso: string) => iso.slice(0, 10);
export const minutes = (a: string, b: string) =>
  Math.round((Date.parse(b) - Date.parse(a)) / 60000);

/** A gap worth marking in a Trail, in minutes. */
export const GAP = 10;

export const viaLabel: Record<Via, string> = {
  open: "Opened",
  bridge: "Own URL",
  navigation: "Navigation",
  link: "Link",
  history: "Back/forward",
  app: "In App",
};
