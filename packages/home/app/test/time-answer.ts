// What Time's `GET /home` may answer, of the shape Time answers by: for
// Home's own tests, and for the stand-in Time Home asks in e2e
// (`packages/e2e/stub/time-app.ts`).

import type {
  CoveredSummary,
  ManagerSummary,
  WorkerSummary,
} from "@poc/tools/time-home";

const span = { startsAfternoon: false, endsMorning: false };

export const workerBody: WorkerSummary = {
  attention: {
    missingTimesheetDays: 3,
    openAbsences: 1,
    expiringCarryOvers: 1,
    unbookedRequirements: 1,
  },
  balances: [
    {
      typeId: "annual",
      typeName: "Annual leave",
      unit: "days",
      remaining: 15,
      booked: 5,
      requested: 2.5,
    },
    {
      typeId: "time-back",
      typeName: "Time back",
      unit: "hours",
      remaining: -450,
      booked: 0,
      requested: 0,
    },
  ],
  comingUp: {
    items: [
      {
        ...span,
        kind: "timeOff",
        id: "sick",
        typeName: "Sickness",
        state: "recorded",
        firstDay: "2027-06-08",
        lastDay: null,
      },
      { kind: "holiday", date: "2027-06-24", name: "River Day" },
      {
        ...span,
        kind: "timeOff",
        id: "summer",
        typeName: "Annual leave",
        state: "requested",
        firstDay: "2027-07-05",
        lastDay: "2027-07-09",
        startsAfternoon: true,
      },
      { kind: "closure", date: "2027-07-16", name: null },
    ],
    hasMore: true,
  },
  timesheet: {
    recordedDays: 2,
    expectedDays: 5,
    missingDays: 1,
    today: "notRecorded",
  },
};

export function managerBody(
  id: string,
  name = "Acme Construction",
): ManagerSummary {
  const account = { name, id };
  return {
    attention: {
      requestedLeave: 6,
      missingTimesheetDays: 4,
      openAbsences: { count: 1, workerId: "lotte" },
      unbookedRequirements: 2,
    },
    leaveToDecide: {
      items: [
        {
          ...span,
          id: "request-1",
          workerId: "kenji",
          workerName: "Kenji Watanabe",
          account,
          typeName: "Annual leave",
          firstDay: "2027-07-05",
          lastDay: "2027-07-12",
          unit: "days",
          amount: 6,
          warnings: ["limit", "deficit"],
        },
        {
          ...span,
          id: "request-2",
          workerId: "maja",
          workerName: "Maja Nyström",
          account,
          typeName: "Parental leave",
          firstDay: "2027-07-19",
          lastDay: "2027-07-30",
          unit: "weeks",
          amount: 12,
          warnings: [],
        },
      ],
      hasMore: true,
    },
    whosOff: {
      today: [
        {
          ...span,
          id: "off-1",
          workerId: "lotte",
          workerName: "Lotte Peeters",
          account,
          typeName: "Sickness",
          firstDay: "2027-06-01",
          lastDay: null,
        },
      ],
      upcoming: {
        items: [
          {
            ...span,
            id: "off-2",
            workerId: "sanne",
            workerName: "Sanne Visser",
            account,
            typeName: "Annual leave",
            firstDay: "2027-06-15",
            lastDay: "2027-06-15",
            endsMorning: true,
          },
        ],
        hasMore: true,
      },
    },
  };
}

export const coveredBody: CoveredSummary = {
  attention: {
    requestedLeave: 2,
    missingTimesheetDays: 5,
    openAbsences: { count: 1, workerId: "hannah" },
    unbookedRequirements: 1,
  },
  leaveToDecide: {
    items: [
      {
        ...span,
        id: "request-3",
        workerId: "hannah",
        workerName: "Hannah Price",
        account: null,
        country: "GB",
        typeName: "Annual leave",
        firstDay: "2027-07-05",
        lastDay: "2027-07-06",
        unit: "days",
        amount: 2,
        warnings: [],
      },
    ],
    hasMore: true,
  },
  whosOff: {
    today: [
      {
        ...span,
        id: "off-3",
        workerId: "hannah",
        workerName: "Hannah Price",
        account: null,
        country: "GB",
        typeName: "Sickness",
        firstDay: "2027-06-01",
        lastDay: null,
      },
    ],
    upcoming: {
      items: [
        {
          ...span,
          id: "off-4",
          workerId: "priyanka",
          workerName: "Priyanka Nair",
          account: { id: "cobalt", name: "Cobalt Facilities" },
          country: "GB",
          typeName: "Annual leave",
          firstDay: "2027-06-15",
          lastDay: "2027-06-16",
        },
      ],
      hasMore: true,
    },
  },
};

export const quietBody = {
  attention: {
    requestedLeave: 0,
    missingTimesheetDays: 0,
    openAbsences: { count: 0, workerId: null },
    unbookedRequirements: 0,
  },
  leaveToDecide: { items: [], hasMore: false },
  whosOff: { today: [], upcoming: { items: [], hasMore: false } },
} satisfies ManagerSummary & CoveredSummary;
