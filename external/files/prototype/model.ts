/** PROTOTYPE (#1303), throwaway: Files' records, in memory, and who sees what of them. */

export const now = "2026-12-27T10:00";

export type Kind =
  | "payroll input"
  | "payroll result"
  | "payslip"
  | "contract"
  | "identity document"
  | "bank details"
  | "other";
export const kinds: Kind[] = [
  "payroll input",
  "payroll result",
  "payslip",
  "contract",
  "identity document",
  "bank details",
  "other",
];
const shortKept: Kind[] = ["identity document", "bank details", "other"];
export const keptDays = (files: { kind?: Kind }[]) =>
  files.some((f) => f.kind && shortKept.includes(f.kind)) ? 30 : 90;

export type Status =
  "Checking" | "Available" | "Refused" | "Recalled" | "Expired" | "Erased";
export type RecallReason =
  "Wrong recipient" | "Wrong file" | "No longer needed";

export interface LegalEntity {
  id: string;
  name: string;
  country: string;
  team: string;
}
export interface Counterparty {
  id: string;
  type: "Payroll provider" | "Account" | "Worker";
  name: string;
  /** What tells it from another of the same name. */
  detail: string;
  country: string;
  legalEntityIds: string[];
  people: { name: string; email: string; role: string }[];
}
export interface TransferFile {
  name: string;
  kind: Kind;
  size: string;
  problem?: string;
}
export interface Download {
  file: number;
  who: string;
  email: string;
  side: "sending" | "receiving";
  at: string;
  /** They have since left that side. */
  left?: boolean;
}
export interface Transfer {
  id: string;
  /** out: from our Operations team. in: from the Counterparty. */
  dir: "out" | "in";
  counterpartyId: string;
  legalEntityId?: string;
  team?: string;
  title: string;
  message?: string;
  files: TransferFile[];
  status: Status;
  sentAt: string;
  sentBy: string;
  expires: string;
  requestId?: string;
  /** Whether it ever became Available. */
  wasAvailable: boolean;
  ended?: { at: string; by: string; reason?: string; note?: string };
  reported?: { at: string; by: string; note?: string };
  answered?: { at: string; by: string; note?: string };
  misdelivery?: { at: string; by: string; reason: string };
  confirmed: { who: string; at: string }[];
  /** Who has said they can't confirm it, and why: the note is for Administrators. */
  unable?: { who: string; at: string; note: string }[];
  /** Whose copies an Administrator has settled outside Files, and how. */
  settled?: { who: string; at: string; by: string; note: string }[];
  downloads: Download[];
}
export interface FileRequest {
  id: string;
  counterpartyId: string;
  legalEntityId: string;
  title: string;
  kinds: Kind[];
  due?: string;
  status: "Open" | "Completed" | "Cancelled";
  madeAt: string;
  madeBy: string;
}

export const legalEntities: LegalEntity[] = [
  {
    id: "bw",
    name: "Brightwater UK Ltd",
    country: "United Kingdom",
    team: "UK Operations",
  },
  {
    id: "int",
    name: "Recipher Employment UK Ltd",
    country: "United Kingdom",
    team: "UK Operations",
  },
  {
    id: "hal",
    name: "Halden GmbH",
    country: "Germany",
    team: "DACH Operations",
  },
];
export const counterparties: Counterparty[] = [
  {
    id: "northway",
    type: "Payroll provider",
    name: "Northway Payroll",
    detail: "Runs payroll for 2 of our legal entities",
    country: "United Kingdom",
    legalEntityIds: ["bw", "int"],
    people: [
      { name: "Sam Okafor", email: "sam@northway.example", role: "Member" },
      { name: "Lena Fischer", email: "lena@northway.example", role: "Member" },
    ],
  },
  {
    id: "paylane",
    type: "Payroll provider",
    name: "Paylane",
    detail: "Runs payroll for 1 of our legal entities",
    country: "Ireland",
    legalEntityIds: ["int"],
    people: [],
  },
  {
    id: "brightwater",
    type: "Account",
    name: "Brightwater",
    detail: "dana@brightwater.example",
    country: "United Kingdom",
    legalEntityIds: ["bw"],
    people: [
      {
        name: "Dana Whitlock",
        email: "dana@brightwater.example",
        role: "Account Owner",
      },
      {
        name: "Tom Reyes",
        email: "tom@brightwater.example",
        role: "Payroll manager",
      },
    ],
  },
  {
    id: "elena",
    type: "Worker",
    name: "Elena Rossi",
    detail: "elena.rossi@mail.example · Fernhill",
    country: "United Kingdom",
    legalEntityIds: ["int"],
    people: [
      {
        name: "Elena Rossi",
        email: "elena.rossi@mail.example",
        role: "Worker",
      },
    ],
  },
  {
    id: "elena2",
    type: "Worker",
    name: "Elena Rossi",
    detail: "e.rossi@brightwater.example · Brightwater",
    country: "United Kingdom",
    legalEntityIds: ["bw"],
    people: [
      {
        name: "Elena Rossi",
        email: "e.rossi@brightwater.example",
        role: "Worker",
      },
    ],
  },
  {
    id: "marcus",
    type: "Worker",
    name: "Marcus Bell",
    detail: "marcus@brightwater.example · Brightwater",
    country: "United Kingdom",
    legalEntityIds: ["bw"],
    people: [
      {
        name: "Marcus Bell",
        email: "marcus@brightwater.example",
        role: "Worker",
      },
    ],
  },
  {
    id: "fernhill",
    type: "Account",
    name: "Fernhill",
    detail: "ops@fernhill.example",
    country: "United Kingdom",
    legalEntityIds: [],
    people: [
      {
        name: "Ruth Adeyemi",
        email: "ops@fernhill.example",
        role: "Account Owner",
      },
    ],
  },
  {
    id: "kanton",
    type: "Payroll provider",
    name: "Kanton Lohn",
    detail: "Runs payroll for 1 of our legal entities",
    country: "Germany",
    legalEntityIds: ["hal"],
    people: [
      { name: "Jonas Weber", email: "jonas@kanton.example", role: "Member" },
    ],
  },
];

export type PersonaId = "ops" | "admin" | "provider" | "account" | "worker";
export interface Persona {
  id: PersonaId;
  label: string;
  name: string;
  email: string;
  staff: boolean;
  administrator: boolean;
  team?: string;
  counterpartyId?: string;
  apps: string[];
}
export const personas: Persona[] = [
  {
    id: "ops",
    label: "Operations team member",
    name: "Priya Shah",
    email: "priya@recipher.example",
    staff: true,
    administrator: false,
    team: "UK Operations",
    apps: ["files"],
  },
  {
    id: "admin",
    label: "Administrator, not a member",
    name: "Morgan Ellis",
    email: "morgan@recipher.example",
    staff: true,
    administrator: true,
    apps: [
      "worker",
      "time",
      "account",
      "holidays",
      "entities",
      "track",
      "files",
      "access",
      "service",
      "payroll",
    ],
  },
  {
    id: "provider",
    label: "Payroll provider member",
    name: "Sam Okafor",
    email: "sam@northway.example",
    staff: false,
    administrator: false,
    counterpartyId: "northway",
    apps: ["entities", "files"],
  },
  {
    id: "account",
    label: "Account Owner",
    name: "Dana Whitlock",
    email: "dana@brightwater.example",
    staff: false,
    administrator: false,
    counterpartyId: "brightwater",
    apps: ["worker", "time", "account", "entities", "track", "files"],
  },
  {
    id: "worker",
    label: "Worker",
    name: "Elena Rossi",
    email: "elena.rossi@mail.example",
    staff: false,
    administrator: false,
    counterpartyId: "elena",
    apps: ["worker", "time", "files"],
  },
];

const base = {
  confirmed: [],
  downloads: [],
  wasAvailable: true,
  team: "UK Operations",
};
const sam = {
  who: "Sam Okafor",
  email: "sam@northway.example",
  side: "receiving" as const,
};
const priya = {
  who: "Priya Shah",
  email: "priya@recipher.example",
  side: "receiving" as const,
};

export const initialTransfers: Transfer[] = [
  {
    ...base,
    id: "t11",
    dir: "in",
    counterpartyId: "northway",
    legalEntityId: "int",
    wasAvailable: false,
    title: "December results, Recipher Employment",
    files: [
      { name: "REUK-dec-results.xlsx", kind: "payroll result", size: "1.8 MB" },
    ],
    status: "Checking",
    sentAt: "2026-12-27T09:59",
    sentBy: "Lena Fischer",
    expires: "2027-03-27",
  },
  {
    ...base,
    id: "t5",
    dir: "out",
    counterpartyId: "northway",
    legalEntityId: "bw",
    title: "November corrections",
    message: "Three corrections to rerun before the 5th.",
    files: [
      { name: "nov-corrections.xlsx", kind: "payroll input", size: "240 KB" },
    ],
    status: "Available",
    sentAt: "2026-12-26T16:10",
    sentBy: "Priya Shah",
    expires: "2027-03-26",
    reported: {
      at: "2026-12-26T18:42",
      by: "Lena Fischer",
      note: "These employees aren't on any payroll we run.",
    },
    downloads: [
      {
        file: 0,
        who: "Lena Fischer",
        email: "lena@northway.example",
        side: "receiving",
        at: "2026-12-26T18:30",
      },
    ],
  },
  {
    ...base,
    id: "t2",
    dir: "in",
    counterpartyId: "northway",
    legalEntityId: "bw",
    requestId: "r0",
    title: "December payroll results",
    message: "Final figures. Two leavers are on the second sheet.",
    files: [
      { name: "BW-dec-results.xlsx", kind: "payroll result", size: "2.1 MB" },
      { name: "BW-dec-payslips.zip", kind: "payslip", size: "14.6 MB" },
      { name: "BW-dec-journal.csv", kind: "payroll result", size: "88 KB" },
    ],
    status: "Available",
    sentAt: "2026-12-26T15:20",
    sentBy: "Sam Okafor",
    expires: "2027-03-26",
  },
  {
    ...base,
    id: "t15",
    dir: "in",
    counterpartyId: "brightwater",
    legalEntityId: "bw",
    requestId: "r3",
    title: "Overtime and bonuses",
    files: [
      { name: "overtime-dec.xlsx", kind: "payroll input", size: "64 KB" },
    ],
    status: "Available",
    sentAt: "2026-12-24T11:05",
    sentBy: "Tom Reyes",
    expires: "2027-03-24",
    downloads: [{ file: 0, ...priya, at: "2026-12-24T13:40" }],
  },
  {
    ...base,
    id: "t1",
    dir: "out",
    counterpartyId: "northway",
    legalEntityId: "bw",
    title: "December payroll inputs",
    message: "Inputs for the December run. Overtime is on its own sheet.",
    files: [
      { name: "BW-dec-inputs.xlsx", kind: "payroll input", size: "1.2 MB" },
      {
        name: "BW-dec-starters-leavers.csv",
        kind: "payroll input",
        size: "12 KB",
      },
    ],
    status: "Available",
    sentAt: "2026-12-15T09:30",
    sentBy: "Priya Shah",
    expires: "2027-03-15",
    downloads: [
      { file: 0, ...sam, at: "2026-12-15T10:02" },
      {
        file: 0,
        who: "Lena Fischer",
        email: "lena@northway.example",
        side: "receiving",
        at: "2026-12-16T08:15",
      },
      { file: 0, ...priya, side: "sending", at: "2026-12-17T12:00" },
    ],
  },
  {
    ...base,
    id: "t3",
    dir: "out",
    counterpartyId: "elena",
    legalEntityId: "int",
    title: "Your employment contract",
    message: "Please check it and keep a copy.",
    files: [
      { name: "employment-contract.pdf", kind: "contract", size: "410 KB" },
    ],
    status: "Available",
    sentAt: "2026-10-02T14:00",
    sentBy: "Noah Lind",
    expires: "2026-12-31",
  },
  {
    ...base,
    id: "t7",
    dir: "in",
    counterpartyId: "elena",
    legalEntityId: "int",
    requestId: "r2",
    wasAvailable: false,
    title: "Passport and bank letter",
    files: [
      {
        name: "passport.pdf",
        kind: "identity document",
        size: "3.2 MB",
        problem: "It has a password",
      },
      { name: "bank-letter.jpg", kind: "bank details", size: "1.1 MB" },
    ],
    status: "Refused",
    sentAt: "2026-12-22T19:12",
    sentBy: "Elena Rossi",
    expires: "2027-01-21",
    ended: {
      at: "2026-12-22T19:14",
      by: "Files",
      reason: "passport.pdf has a password",
    },
  },
  {
    ...base,
    id: "t6",
    dir: "out",
    counterpartyId: "elena",
    legalEntityId: "int",
    title: "November payslip",
    files: [{ name: "rossi-nov-payslip.pdf", kind: "payslip", size: "96 KB" }],
    status: "Recalled",
    sentAt: "2026-12-23T10:00",
    sentBy: "Noah Lind",
    expires: "2027-03-23",
    ended: {
      at: "2026-12-23T15:30",
      by: "Priya Shah",
      reason: "Wrong recipient",
      note: "Meant for the Elena Rossi at Brightwater.",
    },
    misdelivery: {
      at: "2026-12-23T15:30",
      by: "Priya Shah",
      reason: "Wrong recipient",
    },
    downloads: [
      {
        file: 0,
        who: "Elena Rossi",
        email: "elena.rossi@mail.example",
        side: "receiving",
        at: "2026-12-23T12:20",
      },
    ],
  },
  {
    ...base,
    id: "t8",
    dir: "out",
    counterpartyId: "northway",
    legalEntityId: "bw",
    title: "Marcus Bell starter pack",
    files: [
      { name: "bell-passport.pdf", kind: "identity document", size: "2.4 MB" },
      { name: "bell-bank-details.pdf", kind: "bank details", size: "130 KB" },
    ],
    status: "Recalled",
    sentAt: "2026-12-09T09:00",
    sentBy: "Noah Lind",
    expires: "2027-01-08",
    ended: { at: "2026-12-10T11:20", by: "Noah Lind", reason: "Wrong file" },
    misdelivery: {
      at: "2026-12-10T11:20",
      by: "Noah Lind",
      reason: "Wrong file",
    },
    confirmed: [{ who: "Lena Fischer", at: "2026-12-10T14:05" }],
    downloads: [
      {
        file: 0,
        who: "Lena Fischer",
        email: "lena@northway.example",
        side: "receiving",
        at: "2026-12-09T10:11",
      },
      {
        file: 0,
        who: "Ines Costa",
        email: "ines.costa@northway.example",
        side: "receiving",
        at: "2026-12-09T16:45",
        left: true,
      },
      {
        file: 1,
        who: "Ines Costa",
        email: "ines.costa@northway.example",
        side: "receiving",
        at: "2026-12-09T16:46",
        left: true,
      },
    ],
  },
  {
    ...base,
    id: "t14",
    dir: "out",
    counterpartyId: "brightwater",
    legalEntityId: "bw",
    wasAvailable: false,
    title: "January calendar",
    files: [{ name: "jan-calendar.pdf", kind: "other", size: "75 KB" }],
    status: "Recalled",
    sentAt: "2026-12-18T09:00",
    sentBy: "Priya Shah",
    expires: "2027-01-17",
    ended: { at: "2026-12-18T09:01", by: "Priya Shah", reason: "Wrong file" },
  },
  {
    ...base,
    id: "t10",
    dir: "out",
    counterpartyId: "brightwater",
    legalEntityId: "bw",
    title: "August payroll results",
    files: [
      { name: "BW-aug-results.xlsx", kind: "payroll result", size: "1.9 MB" },
    ],
    status: "Expired",
    sentAt: "2026-08-28T12:00",
    sentBy: "Noah Lind",
    expires: "2026-11-26",
  },
  {
    ...base,
    id: "t12",
    dir: "out",
    counterpartyId: "marcus",
    legalEntityId: "bw",
    title: "Contract amendment",
    files: [{ name: "bell-amendment.pdf", kind: "contract", size: "220 KB" }],
    status: "Erased",
    sentAt: "2026-11-04T10:00",
    sentBy: "Noah Lind",
    expires: "2027-02-02",
    ended: {
      at: "2026-11-20T10:00",
      by: "Morgan Ellis",
      reason: "Erasure request agreed by Brightwater",
    },
  },
  {
    ...base,
    id: "t9",
    dir: "in",
    counterpartyId: "fernhill",
    team: undefined,
    title: "Onboarding documents",
    files: [{ name: "fernhill-setup.docx", kind: "other", size: "320 KB" }],
    status: "Available",
    sentAt: "2026-12-26T09:45",
    sentBy: "Ruth Adeyemi",
    expires: "2027-01-25",
  },
  {
    ...base,
    id: "t13",
    dir: "out",
    counterpartyId: "kanton",
    legalEntityId: "hal",
    team: "DACH Operations",
    title: "Dezember Eingaben",
    files: [{ name: "halden-dez.xlsx", kind: "payroll input", size: "700 KB" }],
    status: "Available",
    sentAt: "2026-12-19T08:30",
    sentBy: "Karl Brandt",
    expires: "2027-03-19",
    downloads: [
      {
        file: 0,
        who: "Jonas Weber",
        email: "jonas@kanton.example",
        side: "receiving",
        at: "2026-12-19T09:00",
      },
    ],
  },
];

export const initialRequests: FileRequest[] = [
  {
    id: "r2",
    counterpartyId: "elena",
    legalEntityId: "int",
    title: "Proof of identity and bank details",
    kinds: ["identity document", "bank details"],
    due: "2026-12-24",
    status: "Open",
    madeAt: "2026-12-14T09:00",
    madeBy: "Priya Shah",
  },
  {
    id: "r3",
    counterpartyId: "brightwater",
    legalEntityId: "bw",
    title: "December overtime and bonuses",
    kinds: ["payroll input"],
    due: "2026-12-29",
    status: "Open",
    madeAt: "2026-12-12T09:00",
    madeBy: "Priya Shah",
  },
  {
    id: "r1",
    counterpartyId: "northway",
    legalEntityId: "bw",
    title: "January payroll results",
    kinds: ["payroll result", "payslip"],
    due: "2027-01-05",
    status: "Open",
    madeAt: "2026-12-26T16:00",
    madeBy: "Priya Shah",
  },
  {
    id: "r0",
    counterpartyId: "northway",
    legalEntityId: "bw",
    title: "December payroll results",
    kinds: ["payroll result", "payslip"],
    due: "2026-12-27",
    status: "Open",
    madeAt: "2026-12-10T10:00",
    madeBy: "Noah Lind",
  },
  {
    id: "r4",
    counterpartyId: "marcus",
    legalEntityId: "bw",
    title: "Signed contract",
    kinds: ["contract"],
    status: "Completed",
    madeAt: "2026-11-02T10:00",
    madeBy: "Noah Lind",
  },
];

export const counterparty = (id: string) =>
  counterparties.find((c) => c.id === id)!;
export const legalEntity = (id?: string) =>
  legalEntities.find((l) => l.id === id);

const day = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
});
export const date = (iso: string) => day.format(new Date(iso));
export const time = (iso: string) => `${date(iso)}, ${iso.slice(11, 16)}`;
export const daysTo = (iso: string) =>
  Math.round(
    (Date.parse(iso.slice(0, 10)) - Date.parse(now.slice(0, 10))) / 864e5,
  );
export const addDays = (days: number) =>
  new Date(Date.parse(now.slice(0, 10)) + days * 864e5)
    .toISOString()
    .slice(0, 10);

/** "2 payslips", "1 contract and 1 other file". */
export function kindSummary(files: { kind: Kind }[]) {
  const counts = new Map<Kind, number>();
  for (const { kind } of files) counts.set(kind, (counts.get(kind) ?? 0) + 1);
  return [...counts]
    .map(([kind, n]) =>
      kind === "other"
        ? `${n} other ${n > 1 ? "files" : "file"}`
        : kind === "bank details"
          ? `${n} bank details`
          : `${n} ${kind}${n > 1 ? "s" : ""}`,
    )
    .join(", ");
}

/** What one persona sees of a Transfer, and may do to it (ADRs 0109, 0111, 0113, 0115). */
export function look(t: Transfer, me: Persona) {
  const cp = counterparty(t.counterpartyId);
  const team = t.legalEntityId ? legalEntity(t.legalEntityId)!.team : t.team;
  const member = me.staff && me.team !== undefined && me.team === team;
  const sending = me.staff ? t.dir === "out" : t.dir === "in";
  const adminOnly = me.administrator && !member;
  const visible = me.staff
    ? adminOnly ||
      (member &&
        (sending ||
          (t.status !== "Checking" &&
            (t.wasAvailable || t.status === "Refused"))))
    : t.counterpartyId === me.counterpartyId && (sending || t.wasAvailable);
  const hidden =
    t.status === "Erased" ||
    (!sending && !adminOnly && (t.status === "Recalled" || !!t.misdelivery));
  const from = t.dir === "out" ? (team ?? "Operations") : cp.name;
  const mine = t.downloads.filter(
    (d) => d.email === me.email && d.side === "receiving",
  );
  const ours = t.dir === "out";
  const mayAct = (sending && !adminOnly) || (me.administrator && ours);
  return {
    visible,
    sending,
    member,
    adminOnly,
    hidden,
    team,
    cp,
    /** The other side, as this persona names it. */
    other: me.staff ? cp.name : (team ?? "Operations"),
    title: hidden ? kindSummary(t.files) : t.title,
    from,
    collected: t.downloads.some((d) => d.side === "receiving"),
    canDownload:
      t.status === "Available" && !adminOnly && (sending || !t.reported),
    canRecall:
      mayAct &&
      (t.status === "Checking" || t.status === "Available") &&
      !t.reported,
    canReport:
      !sending &&
      !adminOnly &&
      !t.reported &&
      !t.misdelivery &&
      (t.status === "Available" || t.status === "Expired"),
    canAnswer: mayAct && !!t.reported,
    canMark:
      mayAct &&
      t.wasAvailable &&
      !t.misdelivery &&
      !t.reported &&
      (t.status === "Expired" || t.status === "Recalled"),
    canErase: me.administrator && t.status !== "Erased",
    mustConfirm:
      !sending &&
      !!t.misdelivery &&
      mine.length > 0 &&
      !t.confirmed.some((c) => c.who === me.name) &&
      !t.settled?.some((c) => c.who === me.name),
    unopened:
      !sending &&
      !adminOnly &&
      t.status === "Available" &&
      !t.reported &&
      !t.downloads.some((d) => d.side === "receiving"),
  };
}
export type Look = ReturnType<typeof look>;

export function seesRequest(r: FileRequest, me: Persona) {
  return me.staff
    ? me.administrator || legalEntity(r.legalEntityId)!.team === me.team
    : r.counterpartyId === me.counterpartyId;
}
export const isOverdue = (r: FileRequest) =>
  r.status === "Open" && !!r.due && daysTo(r.due) < 0;

/** Each person who downloaded a Misdelivery, and what is known of their copies. */
export function copies(t: Transfer) {
  const people = new Map<string, Download>();
  for (const d of t.downloads)
    if (d.side === "receiving" && !people.has(d.email)) people.set(d.email, d);
  return [...people.values()].map((d) => ({
    ...d,
    confirmedAt: t.confirmed.find((c) => c.who === d.who)?.at,
    unable: t.unable?.find((c) => c.who === d.who),
    settled: t.settled?.find((c) => c.who === d.who),
  }));
}

/** The Notifications each persona has, never with a title or File kind (ADR 0116), and where each opens. */
export const notifications: Record<
  PersonaId,
  { text: string; view: string; id?: string }[]
> = {
  ops: [
    {
      text: "Northway Payroll says a transfer isn't for them",
      view: "transfer",
      id: "t5",
    },
    {
      text: "Northway Payroll sent you 3 files for Brightwater UK Ltd",
      view: "transfer",
      id: "t2",
    },
    {
      text: "Elena Rossi hasn't answered a file request that was due on 24 Dec",
      view: "request",
      id: "r2",
    },
  ],
  admin: [
    {
      text: "Northway Payroll says a transfer isn't for them",
      view: "transfer",
      id: "t5",
    },
    {
      text: "A transfer to Elena Rossi was a misdelivery",
      view: "misdeliveries",
      id: "t6",
    },
    {
      text: "Fernhill sent 1 file that has no operations team",
      view: "transfer",
      id: "t9",
    },
  ],
  provider: [
    {
      text: "UK Operations asked you for files by 5 Jan",
      view: "request",
      id: "r1",
    },
    {
      text: "UK Operations sent you 1 file (since reported)",
      view: "transfer",
      id: "t5",
    },
    {
      text: "UK Operations sent you 2 files (since recalled)",
      view: "transfer",
      id: "t8",
    },
  ],
  account: [
    {
      text: "UK Operations asked you for files by 29 Dec",
      view: "request",
      id: "r3",
    },
    {
      text: "UK Operations sent you 1 file (since expired)",
      view: "transfer",
      id: "t10",
    },
  ],
  worker: [
    {
      text: "Please delete your copies of files sent to you by mistake",
      view: "transfer",
      id: "t6",
    },
    { text: "Files you sent couldn't be accepted", view: "transfer", id: "t7" },
    {
      text: "Files from UK Operations expire on 31 Dec",
      view: "transfer",
      id: "t3",
    },
    { text: "A file request was due on 24 Dec", view: "request", id: "r2" },
  ],
};
