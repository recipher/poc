/**
 * PROTOTYPE (#540, #541), throwaway: stub data for the Schedules section's
 * screens. In memory, nothing persisted, dates worked out roughly (gaps
 * counted out from the Pay date, moved off weekends and a few Holidays).
 */

export type Status =
  | { kind: "none" }
  | { kind: "live"; version: number }
  | { kind: "draft-new"; outOfDate?: boolean }
  | { kind: "draft-replaces"; version: number; outOfDate?: boolean };

export type PartyKey = "legalEntity" | "account" | "provider";

/** A Party of the Pay group, with its Country, Region and Holidays held. */
export interface Party {
  key: PartyKey;
  role: string;
  name: string;
  country: LegalEntity["country"];
  /** Where it is, Region if it has one: "England", "Scotland", "Ireland". */
  place: string;
  holidays: Record<string, string>;
  /** Its colour on the calendar. */
  dot: string;
  soft: string;
  text: string;
}

export interface MilestoneDef {
  name: string;
  /** Calendar days from its neighbour on the way out from the Pay date. */
  gap: number;
  parties: string;
  partyKeys: PartyKey[];
}

export interface Cell {
  /** Landed date. */
  date: Date;
  /** Where its gap alone would have put it. */
  gapAlone: Date;
  /** Why it moved, when it did. */
  movedFor?: string;
  /** The Live date it replaces, when a replacing Draft differs. */
  liveDate?: Date;
}

export interface Row {
  key: string;
  label: string;
  start: Date;
  status: Status;
  cells: Cell[];
  /** The Live Schedule beneath a replacing Draft. */
  live?: Cell[];
  versions: { version: number; approvedBy: string; approvedAt: string }[];
}

export interface PayGroup {
  id: string;
  name: string;
  structure: string;
  archived?: boolean;
  milestoneSet: string;
  milestoneSetVersion: number;
  milestones: MilestoneDef[];
  parties: Party[];
  rows: Row[];
}

export interface LegalEntity {
  id: string;
  legalName: string;
  country: "GB" | "US" | "NL" | "IE" | "DE" | "ZA" | "IN" | "AU" | "FR";
  belongsTo: string;
  payGroups: PayGroup[];
}

export interface Generation {
  id: string;
  ranBy: string;
  ranAt: string;
  range: string;
  drafted: number;
  /** The Pay periods it drafted, in short ranges. */
  generated?: string;
  unchanged: number;
  skipped: number;
  skippedNote?: string;
}

const england: Record<string, string> = {
  "2026-12-25": "Christmas Day",
  "2026-12-28": "Boxing Day (observed)",
  "2027-01-01": "New Year’s Day",
  "2027-03-26": "Good Friday",
  "2027-03-29": "Easter Monday",
  "2027-05-03": "Early May bank holiday",
  "2027-05-31": "Spring bank holiday",
  "2027-08-30": "Summer bank holiday",
  "2027-12-27": "Christmas Day (observed)",
  "2027-12-28": "Boxing Day (observed)",
};

const scotland: Record<string, string> = {
  "2026-11-30": "St Andrew’s Day",
  "2026-12-25": "Christmas Day",
  "2026-12-28": "Boxing Day (observed)",
  "2027-01-01": "New Year’s Day",
  "2027-01-04": "2nd January (observed)",
  "2027-03-26": "Good Friday",
  "2027-05-03": "Early May bank holiday",
  "2027-05-31": "Spring bank holiday",
  "2027-08-02": "Summer bank holiday",
  "2027-11-30": "St Andrew’s Day",
  "2027-12-27": "Christmas Day (observed)",
  "2027-12-28": "Boxing Day (observed)",
};

const ireland: Record<string, string> = {
  "2026-12-25": "Christmas Day",
  "2026-12-28": "St Stephen’s Day (observed)",
  "2027-01-01": "New Year’s Day",
  "2027-02-01": "St Brigid’s Day",
  "2027-03-17": "St Patrick’s Day",
  "2027-03-29": "Easter Monday",
  "2027-05-03": "May Day",
  "2027-06-07": "June bank holiday",
  "2027-08-02": "August bank holiday",
  "2027-10-25": "October bank holiday",
  "2027-12-27": "Christmas Day (observed)",
  "2027-12-28": "St Stephen’s Day (observed)",
};

/** Acme's Pay groups' Parties: three places, three sets of Holidays. */
const acmeParties: Party[] = [
  {
    key: "legalEntity",
    role: "Legal Entity",
    name: "Acme Construction UK Ltd",
    country: "GB",
    place: "England",
    holidays: england,
    dot: "bg-violet-500",
    soft: "bg-violet-100",
    text: "text-violet-700",
  },
  {
    key: "account",
    role: "Account",
    name: "Acme Construction",
    country: "GB",
    place: "Scotland",
    holidays: scotland,
    dot: "bg-teal-500",
    soft: "bg-teal-100",
    text: "text-teal-700",
  },
  {
    key: "provider",
    role: "Payroll provider",
    name: "Liffey Payroll Ltd",
    country: "IE",
    place: "Ireland",
    holidays: ireland,
    dot: "bg-orange-500",
    soft: "bg-orange-100",
    text: "text-orange-700",
  },
];

export const iso = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (d: Date, n: number) =>
  new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + n));

/** Why a day isn't a working day for every one of these Parties, if it isn't. */
function nonWorking(d: Date, keys: PartyKey[]): string | undefined {
  const day = d.getUTCDay();
  if (day === 0) return "Sunday";
  if (day === 6) return "Saturday";
  for (const party of acmeParties) {
    const name = keys.includes(party.key) && party.holidays[iso(d)];
    if (name) return `${name}: ${party.role}, ${party.place}`;
  }
  return undefined;
}

function lastWorkingDay(year: number, month: number) {
  let d = new Date(Date.UTC(year, month + 1, 0));
  while (nonWorking(d, ["legalEntity"])) d = addDays(d, -1);
  return d;
}

const monthly: MilestoneDef[] = [
  {
    name: "Inputs cut-off",
    gap: 3,
    parties: "Account",
    partyKeys: ["account"],
  },
  {
    name: "Payroll run",
    gap: 2,
    parties: "Payroll provider, Legal Entity",
    partyKeys: ["provider", "legalEntity"],
  },
  {
    name: "Client approval",
    gap: 2,
    parties: "Account",
    partyKeys: ["account"],
  },
  {
    name: "Funding",
    gap: 2,
    parties: "Legal Entity",
    partyKeys: ["legalEntity"] as PartyKey[],
  },
  {
    name: "Pay date",
    gap: 0,
    parties: "Legal Entity",
    partyKeys: ["legalEntity"] as PartyKey[],
  },
  {
    name: "Payslips out",
    gap: 1,
    parties: "Payroll provider",
    partyKeys: ["provider"],
  },
  {
    name: "RTI filed",
    gap: 2,
    parties: "Payroll provider",
    partyKeys: ["provider"],
  },
];

/** The Milestones' dates for a Pay date, counted out from it both ways. */
function cellsFor(payDate: Date, defs: MilestoneDef[], shift = 0): Cell[] {
  const p = defs.findIndex(({ name }) => name === "Pay date");
  const cells: Cell[] = new Array(defs.length);
  cells[p] = { date: payDate, gapAlone: payDate };
  let from = payDate;
  for (let i = p - 1; i >= 0; i--) {
    const gapAlone = addDays(from, -(defs[i + 1]!.gap + (i === 0 ? shift : 0)));
    let date = gapAlone;
    let movedFor: string | undefined;
    while (nonWorking(date, defs[i]!.partyKeys)) {
      movedFor ??= nonWorking(date, defs[i]!.partyKeys);
      date = addDays(date, -1);
    }
    cells[i] = { date, gapAlone, movedFor };
    from = date;
  }
  from = payDate;
  for (let i = p + 1; i < defs.length; i++) {
    const gapAlone = addDays(from, defs[i]!.gap);
    let date = gapAlone;
    let movedFor: string | undefined;
    while (nonWorking(date, defs[i]!.partyKeys)) {
      movedFor ??= nonWorking(date, defs[i]!.partyKeys);
      date = addDays(date, 1);
    }
    cells[i] = { date, gapAlone, movedFor };
    from = date;
  }
  return cells;
}

const monthLabel = (d: Date) =>
  d.toLocaleDateString("en-GB", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

export const fmt = (d: Date) =>
  d.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

export const fmtShort = (d: Date) =>
  d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

function monthlyRows(): Row[] {
  const rows: Row[] = [];
  // Dec 2026 (contains today) to Dec 2027.
  for (let m = 0; m < 13; m++) {
    const year = 2026 + Math.floor((11 + m) / 12);
    const month = (11 + m) % 12;
    const start = new Date(Date.UTC(year, month, 1));
    const payDate = lastWorkingDay(year, month);
    let status: Status = { kind: "none" };
    let versions: Row["versions"] = [];
    if (m <= 4) {
      status = { kind: "live", version: m === 1 ? 2 : 1 };
      versions =
        m === 1
          ? [
              {
                version: 2,
                approvedBy: "Priya Shah",
                approvedAt: "2 Dec 2026",
              },
              {
                version: 1,
                approvedBy: "Tom Okafor",
                approvedAt: "14 Nov 2026",
              },
            ]
          : [
              {
                version: 1,
                approvedBy: "Tom Okafor",
                approvedAt: "14 Nov 2026",
              },
            ];
    }
    if (m === 3 || m === 4) {
      status = { kind: "draft-replaces", version: 1, outOfDate: m === 4 };
    }
    if (m >= 5 && m <= 8) status = { kind: "draft-new", outOfDate: m === 7 };
    const cells =
      status.kind === "draft-replaces"
        ? cellsFor(payDate, monthly, 2)
        : cellsFor(payDate, monthly);
    const live =
      status.kind === "draft-replaces" ? cellsFor(payDate, monthly) : undefined;
    if (live) {
      cells.forEach((cell, i) => {
        if (iso(cell.date) !== iso(live[i]!.date))
          cell.liveDate = live[i]!.date;
      });
    }
    rows.push({
      key: iso(start),
      label: monthLabel(start),
      start,
      status,
      cells,
      live,
      versions,
    });
  }
  return rows;
}

const weekly: MilestoneDef[] = [
  { name: "Timesheets in", gap: 2, parties: "Account", partyKeys: ["account"] },
  {
    name: "Payroll run",
    gap: 1,
    parties: "Payroll provider",
    partyKeys: ["provider"],
  },
  {
    name: "Pay date",
    gap: 0,
    parties: "Legal Entity",
    partyKeys: ["legalEntity"] as PartyKey[],
  },
];

function weeklyRows(): Row[] {
  const rows: Row[] = [];
  let start = new Date(Date.UTC(2026, 11, 7));
  for (let w = 0; w < 10; w++) {
    let payDate = addDays(start, 11);
    while (nonWorking(payDate, ["legalEntity"])) payDate = addDays(payDate, -1);
    const end = addDays(start, 6);
    rows.push({
      key: iso(start),
      label:
        start.getUTCMonth() === end.getUTCMonth()
          ? `${start.getUTCDate()}–${fmtShort(end)} ${end.getUTCFullYear()}`
          : `${fmtShort(start)} – ${fmtShort(end)} ${end.getUTCFullYear()}`,
      start,
      status: w < 3 ? { kind: "live", version: 1 } : { kind: "draft-new" },
      cells: cellsFor(payDate, weekly),
      versions:
        w < 3
          ? [{ version: 1, approvedBy: "Tom Okafor", approvedAt: "1 Dec 2026" }]
          : [],
    });
    start = addDays(start, 7);
  }
  return rows;
}

export const legalEntities: LegalEntity[] = [
  {
    id: "acme-uk",
    legalName: "Acme Construction UK Ltd",
    country: "GB",
    belongsTo: "Acme Construction",
    payGroups: [
      {
        id: "acme-monthly",
        name: "Monthly salaried",
        structure: "Monthly, paid on the last working day",
        milestoneSet: "UK external monthly",
        milestoneSetVersion: 3,
        milestones: monthly,
        parties: acmeParties,
        rows: monthlyRows(),
      },
      {
        id: "acme-weekly",
        name: "Weekly hourly",
        structure: "Weekly from Mon 7 Dec 2026, paid the Friday after next",
        milestoneSet: "UK external weekly",
        milestoneSetVersion: 1,
        milestones: weekly,
        parties: acmeParties,
        rows: weeklyRows(),
      },
    ],
  },
  {
    id: "brightside-us",
    legalName: "Brightside Homes Inc.",
    country: "US",
    belongsTo: "Brightside Homes",
    payGroups: [
      {
        id: "brightside-semi",
        name: "Semi-monthly",
        structure: "Semi-monthly, paid on the period’s last working day",
        milestoneSet: "Default",
        milestoneSetVersion: 1,
        milestones: [
          {
            name: "Pay date",
            gap: 0,
            parties: "Legal Entity",
            partyKeys: ["legalEntity"] as PartyKey[],
          },
        ],
        parties: [],
        rows: [],
      },
    ],
  },
  {
    id: "recipher-nl",
    legalName: "Recipher B.V.",
    country: "NL",
    belongsTo: "Internal",
    payGroups: [
      {
        id: "recipher-monthly",
        name: "Monthly",
        structure: "Monthly, paid on the 25th or the working day before",
        milestoneSet: "Default",
        milestoneSetVersion: 1,
        milestones: [
          {
            name: "Pay date",
            gap: 0,
            parties: "Legal Entity",
            partyKeys: ["legalEntity"] as PartyKey[],
          },
        ],
        parties: [],
        rows: [],
      },
      {
        id: "recipher-old",
        name: "Four-weekly (old)",
        structure: "Four-weekly from Mon 5 Jan 2026",
        archived: true,
        milestoneSet: "Default",
        milestoneSetVersion: 1,
        milestones: [
          {
            name: "Pay date",
            gap: 0,
            parties: "Legal Entity",
            partyKeys: ["legalEntity"] as PartyKey[],
          },
        ],
        parties: [],
        rows: [],
      },
    ],
  },
  ...(
    [
      ["Cobalt Facilities Ireland DAC", "IE", "Cobalt Facilities"],
      ["Dunmore Estates (Pty) Ltd", "ZA", "Dunmore Estates"],
      ["Evergreen Maintenance GmbH", "DE", "Evergreen Maintenance"],
      ["Fairway Lettings Pvt Ltd", "IN", "Fairway Lettings"],
      ["Granite & Co Pty Ltd", "AU", "Granite & Co"],
      ["Harbour Property Group SAS", "FR", "Harbour Property Group"],
      ["Recipher Ltd", "GB", "Internal"],
      ["Recipher Ireland Ltd", "IE", "Internal"],
    ] as const
  ).map(([legalName, country, belongsTo], i) => ({
    id: `stub-${i}`,
    legalName,
    country,
    belongsTo,
    payGroups: [
      {
        id: `stub-${i}-monthly`,
        name: "Monthly",
        structure: "Monthly, paid on the last working day",
        milestoneSet: "Default",
        milestoneSetVersion: 1,
        milestones: [
          {
            name: "Pay date",
            gap: 0,
            parties: "Legal Entity",
            partyKeys: ["legalEntity"] as PartyKey[],
          },
        ],
        parties: [],
        rows: [],
      },
    ],
  })),
];

/** The list's Legal Entities, sorted by legal name. */
legalEntities.sort((a, b) => a.legalName.localeCompare(b.legalName));

export const generations: Generation[] = [
  {
    id: "g3",
    ranBy: "Priya Shah",
    ranAt: "10 Dec 2026, 16:42",
    range: "Mar 2027 – Aug 2027",
    drafted: 6,
    generated: "Mar – Aug 27",
    unchanged: 0,
    skipped: 0,
  },
  {
    id: "g2",
    ranBy: "Priya Shah",
    ranAt: "2 Dec 2026, 09:10",
    range: "Dec 2026 – Mar 2027",
    drafted: 2,
    generated: "Jan 27, Mar 27",
    unchanged: 2,
    skipped: 0,
  },
  {
    id: "g1",
    ranBy: "Tom Okafor",
    ranAt: "13 Nov 2026, 11:05",
    range: "Dec 2026 – Dec 2027",
    drafted: 5,
    generated: "Dec 26 – Apr 27",
    unchanged: 0,
    skipped: 8,
    skippedNote: "Missing Country-years: GB 2027 (not yet held)",
  },
];

export function findPayGroup(id: string | null) {
  for (const legalEntity of legalEntities) {
    for (const payGroup of legalEntity.payGroups) {
      if (payGroup.id === id) return { legalEntity, payGroup };
    }
  }
  return undefined;
}

export function summary(payGroup: PayGroup) {
  const live = payGroup.rows.filter(
    (row) => row.status.kind === "live" || row.status.kind === "draft-replaces",
  );
  const drafts = payGroup.rows.filter((row) =>
    row.status.kind.startsWith("draft"),
  );
  const outOfDate = drafts.filter(
    (row) => "outOfDate" in row.status && row.status.outOfDate,
  );
  return {
    liveThrough: live.at(-1)?.label,
    drafts: drafts.length,
    outOfDate: outOfDate.length,
  };
}

export function statusText(status: Status) {
  switch (status.kind) {
    case "none":
      return "No schedule";
    case "live":
      return `Live v${status.version}`;
    case "draft-new":
      return status.outOfDate ? "Draft · New · Out of date" : "Draft · New";
    case "draft-replaces":
      return status.outOfDate
        ? `Draft · Replaces v${status.version} · Out of date`
        : `Draft · Replaces v${status.version}`;
  }
}

/** A year's Pay periods, as the form's shortcut offers them. */
export function periodsStartingIn(payGroup: PayGroup, year: number) {
  return payGroup.rows.filter((row) => row.start.getUTCFullYear() === year);
}
