import { describe, expect, it } from "vitest";

import {
  accountDetail,
  accountDetailTypes,
  accountMemberEmails,
  accountFields,
  accountRecord,
  accountAnnouncedDetailType,
  accountSource,
  type BusEvent,
  carryOverExpiringDetail,
  carryOverExpiringDetailType,
  countryYearSnapshotDetail,
  detailSchemas,
  emailChangedDetail,
  owningAppDetailTypes,
  emailChangeRefusalReasons,
  emailChangeRefusedDetail,
  emailChangeRequestedDetail,
  entitiesSource,
  eventKind,
  holidaysDetailTypes,
  holidaysSource,
  isLegalEntityEvent,
  isOwningAppAnnouncedEvent,
  isOwningAppRecordEvent,
  isPayGroupEvent,
  isRecordEvent,
  isWorkingWeekEvent,
  legalEntityRecord,
  operationsTeamMemberEmails,
  legalEntityDetail,
  legalEntityDetailTypes,
  legalEntityAnnouncedDetailType,
  pageViewedDetail,
  payGroupAnnouncedDetailType,
  payGroupDetail,
  payGroupDetailTypes,
  payGroupRecord,
  pageViewVias,
  sessionEndedDetail,
  settingsDetailTypes,
  settingsSource,
  shellDetailTypes,
  shellSource,
  syncFinishedDetail,
  timeOffAnnouncedDetailType,
  timeOffDetail,
  timeOffDetailTypes,
  timeOffRecord,
  timeSource,
  timesheetDayChangedDetail,
  timesheetDayChangedDetailType,
  timesheetDayRecord,
  approvalWorkflowChangedDetail,
  approvalWorkflowChangedDetailType,
  requirementNotYetBookedDetail,
  timeOffAwaitingApprovalDetail,
  timeOffAwaitingApprovalDetailType,
  scheduleDetail,
  fileRequestDetailTypes,
  filesReminderDetailTypes,
  filesSource,
  trackSource,
  transferDetailTypes,
  trackDetailTypes,
  payRunAnnouncedDetailType,
  payRunDetail,
  payRunRecord,
  milestoneChangedDetail,
  payRunNoteAddedDetail,
  operationsTeamDetail,
  operationsTeamDetailTypes,
  operationsTeamAnnouncedDetailType,
  isOperationsTeamEvent,
  payrollProviderDetail,
  payrollProviderDetailTypes,
  payrollProviderAnnouncedDetailType,
  bulkGenerationEndedDetail,
  bulkGenerationEndedDetailType,
  overseasBasisReviewDueDetail,
  overseasBasisReviewDueDetailType,
  payrollProviderMembershipsEndingDetail,
  payrollProviderMembershipsEndingDetailType,
  isPayrollProviderEvent,
  supplementaryCycleDetail,
  supplementaryCycleDetailTypes,
  supplementaryCycleAnnouncedDetailType,
  isSupplementaryCycleEvent,
  offCycleDetail,
  offCycleDetailTypes,
  offCycleAnnouncedDetailType,
  isOffCycleEvent,
  scheduleDetailTypes,
  isScheduleEvent,
  requirementNotYetBookedDetailType,
  timesheetMissingDetail,
  timesheetMissingDetailType,
  timeTypeAnnouncedDetailType,
  timeTypeDetail,
  timeTypeDetailTypes,
  timeTypeRecord,
  workerAnnouncedDetailType,
  workerDetail,
  workerDetailTypes,
  workerFields,
  workerRecord,
  workerSource,
  workingPatternDetail,
  workingPatternDetailTypes,
  workingPatternRecord,
  workingWeekAnnouncedDetailType,
  workingWeekDetail,
  workingWeekDetailTypes,
  workingWeekRecord,
} from "./index.ts";

const by = { id: "auth0|alice", name: "Alice Admin", email: "alice@x.test" };

const account = {
  id: "01KH00000000000000000000A1",
  name: "Acme Construction",
  owner: "Priya Shah",
  country: "GB",
  plan: "Enterprise",
  status: "Active",
  customerSince: "2021-03-14",
  seats: 120,
  archived: false,
  version: 2,
  updatedAt: "2026-12-05T10:00:00.000Z",
  updatedBy: by,
};

const worker = {
  id: "01KH00000000000000000000W1",
  name: "Sanne de Vries",
  role: "Electrician",
  location: "Utrecht",
  status: "Active",
  email: "sanne@x.test",
  country: "NL",
  startDate: "2024-02-29",
  accountId: null,
  archived: false,
  version: 1,
  updatedAt: "2026-12-05T10:00:00.000Z",
  updatedBy: by,
};

describe("an Account Event's detail", () => {
  it("accepts the full record with its id and Author", () => {
    const detail = { id: "01KH00000000000000000000E1", by, account };
    expect(accountDetail.parse(detail)).toEqual(detail);
  });

  it("strips fields it doesn't know, so a newer publisher's still parse", () => {
    const parsed = accountDetail.parse({
      id: "01KH00000000000000000000E1",
      by: { ...by, nickname: "Al" },
      account: { ...account, createdBy: by, colour: "red" },
      later: true,
    });
    expect(parsed).toEqual({ id: "01KH00000000000000000000E1", by, account });
  });

  it("refuses a detail missing part of its record", () => {
    const withoutVersion: Partial<typeof account> = { ...account };
    delete withoutVersion.version;
    expect(
      accountDetail.safeParse({
        id: "01KH00000000000000000000E1",
        by,
        account: withoutVersion,
      }).success,
    ).toBe(false);
  });

  it("accepts an Account with or without its owner and Owner email", () => {
    const { owner, ...withoutOwner } = account;
    for (const record of [
      { ...account, ownerEmail: "priya@x.test" },
      { ...withoutOwner, ownerEmail: "priya@x.test" },
      { ...account, owner: "", ownerEmail: "priya@x.test" },
      { ...account, ownerEmail: null },
      withoutOwner,
      { ...account, owner },
    ]) {
      const detail = { id: "01KH00000000000000000000E1", by, account: record };
      expect(accountDetail.parse(detail)).toEqual(detail);
    }
  });

  it("accepts an Account with or without its members", () => {
    for (const record of [
      account,
      { ...account, members: [] },
      {
        ...account,
        members: [
          { email: "pam@x.test", roles: ["payroll_manager"] },
          { email: "wes@x.test", roles: ["workforce_manager", "later_role"] },
        ],
      },
    ]) {
      const detail = { id: "01KH00000000000000000000E1", by, account: record };
      expect(accountDetail.parse(detail)).toEqual(detail);
    }
  });

  it("accepts an Account with or without its Closures and Worked Holidays", () => {
    for (const record of [
      account,
      { ...account, closures: [], workedHolidays: [] },
      {
        ...account,
        closures: [
          { date: "2026-12-24", name: "Christmas Eve" },
          { date: "2026-12-31", name: null },
          { date: "2027-01-02" },
        ],
        workedHolidays: [{ date: "2026-12-28" }],
      },
    ]) {
      const detail = { id: "01KH00000000000000000000E1", by, account: record };
      expect(accountDetail.parse(detail)).toEqual(detail);
    }
  });

  it("refuses a Closure or Worked Holiday whose date isn't one", () => {
    for (const record of [
      { ...account, closures: [{ date: "24 Dec", name: null }] },
      { ...account, workedHolidays: [{ date: "2026-13-01" }] },
    ]) {
      expect(
        accountDetail.safeParse({
          id: "01KH00000000000000000000E1",
          by,
          account: record,
        }).success,
      ).toBe(false);
    }
  });

  it("accepts a detail with or without the changed fields' before", () => {
    const changed = {
      id: "01KH00000000000000000000E1",
      by,
      account,
      before: { name: "Acme Ltd", seats: 100, ownerEmail: null },
    };
    expect(accountDetail.parse(changed)).toEqual(changed);
    const added = { id: "01KH00000000000000000000E1", by, account };
    expect(accountDetail.parse(added)).toEqual(added);
  });

  it("refuses an id that isn't a ULID", () => {
    expect(accountDetail.safeParse({ id: "e1", by, account }).success).toBe(
      false,
    );
  });
});

describe("a Worker Event's detail", () => {
  it("accepts the full record, with or without an Account", () => {
    const detail = { id: "01KH00000000000000000000E2", by, worker };
    expect(workerDetail.parse(detail)).toEqual(detail);
    const assigned = {
      ...detail,
      worker: { ...worker, accountId: account.id },
    };
    expect(workerDetail.parse(assigned)).toEqual(assigned);
  });

  it("accepts a detail with or without the changed fields' before", () => {
    const changed = {
      id: "01KH00000000000000000000E2",
      by,
      worker,
      before: { role: "Plumber", accountId: account.id },
    };
    expect(workerDetail.parse(changed)).toEqual(changed);
    const added = { id: "01KH00000000000000000000E2", by, worker };
    expect(workerDetail.parse(added)).toEqual(added);
  });

  it("strips fields it doesn't know", () => {
    expect(
      workerDetail.parse({
        id: "01KH00000000000000000000E2",
        by,
        worker: { ...worker, createdAt: "2026-01-01T00:00:00Z" },
      }),
    ).toEqual({ id: "01KH00000000000000000000E2", by, worker });
  });
});

const syncFinished = {
  id: "01KH00000000000000000000S1",
  by,
  year: 2027,
  outcome: "finished",
  counts: { added: 312, updated: 45, dropped: 12, kept: 8 },
  countries: { done: 230, failed: 0, total: 230 },
};

const legalEntity = {
  id: "01KH00000000000000000000F1",
  legalName: "Acme Construction Ltd",
  country: "GB",
  registrationNumber: "01234567",
  accountId: "01KH00000000000000000000A1",
  archived: false,
  version: 1,
  updatedAt: "2026-12-05T10:00:00.000Z",
  updatedBy: by,
};

describe("a Legal Entity Event's detail", () => {
  const detail = { id: "01KH00000000000000000000E1", by, legalEntity };

  it("accepts the full record with its id and Author", () => {
    expect(legalEntityDetail.parse(detail)).toEqual(detail);
  });

  it("accepts an Internal Legal Entity, with no Account, and one with no registration number", () => {
    const internal = {
      ...detail,
      legalEntity: {
        ...legalEntity,
        accountId: null,
        registrationNumber: null,
      },
    };
    expect(legalEntityDetail.parse(internal)).toEqual(internal);
  });

  it("accepts its Operations team and Payroll provider, none, or neither, as one a deploy behind sends", () => {
    for (const record of [
      {
        ...legalEntity,
        operationsTeamId: "01KH00000000000000000000T1",
        payrollProviderId: "01KH00000000000000000000P1",
      },
      {
        ...legalEntity,
        operationsTeamId: null,
        payrollProviderId: "01KH00000000000000000000P1",
      },
      legalEntity,
    ]) {
      expect(legalEntityRecord.parse(record)).toEqual(record);
    }
    expect(
      legalEntityRecord.safeParse({ ...legalEntity, operationsTeamId: "UK" })
        .success,
    ).toBe(false);
  });

  it("accepts a Legal Entity with or without its Closures and Worked Holidays", () => {
    for (const record of [
      legalEntity,
      { ...legalEntity, closures: [], workedHolidays: [] },
      {
        ...legalEntity,
        closures: [
          { date: "2026-12-24", name: "Christmas Eve" },
          { date: "2026-12-31", name: null },
          { date: "2027-01-02" },
        ],
        workedHolidays: [{ date: "2026-12-28" }],
      },
    ]) {
      const withLists = { ...detail, legalEntity: record };
      expect(legalEntityDetail.parse(withLists)).toEqual(withLists);
    }
  });

  it("refuses a Legal Entity's Closure or Worked Holiday whose date isn't one", () => {
    for (const record of [
      { ...legalEntity, closures: [{ date: "24 Dec", name: null }] },
      { ...legalEntity, workedHolidays: [{ date: "2026-13-01" }] },
    ]) {
      expect(
        legalEntityDetail.safeParse({ ...detail, legalEntity: record }).success,
      ).toBe(false);
    }
  });

  it("accepts a detail with or without the changed fields' before", () => {
    const changed = { ...detail, before: { legalName: "Acme Ltd" } };
    expect(legalEntityDetail.parse(changed)).toEqual(changed);
  });

  it("strips fields it doesn't know, so a newer publisher's still parse", () => {
    expect(
      legalEntityDetail.parse({
        ...detail,
        extra: true,
        legalEntity: { ...legalEntity, address: "1 High Street" },
      }),
    ).toEqual(detail);
  });

  it("refuses a detail missing part of its record, or with an Account that isn't a ULID", () => {
    const nameless: Partial<typeof legalEntity> = { ...legalEntity };
    delete nameless.legalName;
    expect(
      legalEntityDetail.safeParse({ ...detail, legalEntity: nameless }).success,
    ).toBe(false);
    expect(
      legalEntityDetail.safeParse({
        ...detail,
        legalEntity: { ...legalEntity, accountId: "acme" },
      }).success,
    ).toBe(false);
  });

  it.each(Object.values(legalEntityDetailTypes))(
    "is about a record, so Account keeps a Copy of it: %s",
    (detailType) => {
      expect(
        isRecordEvent({ source: entitiesSource, detailType, detail }),
      ).toBe(true);
    },
  );
});

describe("a Legal Entity announced Event", () => {
  it("carries the whole Legal Entity, as Entities' other four do", () => {
    expect(legalEntityAnnouncedDetailType).toBe("Legal Entity announced");
    expect(detailSchemas["Legal Entity announced"]).toEqual({
      source: "poc.entities",
      schema: legalEntityDetail,
    });
  });

  it("isn't one of the four record Events", () => {
    expect(
      isRecordEvent({
        source: entitiesSource,
        detailType: legalEntityAnnouncedDetailType,
        detail: { id: "01KH00000000000000000000E3", by, legalEntity },
      }),
    ).toBe(false);
  });
});

const payGroup = {
  id: "01KH00000000000000000000G1",
  name: "Monthly",
  legalEntityId: legalEntity.id,
  archived: false,
  version: 3,
  updatedAt: "2026-12-05T10:00:00.000Z",
  updatedBy: by,
};

describe("a Pay group Event's detail", () => {
  const detail = { id: "01KH00000000000000000000E4", by, payGroup };

  it("accepts the full record with its id and Author, with or without the changed fields' before", () => {
    expect(payGroupDetail.parse(detail)).toEqual(detail);
    const changed = { ...detail, before: { name: "Monthly salaried" } };
    expect(payGroupDetail.parse(changed)).toEqual(changed);
  });

  it("accepts an Archived Pay group", () => {
    const archived = { ...detail, payGroup: { ...payGroup, archived: true } };
    expect(payGroupDetail.parse(archived)).toEqual(archived);
  });

  it("strips fields it doesn't know, such as the Pay group's Pay date rule", () => {
    expect(payGroupRecord.parse({ ...payGroup, ruleKind: "last-day" })).toEqual(
      payGroup,
    );
  });

  it("accepts its Pay frequency and Payroll provider, none, or neither, as one a deploy behind sends", () => {
    for (const record of [
      {
        ...payGroup,
        payrollProviderId: "01KH00000000000000000000P1",
        frequency: "monthly",
      },
      { ...payGroup, payrollProviderId: null, frequency: "weekly" },
      payGroup,
    ]) {
      expect(payGroupRecord.parse(record)).toEqual(record);
    }
    expect(
      payGroupRecord.safeParse({ ...payGroup, payrollProviderId: "Paytech" })
        .success,
    ).toBe(false);
  });

  it("refuses a Pay group with no Legal Entity, or one that isn't a ULID", () => {
    const orphan: Partial<typeof payGroup> = { ...payGroup };
    delete orphan.legalEntityId;
    expect(
      payGroupDetail.safeParse({ ...detail, payGroup: orphan }).success,
    ).toBe(false);
    expect(
      payGroupDetail.safeParse({
        ...detail,
        payGroup: { ...payGroup, legalEntityId: "recipher" },
      }).success,
    ).toBe(false);
  });

  it("names four from Entities, and Pay group announced, each with a Pay group's schema", () => {
    expect(Object.values(payGroupDetailTypes)).toEqual([
      "Pay group added",
      "Pay group changed",
      "Pay group archived",
      "Pay group restored",
    ]);
    expect(payGroupAnnouncedDetailType).toBe("Pay group announced");
    for (const detailType of [
      ...Object.values(payGroupDetailTypes),
      payGroupAnnouncedDetailType,
    ] as const) {
      expect(detailSchemas[detailType]).toEqual({
        source: "poc.entities",
        schema: payGroupDetail,
      });
    }
  });

  it.each(Object.values(payGroupDetailTypes))(
    "is about a record that a Copy is kept of, but not an owning App's: %s",
    (detailType) => {
      const event = { source: entitiesSource, detailType, detail } as const;
      expect(isRecordEvent(event)).toBe(true);
      expect(isOwningAppRecordEvent(event)).toBe(false);
    },
  );

  it("isn't a record Event when announced again", () => {
    expect(
      isRecordEvent({
        source: entitiesSource,
        detailType: payGroupAnnouncedDetailType,
        detail,
      }),
    ).toBe(false);
  });
});

describe("telling Entities' Events apart", () => {
  const legalEntityEvents = [
    ...Object.values(legalEntityDetailTypes),
    legalEntityAnnouncedDetailType,
  ].map((detailType) => ({
    source: entitiesSource,
    detailType,
    detail: { id: "01KH00000000000000000000E5", by, legalEntity },
  }));
  const payGroupEvents = [
    ...Object.values(payGroupDetailTypes),
    payGroupAnnouncedDetailType,
  ].map((detailType) => ({
    source: entitiesSource,
    detailType,
    detail: { id: "01KH00000000000000000000E6", by, payGroup },
  }));

  it("knows each of the five about a Legal Entity, and nothing else", () => {
    for (const event of legalEntityEvents) {
      expect(isLegalEntityEvent(event as BusEvent)).toBe(true);
    }
    for (const event of payGroupEvents) {
      expect(isLegalEntityEvent(event as BusEvent)).toBe(false);
    }
  });

  it("knows each of the five about a Pay group, and nothing else", () => {
    for (const event of payGroupEvents) {
      expect(isPayGroupEvent(event as BusEvent)).toBe(true);
    }
    for (const event of legalEntityEvents) {
      expect(isPayGroupEvent(event as BusEvent)).toBe(false);
    }
    expect(
      isPayGroupEvent({
        source: accountSource,
        detailType: accountDetailTypes.added,
        detail: { id: "01KH00000000000000000000E7", by, account },
      }),
    ).toBe(false);
  });
});

const workingWeek = {
  id: "01KH00000000000000000000K1",
  country: "AE",
  days: [1, 2, 3, 4, 5],
  removed: false,
  version: 2,
  updatedAt: "2026-12-05T10:00:00.000Z",
  updatedBy: by,
};

describe("a Working week Event's detail", () => {
  const allThree = [
    ...Object.values(workingWeekDetailTypes),
    workingWeekAnnouncedDetailType,
  ] as const;
  const detail = { id: "01KH00000000000000000000E8", by, workingWeek };

  it("accepts the whole Working week with its id and Author, with or without the changed fields' before", () => {
    expect(workingWeekDetail.parse(detail)).toEqual(detail);
    const changed = { ...detail, before: { days: [1, 2, 3, 4, 7] } };
    expect(workingWeekDetail.parse(changed)).toEqual(changed);
  });

  it("accepts a removed Working week", () => {
    const removed = {
      ...detail,
      workingWeek: { ...workingWeek, removed: true },
    };
    expect(workingWeekDetail.parse(removed)).toEqual(removed);
  });

  it("strips fields it doesn't know", () => {
    expect(workingWeekRecord.parse({ ...workingWeek, createdBy: by })).toEqual(
      workingWeek,
    );
  });

  it("refuses days that aren't ISO weekdays, and a Working week with none", () => {
    for (const days of [[0, 1], [1, 8], [1.5], []]) {
      expect(
        workingWeekDetail.safeParse({
          ...detail,
          workingWeek: { ...workingWeek, days },
        }).success,
      ).toBe(false);
    }
  });

  it("names two, and Working week announced, each from Holidays alone with a Working week's schema", () => {
    expect(Object.values(workingWeekDetailTypes)).toEqual([
      "Working week added",
      "Working week changed",
    ]);
    expect(workingWeekAnnouncedDetailType).toBe("Working week announced");
    for (const detailType of allThree) {
      expect(detailSchemas[detailType]).toEqual({
        source: "poc.holidays",
        schema: workingWeekDetail,
      });
    }
  });

  it.each(Object.values(workingWeekDetailTypes))(
    "is about a record that a Copy is kept of, but not an owning App's: %s",
    (detailType) => {
      const event = { source: holidaysSource, detailType, detail } as const;
      expect(isRecordEvent(event)).toBe(true);
      expect(isOwningAppRecordEvent(event)).toBe(false);
    },
  );

  it("isn't a record Event when announced again", () => {
    expect(
      isRecordEvent({
        source: holidaysSource,
        detailType: workingWeekAnnouncedDetailType,
        detail,
      }),
    ).toBe(false);
  });

  it.each(allThree)("is told apart from the others: %s", (detailType) => {
    const event = { source: holidaysSource, detailType, detail } as BusEvent;
    expect(isWorkingWeekEvent(event)).toBe(true);
    expect(isLegalEntityEvent(event)).toBe(false);
    expect(isPayGroupEvent(event)).toBe(false);
  });

  it.each(allThree)(
    "isn't one from Entities, which kept them before: %s",
    (detailType) => {
      const event = {
        source: entitiesSource,
        detailType,
        detail,
      } as unknown as BusEvent;
      expect(isWorkingWeekEvent(event)).toBe(false);
      expect(isRecordEvent(event)).toBe(false);
    },
  );

  it("isn't a Pay group's, nor a Country-year's snapshot", () => {
    expect(
      isWorkingWeekEvent({
        source: entitiesSource,
        detailType: payGroupDetailTypes.added,
        detail: { id: "01KH00000000000000000000E9", by, payGroup },
      }),
    ).toBe(false);
    const snapshot = {
      source: holidaysSource,
      detailType: holidaysDetailTypes.holidaysChanged,
      detail: {
        id: "01KH00000000000000000000F1",
        country: "AE",
        year: 2027,
        version: 1,
        holidays: [],
      },
    } as const satisfies BusEvent;
    expect(isWorkingWeekEvent(snapshot)).toBe(false);
    expect(isRecordEvent(snapshot)).toBe(false);
  });
});

const timeType = {
  id: "01KH00000000000000000000T1",
  name: "Annual leave",
  family: "leave",
  archived: false,
  version: 2,
  updatedAt: "2026-12-05T10:00:00.000Z",
  updatedBy: by,
};

describe("a Type Event's detail", () => {
  const detail = { id: "01KH00000000000000000000E1", by, type: timeType };

  it("accepts the whole Type with its id and Author, with or without the changed fields' before", () => {
    expect(timeTypeDetail.parse(detail)).toEqual(detail);
    const changed = { ...detail, before: { name: "Holiday" } };
    expect(timeTypeDetail.parse(changed)).toEqual(changed);
  });

  it("takes a Family Time adds later, as a plain string", () => {
    const type = { ...timeType, family: "sabbatical" };
    expect(timeTypeRecord.parse(type)).toEqual(type);
  });

  it("strips fields it doesn't know", () => {
    expect(timeTypeRecord.parse({ ...timeType, createdBy: by })).toEqual(
      timeType,
    );
  });

  it("names four from Time, and Type announced, each with a Type's schema", () => {
    expect(timeSource).toBe("poc.time");
    expect(Object.values(timeTypeDetailTypes)).toEqual([
      "Type added",
      "Type changed",
      "Type archived",
      "Type restored",
    ]);
    expect(timeTypeAnnouncedDetailType).toBe("Type announced");
    for (const detailType of [
      ...Object.values(timeTypeDetailTypes),
      timeTypeAnnouncedDetailType,
    ] as const) {
      expect(detailSchemas[detailType]).toEqual({
        source: "poc.time",
        schema: timeTypeDetail,
      });
    }
  });

  it.each([...Object.values(timeTypeDetailTypes), timeTypeAnnouncedDetailType])(
    "isn't a record Event a Copy is kept of: %s",
    (detailType) => {
      const event = { source: timeSource, detailType, detail } as BusEvent;
      expect(isRecordEvent(event)).toBe(false);
      expect(isOwningAppRecordEvent(event)).toBe(false);
    },
  );
});

const timeOff = {
  id: "01KH00000000000000000000F1",
  workerId: "01KH00000000000000000000W1",
  typeId: timeType.id,
  state: "requested",
  firstDay: "2027-01-04",
  lastDay: "2027-01-08",
  startsAfternoon: false,
  endsMorning: true,
  days: 4.5,
  version: 1,
  updatedAt: "2026-12-05T10:00:00.000Z",
  updatedBy: by,
};

describe("a Time off Event's detail", () => {
  const detail = { id: "01KH00000000000000000000E2", by, timeOff };

  it("accepts the whole Time off, its days included, with its id and Author", () => {
    expect(timeOffDetail.parse(detail)).toEqual(detail);
  });

  it("accepts a change's before and its reason", () => {
    const declined = {
      ...detail,
      timeOff: { ...timeOff, state: "declined", version: 2 },
      before: { state: "requested" },
      reason: "We're short that week",
    };
    expect(timeOffDetail.parse(declined)).toEqual(declined);
  });

  it("accepts the Type's name, which the Inbox words its Notifications with", () => {
    const named = { ...detail, typeName: "Annual leave" };
    expect(timeOffDetail.parse(named)).toEqual(named);
  });

  it("accepts the Worker's name and where a request's approval is", () => {
    const waiting = {
      ...detail,
      workerName: "Sam Ortiz",
      approval: {
        waitsFor: ["hr_manager", "hr_team"],
        passedBy: [by],
        reason: "step_passed",
      },
    };
    expect(timeOffDetail.parse(waiting)).toEqual(waiting);
  });

  it("accepts an approval whose kinds and reason it doesn't know, or with no reason", () => {
    for (const approval of [
      { waitsFor: ["a_role_to_come"], passedBy: [], reason: "to_come" },
      { waitsFor: ["workforce_manager"], passedBy: [] },
    ]) {
      expect(timeOffDetail.parse({ ...detail, approval }).approval).toEqual(
        approval,
      );
    }
  });

  it.each(["weeks", "days", "hours", "calendarDays"])(
    "accepts the unit its days are counted in: %s",
    (unit) => {
      const counted = { ...detail, unit };
      expect(timeOffDetail.parse(counted)).toEqual(counted);
    },
  );

  it("leaves the unit out when the publisher does, which means Working days", () => {
    expect(timeOffDetail.parse(detail)).not.toHaveProperty("unit");
  });

  it("reads a unit it doesn't know as other, never as Working days", () => {
    for (const unit of ["months", "minutes", "calendar days", ""]) {
      expect(timeOffDetail.parse({ ...detail, unit }).unit).toBe("other");
    }
  });

  it("accepts Open Absence: no last day, and no days counted", () => {
    const open = {
      ...detail,
      timeOff: {
        ...timeOff,
        state: "recorded",
        lastDay: null,
        endsMorning: false,
        days: null,
      },
    };
    expect(timeOffDetail.parse(open)).toEqual(open);
  });

  it("accepts the minutes it counts, whatever its unit, and null while Open", () => {
    for (const minutes of [2250, 0, null]) {
      const counted = { ...detail, timeOff: { ...timeOff, minutes } };
      expect(timeOffDetail.parse(counted)).toEqual(counted);
    }
  });

  it("leaves the minutes out when the publisher does, as one a deploy behind", () => {
    expect(timeOffRecord.parse(timeOff)).not.toHaveProperty("minutes");
  });

  it("refuses minutes that aren't whole, or fewer than none", () => {
    for (const minutes of [-1, 30.5]) {
      expect(timeOffRecord.safeParse({ ...timeOff, minutes }).success).toBe(
        false,
      );
    }
  });

  it("takes a state Time adds later, as a plain string", () => {
    const record = { ...timeOff, state: "withdrawn" };
    expect(timeOffRecord.parse(record)).toEqual(record);
  });

  it("refuses days that aren't whole or half days", () => {
    for (const days of [-1, 0.25, 1.3]) {
      expect(timeOffRecord.safeParse({ ...timeOff, days }).success).toBe(false);
    }
  });

  it("strips fields it doesn't know", () => {
    expect(timeOffRecord.parse({ ...timeOff, createdBy: by })).toEqual(timeOff);
  });

  it("names two from Time, and Time off announced, each with Time off's schema", () => {
    expect(Object.values(timeOffDetailTypes)).toEqual([
      "Time off added",
      "Time off changed",
    ]);
    expect(timeOffAnnouncedDetailType).toBe("Time off announced");
    for (const detailType of [
      ...Object.values(timeOffDetailTypes),
      timeOffAnnouncedDetailType,
    ] as const) {
      expect(detailSchemas[detailType]).toEqual({
        source: "poc.time",
        schema: timeOffDetail,
      });
    }
  });

  it.each([...Object.values(timeOffDetailTypes), timeOffAnnouncedDetailType])(
    "isn't a record Event a Copy is kept of: %s",
    (detailType) => {
      const event = { source: timeSource, detailType, detail } as BusEvent;
      expect(isRecordEvent(event)).toBe(false);
      expect(isOwningAppRecordEvent(event)).toBe(false);
    },
  );
});

describe("a Carry-over expiring Event's detail (ADR 0074)", () => {
  const system = { id: "system", name: "System", email: "" };
  const detail = {
    id: "01KH00000000000000000000E3",
    by: system,
    carryOverId: "01KH00000000000000000000C1",
    workerId: "01KH00000000000000000000W1",
    typeId: timeType.id,
    typeName: "Annual leave",
    unusedDays: 3,
    lastDay: "2027-03-31",
  };

  it("accepts the Carry-over, its Worker and Type, the days unused and the last day to use them, by System", () => {
    expect(carryOverExpiringDetail.parse(detail)).toEqual(detail);
  });

  it("accepts the name of the Type whose Time off protects the days", () => {
    const part = { ...detail, protectedBy: "Maternity leave" };
    expect(carryOverExpiringDetail.parse(part)).toEqual(part);
  });

  it("leaves protectedBy out when the days aren't protected", () => {
    expect(carryOverExpiringDetail.parse(detail)).not.toHaveProperty(
      "protectedBy",
    );
  });

  it("accepts the Leave year the days were carried from (ADR 0088)", () => {
    const tierPart = { ...detail, carriedFromYear: 2026 };
    expect(carryOverExpiringDetail.parse(tierPart)).toEqual(tierPart);
  });

  it("parses an Event from before the year was named, leaving it out", () => {
    expect(carryOverExpiringDetail.parse(detail)).not.toHaveProperty(
      "carriedFromYear",
    );
  });

  it("refuses a year that isn't a whole year", () => {
    for (const carriedFromYear of [2026.5, "2026", 0]) {
      expect(
        carryOverExpiringDetail.safeParse({ ...detail, carriedFromYear })
          .success,
      ).toBe(false);
    }
  });

  it("accepts the first and last days of the Leave year the days were left in, beside its year", () => {
    const dated = {
      ...detail,
      carriedFromYear: 2026,
      carriedFrom: { firstDay: "2026-07-15", lastDay: "2027-07-14" },
    };
    expect(carryOverExpiringDetail.parse(dated)).toEqual(dated);
  });

  it("parses an Event from before the Leave year's days were given, as it was", () => {
    const dayless = { ...detail, carriedFromYear: 2026 };
    expect(carryOverExpiringDetail.parse(dayless)).toEqual(dayless);
  });

  it("refuses a Leave year without both its days, or with one that isn't a date", () => {
    for (const carriedFrom of [
      { lastDay: "2027-07-14" },
      { firstDay: "2026-07-15" },
      { firstDay: "2026-07-15", lastDay: "14 Jul 2027" },
    ]) {
      expect(
        carryOverExpiringDetail.safeParse({ ...detail, carriedFrom }).success,
      ).toBe(false);
    }
  });

  const withoutDays = (): Record<string, unknown> => {
    const copy: Record<string, unknown> = { ...detail };
    delete copy.unusedDays;
    return copy;
  };

  it("accepts hours unused, as minutes, in a Type counted in hours", () => {
    const noDays = withoutDays();
    const hours = { ...noDays, unit: "hours", unusedMinutes: 2250 };
    expect(carryOverExpiringDetail.parse(hours)).toEqual(hours);
  });

  it("accepts the unit days, as a missing one means", () => {
    const days = { ...detail, unit: "days" };
    expect(carryOverExpiringDetail.parse(days)).toEqual(days);
    expect(carryOverExpiringDetail.parse(detail)).not.toHaveProperty("unit");
  });

  it("refuses hours with no minutes unused, or days with no days unused", () => {
    const noDays = withoutDays();
    expect(
      carryOverExpiringDetail.safeParse({ ...noDays, unit: "hours" }).success,
    ).toBe(false);
    expect(carryOverExpiringDetail.safeParse(noDays).success).toBe(false);
  });

  it("refuses minutes unused that aren't whole, or none", () => {
    for (const unusedMinutes of [0, -30, 30.5]) {
      expect(
        carryOverExpiringDetail.safeParse({
          ...detail,
          unit: "hours",
          unusedMinutes,
        }).success,
      ).toBe(false);
    }
  });

  it("accepts whole calendar days unused, named as such", () => {
    const inCalendarDays = { ...detail, unit: "calendarDays" };
    expect(carryOverExpiringDetail.parse(inCalendarDays)).toEqual(
      inCalendarDays,
    );
    expect(
      carryOverExpiringDetail.safeParse({
        ...withoutDays(),
        unit: "calendarDays",
      }).success,
    ).toBe(false);
  });

  it("reads a unit it doesn't know as other, whatever its figure is called", () => {
    const later = { ...withoutDays(), unit: "fortnights", unusedFortnights: 2 };
    expect(carryOverExpiringDetail.parse(later)).toEqual({
      ...withoutDays(),
      unit: "other",
    });
  });

  it("takes half days", () => {
    const half = { ...detail, unusedDays: 2.5 };
    expect(carryOverExpiringDetail.parse(half)).toEqual(half);
  });

  it("refuses days that aren't whole or half days, or none", () => {
    for (const unusedDays of [0, -1, 0.25]) {
      expect(
        carryOverExpiringDetail.safeParse({ ...detail, unusedDays }).success,
      ).toBe(false);
    }
  });

  it("refuses a last day that isn't a date", () => {
    expect(
      carryOverExpiringDetail.safeParse({ ...detail, lastDay: "31 March" })
        .success,
    ).toBe(false);
  });

  it("strips fields it doesn't know", () => {
    expect(
      carryOverExpiringDetail.parse({ ...detail, remindedAt: "2027-03-03" }),
    ).toEqual(detail);
  });

  it("is named Carry-over expiring, from Time, with its own schema", () => {
    expect(carryOverExpiringDetailType).toBe("Carry-over expiring");
    expect(detailSchemas["Carry-over expiring"]).toEqual({
      source: "poc.time",
      schema: carryOverExpiringDetail,
    });
  });

  it("isn't a record Event a Copy is kept of", () => {
    const event = {
      source: timeSource,
      detailType: carryOverExpiringDetailType,
      detail,
    } as BusEvent;
    expect(isRecordEvent(event)).toBe(false);
    expect(isOwningAppRecordEvent(event)).toBe(false);
  });
});

describe("a Working pattern Event's detail", () => {
  const workingPattern = {
    id: "01KH00000000000000000000P1",
    workerId: "01KH00000000000000000000W1",
    from: "2027-03-01",
    weeks: 1,
    minutes: [450, 450, 450, 450, 0, 0, 0],
  };
  const detail = {
    id: "01KH00000000000000000000E6",
    by,
    workingPattern,
    recounted: 2,
  };

  it("accepts an added pattern, with no before, and how many Time off were Recounted", () => {
    expect(workingPatternDetail.parse(detail)).toEqual(detail);
    expect(workingPatternDetail.parse(detail)).not.toHaveProperty("before");
  });

  it("accepts a change's before, in the record's shape", () => {
    const changed = {
      ...detail,
      workingPattern: { ...workingPattern, from: "2027-04-01" },
      before: { ...workingPattern },
    };
    expect(workingPatternDetail.parse(changed)).toEqual(changed);
  });

  it("accepts a before holding only the fields a change changed", () => {
    const changed = { ...detail, before: { from: "2027-02-01" } };
    expect(workingPatternDetail.parse(changed)).toEqual(changed);
  });

  it("refuses a before whose fields aren't the record's", () => {
    expect(
      workingPatternDetail.safeParse({ ...detail, before: { weeks: 5 } })
        .success,
    ).toBe(false);
  });

  it("accepts a cycle of up to four weeks, seven days a week", () => {
    const four = {
      ...workingPattern,
      weeks: 4,
      minutes: Array.from({ length: 28 }, (_, day) => (day % 7 < 5 ? 480 : 0)),
    };
    expect(workingPatternRecord.parse(four)).toEqual(four);
  });

  it("refuses weeks outside one to four, or days that aren't seven a week", () => {
    for (const record of [
      { ...workingPattern, weeks: 0, minutes: [] },
      { ...workingPattern, weeks: 5, minutes: Array(35).fill(480) },
      { ...workingPattern, weeks: 2 },
      { ...workingPattern, minutes: [480, 480, 480, 480, 480] },
    ]) {
      expect(workingPatternRecord.safeParse(record).success).toBe(false);
    }
  });

  it("refuses a day's length that isn't whole minutes from 0 to 1440", () => {
    for (const length of [-1, 1441, 7.5]) {
      const minutes = [length, 480, 480, 480, 480, 0, 0];
      expect(
        workingPatternRecord.safeParse({ ...workingPattern, minutes }).success,
      ).toBe(false);
    }
  });

  it("refuses a recounted that isn't a whole count of none or more", () => {
    for (const recounted of [-1, 1.5]) {
      expect(
        workingPatternDetail.safeParse({ ...detail, recounted }).success,
      ).toBe(false);
    }
  });

  it("strips fields it doesn't know", () => {
    expect(
      workingPatternRecord.parse({ ...workingPattern, version: 3 }),
    ).toEqual(workingPattern);
  });

  it("names three from Time, each with a Working pattern's schema", () => {
    expect(Object.values(workingPatternDetailTypes)).toEqual([
      "Working pattern added",
      "Working pattern changed",
      "Working pattern removed",
    ]);
    for (const detailType of Object.values(workingPatternDetailTypes)) {
      expect(detailSchemas[detailType]).toEqual({
        source: "poc.time",
        schema: workingPatternDetail,
      });
    }
  });

  it.each(Object.values(workingPatternDetailTypes))(
    "isn't a record Event a Copy is kept of: %s",
    (detailType) => {
      const event = { source: timeSource, detailType, detail } as BusEvent;
      expect(isRecordEvent(event)).toBe(false);
      expect(isOwningAppRecordEvent(event)).toBe(false);
    },
  );
});

describe("a Timesheet day changed Event's detail (ADR 0077)", () => {
  const timesheetDay = {
    workerId: "01KH00000000000000000000W1",
    date: "2026-12-14",
    version: 2,
    stretches: [
      { start: "09:00", end: "12:30" },
      { start: "13:15", end: "17:30" },
    ],
    notWorked: false,
    updatedAt: "2026-12-14T18:00:00.000Z",
    updatedBy: by,
  };
  const detail = { id: "01KH00000000000000000000E4", by, timesheetDay };

  it("accepts the day after the save, its Stretches in order, with its id and Author", () => {
    expect(timesheetDayChangedDetail.parse(detail)).toEqual(detail);
  });

  it("accepts a first record, with no before", () => {
    const first = { ...detail, timesheetDay: { ...timesheetDay, version: 1 } };
    expect(timesheetDayChangedDetail.parse(first)).toEqual(first);
  });

  it("accepts a day marked Not worked, and a night shift's end before its start", () => {
    const notWorked = {
      ...detail,
      timesheetDay: { ...timesheetDay, stretches: [], notWorked: true },
      before: {
        notWorked: false,
        stretches: [{ start: "22:00", end: "06:00" }],
      },
    };
    expect(timesheetDayChangedDetail.parse(notWorked)).toEqual(notWorked);
  });

  it("accepts a Correction's reason", () => {
    const corrected = {
      ...detail,
      before: { stretches: [{ start: "09:00", end: "17:00" }] },
      reason: "I left at five",
    };
    expect(timesheetDayChangedDetail.parse(corrected)).toEqual(corrected);
  });

  it("refuses a time that isn't HH:MM", () => {
    for (const end of ["9:00", "24:00", "12:60", "noon"]) {
      expect(
        timesheetDayRecord.safeParse({
          ...timesheetDay,
          stretches: [{ start: "08:00", end }],
        }).success,
      ).toBe(false);
    }
  });

  it("strips fields it doesn't know", () => {
    expect(
      timesheetDayRecord.parse({ ...timesheetDay, createdBy: by }),
    ).toEqual(timesheetDay);
  });

  it("is named Timesheet day changed, from Time, with its own schema", () => {
    expect(timesheetDayChangedDetailType).toBe("Timesheet day changed");
    expect(detailSchemas["Timesheet day changed"]).toEqual({
      source: "poc.time",
      schema: timesheetDayChangedDetail,
    });
  });

  it("isn't a record Event a Copy is kept of", () => {
    const event = {
      source: timeSource,
      detailType: timesheetDayChangedDetailType,
      detail,
    } as BusEvent;
    expect(isRecordEvent(event)).toBe(false);
    expect(isOwningAppRecordEvent(event)).toBe(false);
  });
});

describe("a Timesheet missing Event's detail (ADR 0079)", () => {
  const by = { id: "system", name: "System", email: "" };
  const detail = {
    id: "01KH00000000000000000000E5",
    by,
    workerId: "01KH00000000000000000000W1",
    dates: ["2026-06-11", "2026-06-12"],
  };

  it("accepts the Worker and the dates newly reminded, oldest first, by System", () => {
    expect(timesheetMissingDetail.parse(detail)).toEqual(detail);
  });

  it("refuses no dates, or one that isn't a date", () => {
    expect(
      timesheetMissingDetail.safeParse({ ...detail, dates: [] }).success,
    ).toBe(false);
    expect(
      timesheetMissingDetail.safeParse({ ...detail, dates: ["11 June"] })
        .success,
    ).toBe(false);
  });

  it("strips fields it doesn't know", () => {
    expect(
      timesheetMissingDetail.parse({ ...detail, remindedAt: "2026-06-15" }),
    ).toEqual(detail);
  });

  it("is named Timesheet missing, from Time, with its own schema", () => {
    expect(timesheetMissingDetailType).toBe("Timesheet missing");
    expect(detailSchemas["Timesheet missing"]).toEqual({
      source: "poc.time",
      schema: timesheetMissingDetail,
    });
  });

  it("isn't a record Event a Copy is kept of", () => {
    const event = {
      source: timeSource,
      detailType: timesheetMissingDetailType,
      detail,
    } as BusEvent;
    expect(isRecordEvent(event)).toBe(false);
    expect(isOwningAppRecordEvent(event)).toBe(false);
  });
});

describe("a Time off awaiting approval Event's detail (ADR 0126)", () => {
  const by = { id: "system", name: "System", email: "" };
  const priya = {
    id: "auth0|priya",
    name: "Priya Shah",
    email: "priya@example.com",
  };
  const detail = {
    id: "01KH00000000000000000000A1",
    by,
    timeOff: {
      id: "01KH00000000000000000000F1",
      workerId: "01KH00000000000000000000W1",
      typeId: "01KH00000000000000000000T1",
      state: "requested",
      firstDay: "2027-03-03",
      lastDay: "2027-03-07",
      startsAfternoon: false,
      endsMorning: false,
      days: 5,
      version: 2,
      updatedAt: "2027-02-01T10:00:00.000Z",
      updatedBy: priya,
    },
    approval: { waitsFor: ["hr_manager"], passedBy: [priya] },
    reminder: "usual",
    workerName: "Mia Jensen",
    typeName: "Annual leave",
    unit: "days",
  };

  it("accepts the request, who it waits for and who passed a step, which reminder it is, and the names to word it with", () => {
    expect(timeOffAwaitingApprovalDetail.parse(detail)).toEqual(detail);
  });

  it("accepts a reminder it doesn't know, and reads a unit it doesn't as other", () => {
    expect(
      timeOffAwaitingApprovalDetail.parse({
        ...detail,
        reminder: "last_chance",
        unit: "fortnights",
      }),
    ).toEqual({ ...detail, reminder: "last_chance", unit: "other" });
  });

  it("refuses one without the request, who it waits for, which reminder it is, or a name", () => {
    for (const field of [
      "timeOff",
      "approval",
      "reminder",
      "workerName",
      "typeName",
    ]) {
      expect(
        timeOffAwaitingApprovalDetail.safeParse({
          ...detail,
          [field]: undefined,
        }).success,
      ).toBe(false);
    }
  });

  it("is named Time off awaiting approval, from Time, with its own schema", () => {
    expect(timeOffAwaitingApprovalDetailType).toBe(
      "Time off awaiting approval",
    );
    expect(detailSchemas["Time off awaiting approval"]).toEqual({
      source: "poc.time",
      schema: timeOffAwaitingApprovalDetail,
    });
  });

  it("isn't a record Event a Copy is kept of", () => {
    const event = {
      source: timeSource,
      detailType: timeOffAwaitingApprovalDetailType,
      detail,
    } as BusEvent;
    expect(isRecordEvent(event)).toBe(false);
    expect(isOwningAppRecordEvent(event)).toBe(false);
  });
});

describe("an Approval workflow changed Event's detail (ADR 0126)", () => {
  const accountId = "01KH00000000000000000000C1";
  const detail = {
    id: "01KH00000000000000000000A2",
    by: { id: "auth0|ana", name: "Ana Silva", email: "ana@example.com" },
    accountId,
    accountName: "Acme",
    workflow: "own",
    path: `/approvals/${accountId}`,
  };

  it.each(["own", "default"])(
    "accepts the Account, who changed it, that it's now its %s and the path to open",
    (workflow) => {
      const changed = { ...detail, workflow };
      expect(approvalWorkflowChangedDetail.parse(changed)).toEqual(changed);
    },
  );

  it("refuses a workflow that is neither, or a path that isn't one", () => {
    for (const wrong of [
      { workflow: "shared" },
      { path: "approvals" },
      { accountId: "acme" },
      { accountName: undefined },
    ]) {
      expect(
        approvalWorkflowChangedDetail.safeParse({ ...detail, ...wrong })
          .success,
      ).toBe(false);
    }
  });

  it("is named Approval workflow changed, from Time, with its own schema", () => {
    expect(approvalWorkflowChangedDetailType).toBe("Approval workflow changed");
    expect(detailSchemas["Approval workflow changed"]).toEqual({
      source: "poc.time",
      schema: approvalWorkflowChangedDetail,
    });
  });

  it("isn't a record Event a Copy is kept of", () => {
    const event = {
      source: timeSource,
      detailType: approvalWorkflowChangedDetailType,
      detail,
    } as BusEvent;
    expect(isRecordEvent(event)).toBe(false);
    expect(isOwningAppRecordEvent(event)).toBe(false);
  });
});

describe("a Requirement not yet booked Event's detail", () => {
  const by = { id: "system", name: "System", email: "" };
  const workerId = "01KH00000000000000000000W1";
  const detail = {
    id: "01KH00000000000000000000R5",
    by,
    workerId,
    workerName: "Mia Jensen",
    typeId: "01KH00000000000000000000T1",
    typeName: "Annual leave",
    leaveYear: { firstDay: "2026-09-01", lastDay: "2027-08-31" },
    rule: "3 weeks in one go between 1 May and 30 Sep",
    season: { firstDay: "2027-05-01", lastDay: "2027-09-30" },
    lastStart: "2027-09-10",
    paths: { worker: "/my-time-off", approvers: `/team/${workerId}` },
  };

  it("accepts the Worker, the Type, the Leave year, the rule's sentence, the Season, the last start and the paths to open, by System", () => {
    expect(requirementNotYetBookedDetail.parse(detail)).toEqual(detail);
  });

  it("accepts a Requirement without a Season, inside the Leave year", () => {
    const noSeason: Partial<typeof detail> = { ...detail };
    delete noSeason.season;
    expect(requirementNotYetBookedDetail.parse(noSeason)).toEqual(noSeason);
  });

  it("accepts how much of a total is still to book, in Time's words", () => {
    const total: Partial<typeof detail> & { stillToBook: string } = {
      ...detail,
      rule: "4 weeks in the Leave year",
      stillToBook: "1.5 weeks",
    };
    delete total.season;
    expect(requirementNotYetBookedDetail.parse(total)).toEqual(total);
  });

  it("refuses a day that isn't a date, an empty rule or amount still to book, or a path that isn't one", () => {
    for (const wrong of [
      { stillToBook: "" },
      { lastStart: "10 September" },
      { leaveYear: { firstDay: "2026-09-01", lastDay: "31 August" } },
      { season: { firstDay: "1 May", lastDay: "2027-09-30" } },
      { rule: "" },
      { paths: { worker: "my-time-off", approvers: `/team/${workerId}` } },
      { paths: { worker: "/my-time-off" } },
    ]) {
      expect(
        requirementNotYetBookedDetail.safeParse({ ...detail, ...wrong })
          .success,
      ).toBe(false);
    }
  });

  it("strips fields it doesn't know", () => {
    expect(
      requirementNotYetBookedDetail.parse({
        ...detail,
        remindedAt: "2027-08-13",
      }),
    ).toEqual(detail);
  });

  it("is named Requirement not yet booked, from Time, with its own schema", () => {
    expect(requirementNotYetBookedDetailType).toBe(
      "Requirement not yet booked",
    );
    expect(detailSchemas["Requirement not yet booked"]).toEqual({
      source: "poc.time",
      schema: requirementNotYetBookedDetail,
    });
  });

  it("isn't a record Event a Copy is kept of", () => {
    const event = {
      source: timeSource,
      detailType: requirementNotYetBookedDetailType,
      detail,
    } as BusEvent;
    expect(isRecordEvent(event)).toBe(false);
    expect(isOwningAppRecordEvent(event)).toBe(false);
  });
});

describe("a record's Region", () => {
  const cases = [
    { parse: accountRecord.parse, record: account },
    { parse: workerRecord.parse, record: worker },
    { parse: legalEntityRecord.parse, record: legalEntity },
  ];

  it("is carried as its code, or null for none", () => {
    for (const { parse, record } of cases) {
      expect(parse({ ...record, region: "GB-SCT" })).toHaveProperty(
        "region",
        "GB-SCT",
      );
      expect(parse({ ...record, region: null })).toHaveProperty("region", null);
    }
  });

  it("may be missing, from a publisher before records had one", () => {
    for (const { parse, record } of cases) {
      expect(parse(record)).not.toHaveProperty("region");
    }
  });
});

describe("a Worker's Pay group", () => {
  const payGroupId = "01KJ4M8Z2B3W5Q6R7T8V9PG001";

  it("is carried as its id, or null for none", () => {
    expect(workerRecord.parse({ ...worker, payGroupId })).toHaveProperty(
      "payGroupId",
      payGroupId,
    );
    expect(workerRecord.parse({ ...worker, payGroupId: null })).toHaveProperty(
      "payGroupId",
      null,
    );
  });

  it("may be missing, from a publisher before Workers had one", () => {
    expect(workerRecord.parse(worker)).not.toHaveProperty("payGroupId");
  });
});

describe("a Worker's Leaving date", () => {
  it("is carried as an ISO date, or null for none", () => {
    expect(
      workerRecord.parse({ ...worker, leavingDate: "2027-03-31" }),
    ).toHaveProperty("leavingDate", "2027-03-31");
    expect(workerRecord.parse({ ...worker, leavingDate: null })).toHaveProperty(
      "leavingDate",
      null,
    );
  });

  it("may be missing, from a publisher before Workers had one", () => {
    expect(workerRecord.parse(worker)).not.toHaveProperty("leavingDate");
  });

  it("must be a date", () => {
    expect(
      workerRecord.safeParse({ ...worker, leavingDate: "soon" }).success,
    ).toBe(false);
  });
});

describe("a Worker's Service date", () => {
  it("is carried as an ISO date, or null for none", () => {
    for (const serviceDate of ["2019-03-01", null]) {
      expect(workerRecord.parse({ ...worker, serviceDate })).toEqual({
        ...worker,
        serviceDate,
      });
    }
  });

  it("may be missing, from a publisher before Workers had one", () => {
    expect(workerRecord.parse(worker)).toEqual(worker);
  });

  it("must be a date", () => {
    expect(
      workerRecord.safeParse({ ...worker, serviceDate: "5 years" }).success,
    ).toBe(false);
  });
});

describe("isOwningAppRecordEvent", () => {
  it("is true of an Account's and a Worker's record Events", () => {
    expect(
      isOwningAppRecordEvent({
        source: accountSource,
        detailType: accountDetailTypes.changed,
        detail: { id: "e1", by, account },
      }),
    ).toBe(true);
    expect(
      isOwningAppRecordEvent({
        source: workerSource,
        detailType: workerDetailTypes.added,
        detail: { id: "e2", by, worker },
      }),
    ).toBe(true);
  });

  it("is false of a Legal Entity's, and of an Account announced again", () => {
    expect(
      isOwningAppRecordEvent({
        source: entitiesSource,
        detailType: legalEntityDetailTypes.added,
        detail: { id: "e3", by, legalEntity },
      }),
    ).toBe(false);
    expect(
      isOwningAppRecordEvent({
        source: accountSource,
        detailType: accountAnnouncedDetailType,
        detail: { id: "e4", by, account },
      }),
    ).toBe(false);
  });
});

describe("isOwningAppAnnouncedEvent", () => {
  it("is true of an Account or a Worker announced again", () => {
    expect(
      isOwningAppAnnouncedEvent({
        source: "poc.account",
        detailType: "Account announced",
      }),
    ).toBe(true);
    expect(
      isOwningAppAnnouncedEvent({
        source: "poc.worker",
        detailType: "Worker announced",
      }),
    ).toBe(true);
  });

  it("is false of their record Events, and of a Legal Entity announced", () => {
    expect(
      isOwningAppAnnouncedEvent({
        source: "poc.worker",
        detailType: "Worker changed",
      }),
    ).toBe(false);
    expect(
      isOwningAppAnnouncedEvent({
        source: "poc.entities",
        detailType: "Legal Entity announced",
      }),
    ).toBe(false);
  });
});

describe("an Account announced Event", () => {
  it("carries the whole Account, as Account's other four do", () => {
    expect(accountAnnouncedDetailType).toBe("Account announced");
    expect(detailSchemas["Account announced"]).toEqual({
      source: "poc.account",
      schema: accountDetail,
    });
  });

  it("isn't one of the four record Events every receiver acts on", () => {
    expect(
      isRecordEvent({
        source: accountSource,
        detailType: accountAnnouncedDetailType,
        detail: { id: "01KH00000000000000000000E2", by, account },
      }),
    ).toBe(false);
  });
});

describe("a Worker announced Event", () => {
  it("carries the whole Worker, as Worker's other four do", () => {
    expect(workerAnnouncedDetailType).toBe("Worker announced");
    expect(detailSchemas["Worker announced"]).toEqual({
      source: "poc.worker",
      schema: workerDetail,
    });
  });

  it("parses a Worker as it is now, with its Pay group", () => {
    const detail = {
      id: "01KH00000000000000000000E5",
      by,
      worker: { ...worker, payGroupId: "01KH00000000000000000000G1" },
    };
    expect(detailSchemas["Worker announced"].schema.parse(detail)).toEqual(
      detail,
    );
  });

  it("isn't one of the four record Events every receiver acts on", () => {
    const event = {
      source: workerSource,
      detailType: workerAnnouncedDetailType,
      detail: { id: "01KH00000000000000000000E6", by, worker },
    } as const;
    expect(isRecordEvent(event)).toBe(false);
    expect(isOwningAppRecordEvent(event)).toBe(false);
  });
});

describe("a Sync finished Event's detail", () => {
  it("accepts each outcome", () => {
    const withFailures = {
      ...syncFinished,
      outcome: "finished-with-failures",
      countries: { done: 227, failed: 3, total: 230 },
    };
    expect(syncFinishedDetail.parse(syncFinished)).toEqual(syncFinished);
    expect(syncFinishedDetail.parse(withFailures)).toEqual(withFailures);
  });

  it("accepts a failed one with each reason", () => {
    for (const reason of ["licence", "key-refused", "other"]) {
      const failed = {
        ...syncFinished,
        outcome: "failed",
        countries: { done: 40, failed: 0, total: 230 },
        reason,
      };
      expect(syncFinishedDetail.parse(failed)).toEqual(failed);
    }
  });

  it("reads a reason it doesn't know as other, so a newer publisher's still parse", () => {
    expect(
      syncFinishedDetail.parse({
        ...syncFinished,
        outcome: "failed",
        reason: "stopped-responding",
      }).reason,
    ).toBe("other");
  });

  it("strips fields it doesn't know", () => {
    expect(
      syncFinishedDetail.parse({
        ...syncFinished,
        counts: { ...syncFinished.counts, merged: 3 },
        startedAt: "2026-12-08T10:00:00.000Z",
      }),
    ).toEqual(syncFinished);
  });

  it("refuses an outcome it doesn't know", () => {
    expect(
      syncFinishedDetail.safeParse({ ...syncFinished, outcome: "running" })
        .success,
    ).toBe(false);
  });

  it("refuses a detail missing a count, a year or its starter", () => {
    const { year, ...withoutYear } = syncFinished;
    const { by: starter, ...withoutBy } = syncFinished;
    expect(year).toBe(2027);
    expect(starter).toBe(by);
    for (const detail of [
      withoutYear,
      withoutBy,
      { ...syncFinished, counts: { added: 1, updated: 2, dropped: 3 } },
      { ...syncFinished, countries: { done: 1, total: 2 } },
      { ...syncFinished, counts: { ...syncFinished.counts, added: -1 } },
      { ...syncFinished, year: 2027.5 },
      { ...syncFinished, id: "s1" },
    ]) {
      expect(syncFinishedDetail.safeParse(detail).success).toBe(false);
    }
  });
});

const countryYear = {
  id: "01KH00000000000000000000H1",
  country: "GB",
  year: 2027,
  version: 3,
  holidays: [
    { name: "New Year's Day", date: "2027-01-01", regions: [] },
    { name: "Good Friday", date: "2027-03-26", regions: [] },
  ],
};

describe("a Country-year snapshot's detail", () => {
  it("accepts a Country-year with its Holidays", () => {
    expect(countryYearSnapshotDetail.parse(countryYear)).toEqual(countryYear);
  });

  it("accepts one with no Holidays, which is still held", () => {
    const empty = { ...countryYear, country: "AQ", holidays: [] };
    expect(countryYearSnapshotDetail.parse(empty)).toEqual(empty);
  });

  it("accepts a Regional Holiday with an Observed date", () => {
    const stAndrews = {
      name: "St Andrew's Day",
      date: "2026-11-30",
      observed: "2026-12-01",
      regions: ["GB-SCT"],
    };
    const detail = { ...countryYear, year: 2026, holidays: [stAndrews] };
    expect(countryYearSnapshotDetail.parse(detail)).toEqual(detail);
  });

  it("accepts version 0, the seeded Copy's, which any real snapshot replaces", () => {
    const seeded = { ...countryYear, version: 0 };
    expect(countryYearSnapshotDetail.parse(seeded)).toEqual(seeded);
  });

  it("strips fields it doesn't know", () => {
    expect(
      countryYearSnapshotDetail.parse({
        ...countryYear,
        by,
        holidays: countryYear.holidays.map((holiday) => ({
          ...holiday,
          uuid: "9b1e…",
          added: true,
        })),
      }),
    ).toEqual(countryYear);
  });

  it("refuses a malformed one", () => {
    const [newYear] = countryYear.holidays;
    const { holidays, ...withoutHolidays } = countryYear;
    expect(holidays).toHaveLength(2);
    for (const detail of [
      withoutHolidays,
      { ...countryYear, id: "h1" },
      { ...countryYear, version: -1 },
      { ...countryYear, version: 1.5 },
      { ...countryYear, year: 2027.5 },
      { ...countryYear, holidays: [{ ...newYear, date: "1 January 2027" }] },
      { ...countryYear, holidays: [{ ...newYear, observed: "2027-1-3" }] },
      { ...countryYear, holidays: [{ ...newYear, regions: undefined }] },
    ]) {
      expect(countryYearSnapshotDetail.safeParse(detail).success).toBe(false);
    }
  });
});

const emailChanged = {
  id: "01KH00000000000000000000C1",
  userId: "auth0|abc123",
  from: "priya@old.test",
  to: "priya@new.test",
  at: "2026-12-08T10:00:00.000Z",
};

describe("an Email changed Event's detail", () => {
  it("accepts the Email change's id, its User, both emails and when", () => {
    expect(emailChangedDetail.parse(emailChanged)).toEqual(emailChanged);
  });

  it("trims and lowercases both emails", () => {
    expect(
      emailChangedDetail.parse({
        ...emailChanged,
        from: "  Priya@Old.TEST ",
        to: "\tPRIYA@new.test  ",
      }),
    ).toEqual(emailChanged);
  });

  it("strips fields it doesn't know", () => {
    expect(
      emailChangedDetail.parse({ ...emailChanged, by: "settings" }),
    ).toEqual(emailChanged);
  });

  it("refuses a detail missing a part, or with an email that isn't one", () => {
    for (const field of ["id", "userId", "from", "to", "at"] as const) {
      const without: Partial<typeof emailChanged> = { ...emailChanged };
      delete without[field];
      expect(emailChangedDetail.safeParse(without).success).toBe(false);
    }
    for (const detail of [
      { ...emailChanged, id: "c1" },
      { ...emailChanged, from: "priya" },
      { ...emailChanged, to: "" },
      { ...emailChanged, userId: "" },
      { ...emailChanged, at: "yesterday" },
    ]) {
      expect(emailChangedDetail.safeParse(detail).success).toBe(false);
    }
  });

  it("isn't about a record, so no Copy is kept of it", () => {
    expect(
      isRecordEvent({
        source: settingsSource,
        detailType: "Email changed",
        detail: emailChanged,
      }),
    ).toBe(false);
  });
});

const pageViewed = {
  id: "8c4b4a7e-2f0e-4a51-9d3e-6f1f2c3b4a5d",
  revision: 2,
  sid: "sid-abc",
  user: "auth0|bob",
  impersonator: null,
  app: "worker",
  location: "/workers?status=active#top",
  title: "Workers",
  via: "navigation" as const,
  tab: "1f6d2b0c-9e4a-4c1d-8b7a-2d3e4f5a6b7c",
  time: "2026-12-20T10:00:00.000Z",
  received: "2026-12-20T10:00:01.000Z",
};

describe("a Page viewed Event's detail", () => {
  it("accepts a Page view's revision, its Session, User, App, Location, title, via, tab and times", () => {
    expect(pageViewedDetail.parse(pageViewed)).toEqual(pageViewed);
  });

  it("accepts the Impersonator alongside an Impersonated User's", () => {
    const impersonated = { ...pageViewed, impersonator: "auth0|alice" };
    expect(pageViewedDetail.parse(impersonated)).toEqual(impersonated);
  });

  it("accepts each via", () => {
    expect(pageViewVias).toEqual([
      "open",
      "bridge",
      "navigation",
      "link",
      "history",
      "app",
    ]);
    for (const via of pageViewVias) {
      expect(pageViewedDetail.safeParse({ ...pageViewed, via }).success).toBe(
        true,
      );
    }
  });

  it("holds no names or emails, stripping fields it doesn't know", () => {
    expect(
      pageViewedDetail.parse({ ...pageViewed, name: "Bob", email: "b@x.test" }),
    ).toEqual(pageViewed);
  });

  it("refuses a detail missing a part, or with a via or revision it doesn't know", () => {
    for (const field of Object.keys(
      pageViewed,
    ) as (keyof typeof pageViewed)[]) {
      const without: Partial<typeof pageViewed> = { ...pageViewed };
      delete without[field];
      expect(pageViewedDetail.safeParse(without).success).toBe(false);
    }
    for (const detail of [
      { ...pageViewed, via: "teleport" },
      { ...pageViewed, revision: 0 },
      { ...pageViewed, sid: "" },
      { ...pageViewed, time: "yesterday" },
    ]) {
      expect(pageViewedDetail.safeParse(detail).success).toBe(false);
    }
  });

  it("isn't about a record, so no Copy is kept of it", () => {
    expect(
      isRecordEvent({
        source: shellSource,
        detailType: "Page viewed",
        detail: pageViewed,
      }),
    ).toBe(false);
  });
});

const sessionEnded = {
  id: "5e1d7c2a-3b4f-4c6d-8e9f-0a1b2c3d4e5f",
  sid: "sid-abc",
  at: "2026-12-20T11:00:00.000Z",
};

describe("a Session ended Event's detail", () => {
  it("accepts its own id, the Session's sid and when it ended", () => {
    expect(sessionEndedDetail.parse(sessionEnded)).toEqual(sessionEnded);
  });

  it("refuses a detail missing a part, or with an empty sid", () => {
    for (const field of Object.keys(
      sessionEnded,
    ) as (keyof typeof sessionEnded)[]) {
      const without: Partial<typeof sessionEnded> = { ...sessionEnded };
      delete without[field];
      expect(sessionEndedDetail.safeParse(without).success).toBe(false);
    }
    for (const detail of [
      { ...sessionEnded, sid: "" },
      { ...sessionEnded, at: "just now" },
      { ...sessionEnded, id: "not-a-uuid" },
    ]) {
      expect(sessionEndedDetail.safeParse(detail).success).toBe(false);
    }
  });

  it("isn't about a record, so no Copy is kept of it", () => {
    expect(
      isRecordEvent({
        source: shellSource,
        detailType: "Session ended",
        detail: sessionEnded,
      }),
    ).toBe(false);
  });
});

describe("the detail-types", () => {
  it("names Page viewed and Session ended, from the Shell", () => {
    expect(shellSource).toBe("poc.shell");
    expect(shellDetailTypes).toEqual({
      pageViewed: "Page viewed",
      sessionEnded: "Session ended",
    });
    expect(detailSchemas["Session ended"]).toEqual({
      source: "poc.shell",
      schema: sessionEndedDetail,
    });
    expect(detailSchemas["Page viewed"]).toEqual({
      source: "poc.shell",
      schema: pageViewedDetail,
    });
  });

  it("names Email changed, from Settings", () => {
    expect(settingsSource).toBe("poc.settings");
    expect(settingsDetailTypes).toEqual({
      emailChanged: "Email changed",
      emailChangeRefused: "Email change refused",
    });
    expect(detailSchemas["Email changed"]).toEqual({
      source: "poc.settings",
      schema: emailChangedDetail,
    });
  });

  it("names Sync finished and the Country-year snapshots, from Holidays", () => {
    expect(holidaysSource).toBe("poc.holidays");
    expect(holidaysDetailTypes).toEqual({
      syncFinished: "Sync finished",
      holidaysChanged: "Holidays changed",
      holidaysAnnounced: "Holidays announced",
    });
    expect(detailSchemas["Sync finished"]).toEqual({
      source: "poc.holidays",
      schema: syncFinishedDetail,
    });
    for (const detailType of ["Holidays changed", "Holidays announced"]) {
      expect(detailSchemas[detailType as keyof typeof detailSchemas]).toEqual({
        source: "poc.holidays",
        schema: countryYearSnapshotDetail,
      });
    }
  });

  it("names four from Entities, an External App, each with a Legal Entity's schema", () => {
    expect(entitiesSource).toBe("poc.entities");
    expect(Object.values(legalEntityDetailTypes)).toEqual([
      "Legal Entity added",
      "Legal Entity changed",
      "Legal Entity archived",
      "Legal Entity restored",
    ]);
    expect(detailSchemas["Legal Entity archived"]).toEqual({
      source: "poc.entities",
      schema: legalEntityDetail,
    });
  });

  it("names four for each record source, each with its detail's schema", () => {
    expect(accountSource).toBe("poc.account");
    expect(workerSource).toBe("poc.worker");
    expect(Object.values(accountDetailTypes)).toEqual([
      "Account added",
      "Account changed",
      "Account archived",
      "Account restored",
    ]);
    expect(Object.values(workerDetailTypes)).toEqual([
      "Worker added",
      "Worker changed",
      "Worker archived",
      "Worker restored",
    ]);
    expect(detailSchemas["Account restored"]).toEqual({
      source: "poc.account",
      schema: accountDetail,
    });
    expect(detailSchemas["Worker added"]).toEqual({
      source: "poc.worker",
      schema: workerDetail,
    });
    expect(Object.keys(detailSchemas)).toHaveLength(101);
  });
});

describe("an Email change requested Event", () => {
  const requested = {
    id: "01KH00000000000000000000R1",
    record: { kind: "account", id: "01KH00000000000000000000A1" },
    oldEmail: "priya@old.test",
    newEmail: "priya@new.test",
    by,
  };

  it("comes from Worker or Account, asking Settings to start an Email change (ADR 0042)", () => {
    expect(owningAppDetailTypes).toEqual({
      emailChangeRequested: "Email change requested",
    });
    expect(detailSchemas["Email change requested"]).toEqual({
      source: ["poc.worker", "poc.account"],
      schema: emailChangeRequestedDetail,
    });
  });

  it("parses its id, the record, both emails and who asked", () => {
    expect(emailChangeRequestedDetail.parse(requested)).toEqual(requested);
    expect(
      emailChangeRequestedDetail.parse({
        ...requested,
        record: { kind: "worker", id: "01KH00000000000000000000W1" },
      }).record,
    ).toEqual({ kind: "worker", id: "01KH00000000000000000000W1" });
  });

  it("keeps a malformed new email for Settings to refuse", () => {
    expect(
      emailChangeRequestedDetail.parse({ ...requested, newEmail: "priya@" })
        .newEmail,
    ).toBe("priya@");
  });

  it.each([
    ["without an asker", { by: undefined }],
    [
      "for a kind of record it doesn't know",
      { record: { kind: "holiday", id: "01KH00000000000000000000A1" } },
    ],
    ["without the record's id", { record: { kind: "account" } }],
    ["with an id that isn't a ULID", { id: "r1" }],
    ["without the old email", { oldEmail: undefined }],
    ["without the new email", { newEmail: undefined }],
  ])("rejects one %s", (_, change) => {
    expect(
      emailChangeRequestedDetail.safeParse({ ...requested, ...change }).success,
    ).toBe(false);
  });

  it("isn't about a record, so no Copy is kept of it", () => {
    expect(
      isRecordEvent({
        source: accountSource,
        detailType: "Email change requested",
        detail: requested,
      } as never),
    ).toBe(false);
  });
});

describe("an Email change refused Event", () => {
  const refused = {
    id: "01KH00000000000000000000R1",
    record: { kind: "account", id: "01KH00000000000000000000A1" },
    oldEmail: "priya@old.test",
    newEmail: "grace@new.test",
    by,
    reason: "inUse",
  };

  it("comes from Settings, answering an Email change requested it couldn't start (ADR 0042)", () => {
    expect(settingsDetailTypes.emailChangeRefused).toBe("Email change refused");
    expect(detailSchemas["Email change refused"]).toEqual({
      source: settingsSource,
      schema: emailChangeRefusedDetail,
    });
    expect(emailChangeRefusalReasons).toEqual([
      "malformed",
      "inUse",
      "noUser",
      "ambiguous",
      "neverSignedIn",
    ]);
  });

  it.each(["malformed", "inUse", "noUser", "ambiguous", "neverSignedIn"])(
    "parses the request's id, the record, both emails, who asked, and why: %s",
    (reason) => {
      expect(emailChangeRefusedDetail.parse({ ...refused, reason })).toEqual({
        ...refused,
        reason,
      });
    },
  );

  it("keeps the malformed new email it refused, as asked", () => {
    expect(
      emailChangeRefusedDetail.parse({
        ...refused,
        newEmail: "priya@",
        reason: "malformed",
      }).newEmail,
    ).toBe("priya@");
  });

  it.each([
    ["without a reason", { reason: undefined }],
    ["for a reason it doesn't know", { reason: "busy" }],
    ["without an asker", { by: undefined }],
    ["without the record", { record: undefined }],
    ["with an id that isn't a ULID", { id: "r1" }],
    ["without the old email", { oldEmail: undefined }],
    ["without the new email", { newEmail: undefined }],
  ])("rejects one %s", (_, change) => {
    expect(
      emailChangeRefusedDetail.safeParse({ ...refused, ...change }).success,
    ).toBe(false);
  });

  it("isn't about a record, so no Copy is kept of it", () => {
    expect(
      isRecordEvent({
        source: settingsSource,
        detailType: "Email change refused",
        detail: refused,
      } as never),
    ).toBe(false);
  });
});

describe("a Note added Event", () => {
  const by = { id: "auth0|bob", name: "Bob", email: "bob@example.com" };
  const workerNote = {
    id: "01KH00000000000000000000N1",
    by,
    worker: "01KH00000000000000000000W1",
  };
  const accountNote = {
    id: "01KH00000000000000000000N2",
    by,
    account: "01KH00000000000000000000A1",
  };

  it("comes from the record's owning App, with its id, Author and the record's id", () => {
    expect(detailSchemas["Worker note added"].source).toBe("poc.worker");
    expect(detailSchemas["Account note added"].source).toBe("poc.account");
    expect(detailSchemas["Worker note added"].schema.parse(workerNote)).toEqual(
      workerNote,
    );
    expect(
      detailSchemas["Account note added"].schema.parse(accountNote),
    ).toEqual(accountNote);
  });

  it("never carries the Note's text", () => {
    expect(
      detailSchemas["Worker note added"].schema.parse({
        ...workerNote,
        text: "Prefers mornings",
      }),
    ).toEqual(workerNote);
  });

  it("names the record by its id alone", () => {
    expect(
      detailSchemas["Worker note added"].schema.safeParse({
        ...workerNote,
        worker: { id: workerNote.worker },
      }).success,
    ).toBe(false);
  });

  it("isn't about a record, so no Copy is kept of it", () => {
    expect(
      isRecordEvent({
        source: workerSource,
        detailType: "Worker note added",
        detail: workerNote,
      }),
    ).toBe(false);
    expect(
      isRecordEvent({
        source: accountSource,
        detailType: "Account note added",
        detail: accountNote,
      }),
    ).toBe(false);
  });
});

describe("the field labels", () => {
  it("label a Worker's changeable fields as its form does, in form order", () => {
    expect(Object.entries(workerFields)).toEqual([
      ["name", "Name"],
      ["role", "Role"],
      ["accountId", "Account"],
      ["payGroupId", "Pay group"],
      ["location", "Location"],
      ["status", "Status"],
      ["country", "Country"],
      ["region", "Region"],
      ["email", "Email"],
      ["startDate", "Start date"],
      ["serviceDate", "Service date"],
      ["leavingDate", "Leaving date"],
    ]);
  });

  it("label an Account's changeable fields as its form does, in form order, then its members, Closures and Worked Holidays", () => {
    expect(Object.entries(accountFields)).toEqual([
      ["name", "Name"],
      ["ownerEmail", "Owner email"],
      ["plan", "Plan"],
      ["status", "Status"],
      ["country", "Country"],
      ["region", "Region"],
      ["customerSince", "Customer since"],
      ["seats", "Seats"],
      ["members", "Account members"],
      ["closures", "Closures"],
      ["workedHolidays", "Worked Holidays"],
    ]);
  });

  it("never label the bookkeeping fields", () => {
    for (const fields of [workerFields, accountFields]) {
      for (const bookkeeping of [
        "archived",
        "version",
        "updatedAt",
        "updatedBy",
      ]) {
        expect(fields).not.toHaveProperty(bookkeeping);
      }
    }
  });
});

describe("eventKind", () => {
  it("is what happened, from the detail-type", () => {
    const detail = accountDetail.parse({
      id: "01KH0000000000000000000EA1",
      by,
      account,
    });
    expect(
      eventKind({
        source: accountSource,
        detailType: "Account archived",
        detail,
      }),
    ).toBe("archived");
    expect(
      eventKind({ source: accountSource, detailType: "Account added", detail }),
    ).toBe("added");
  });
});

describe("operationsTeamMemberEmails", () => {
  const team = (members: { email: string }[]) => ({
    id: "01KH00000000000000000000T1",
    name: "UK HR Team",
    country: "GB",
    region: null,
    members,
    archived: false,
    version: 2,
    updatedAt: "2026-12-05T10:00:00.000Z",
    updatedBy: { id: "auth0|1", name: "Bob", email: "bob@example.com" },
  });
  const detail = {
    id: "01KH00000000000000000000E1",
    by: { id: "auth0|1", name: "Bob", email: "bob@example.com" },
    operationsTeam: team([{ email: "Helen@X.test" }]),
    before: { members: [{ email: "adam@x.test" }, { email: "helen@x.test" }] },
  };

  it("gives the members after and before, as keys, once each", () => {
    expect(
      operationsTeamMemberEmails({
        source: "poc.entities",
        detailType: "Operations team changed",
        detail,
      }),
    ).toEqual(["helen@x.test", "adam@x.test"]);
  });

  it("gives none for an announced one", () => {
    expect(
      operationsTeamMemberEmails({
        source: "poc.entities",
        detailType: "Operations team announced",
        detail,
      }),
    ).toEqual([]);
  });
});

describe("accountMemberEmails", () => {
  const pam = { email: " Pam@X.test ", roles: ["payroll_manager"] };
  const wes = { email: "wes@x.test", roles: ["workforce_manager"] };

  it("gives the members after and, when they changed, before, as keys, once each", () => {
    expect(
      accountMemberEmails({
        account: { ...account, members: [pam, wes] },
        before: { members: [wes, { email: "max@x.test", roles: [] }] },
      }),
    ).toEqual(["pam@x.test", "wes@x.test", "max@x.test"]);
  });

  it("reads the members after as those before when the members didn't change", () => {
    expect(
      accountMemberEmails({
        account: { ...account, members: [wes] },
        before: { name: "Acme Ltd" },
      }),
    ).toEqual(["wes@x.test"]);
  });

  it("gives none for an Event from before Accounts had members, or a before it can't read", () => {
    expect(accountMemberEmails({ account })).toEqual([]);
    expect(
      accountMemberEmails({ account, before: { members: "pam@x.test" } }),
    ).toEqual([]);
  });
});

const schedule = {
  id: "01KH00000000000000000000S2",
  payGroupId: payGroup.id,
  supplementaryCycleId: null,
  offCycleId: null,
  periodFirstDay: "2027-01-01",
  periodLastDay: "2027-01-31",
  payDate: "2027-01-28",
  number: 2,
  supersededScheduleId: "01KH00000000000000000000S1",
  milestoneSetVersionId: "01KH00000000000000000000M1",
  approvedAt: "2026-12-20T09:30:00.000Z",
  approvedBy: by,
  milestones: [
    {
      position: 0,
      name: "Inputs received",
      side: "before",
      plannedDate: "2027-01-18",
      role: "inputs",
      parties: ["client"],
    },
    {
      position: 1,
      name: "Pay date",
      side: "pay-date",
      plannedDate: "2027-01-28",
      role: null,
      parties: [],
    },
  ],
};

describe("a Schedule Event's detail", () => {
  const detail = { id: "01KH00000000000000000000E9", by, schedule };

  it("accepts a Live Schedule with its ordered Milestones, by its approver", () => {
    expect(scheduleDetail.parse(detail)).toEqual(detail);
  });

  it("accepts an Off-cycle's, with no Pay period, and a first version, superseding none", () => {
    const offCycle = {
      ...detail,
      schedule: {
        ...schedule,
        offCycleId: "01KH00000000000000000000C1",
        periodFirstDay: null,
        periodLastDay: null,
        number: 1,
        supersededScheduleId: null,
      },
    };
    expect(scheduleDetail.parse(offCycle)).toEqual(offCycle);
  });

  it("refuses a Milestone with no planned date, or a Pay date that isn't one", () => {
    const [first, second] = schedule.milestones;
    const undated: Partial<typeof first> = { ...first };
    delete undated.plannedDate;
    expect(
      scheduleDetail.safeParse({
        ...detail,
        schedule: { ...schedule, milestones: [undated, second] },
      }).success,
    ).toBe(false);
    expect(
      scheduleDetail.safeParse({
        ...detail,
        schedule: { ...schedule, payDate: "28 January" },
      }).success,
    ).toBe(false);
  });

  it("is Schedule approved or Schedule announced, from Entities, with a Schedule's schema", () => {
    expect(Object.values(scheduleDetailTypes)).toEqual([
      "Schedule approved",
      "Schedule announced",
    ]);
    for (const detailType of Object.values(scheduleDetailTypes)) {
      expect(detailSchemas[detailType]).toEqual({
        source: "poc.entities",
        schema: scheduleDetail,
      });
    }
  });

  it("isn't a record Event, as it has no version, but is told apart as a Schedule's", () => {
    for (const detailType of Object.values(scheduleDetailTypes)) {
      const event = { source: entitiesSource, detailType, detail } as const;
      expect(isRecordEvent(event)).toBe(false);
      expect(isScheduleEvent(event)).toBe(true);
    }
    expect(
      isScheduleEvent({
        source: entitiesSource,
        detailType: payGroupAnnouncedDetailType,
        detail: { id: "01KH00000000000000000000E8", by, payGroup },
      }),
    ).toBe(false);
  });
});

const audit = {
  archived: false,
  version: 2,
  updatedAt: "2026-12-05T10:00:00.000Z",
  updatedBy: by,
};

describe.each([
  {
    record: "Operations team",
    field: "operationsTeam",
    detailTypes: operationsTeamDetailTypes,
    announced: operationsTeamAnnouncedDetailType,
    schema: operationsTeamDetail,
    isOf: isOperationsTeamEvent,
    valid: {
      id: "01KH00000000000000000000T1",
      name: "UK & Ireland",
      country: "GB",
      region: null,
      ...audit,
    },
    invalid: { name: "UK & Ireland", country: "GB", region: null, ...audit },
  },
  {
    record: "Payroll provider",
    field: "payrollProvider",
    detailTypes: payrollProviderDetailTypes,
    announced: payrollProviderAnnouncedDetailType,
    schema: payrollProviderDetail,
    isOf: isPayrollProviderEvent,
    valid: {
      id: "01KH00000000000000000000P1",
      name: "Paytech Ltd",
      kind: "partner",
      country: "GB",
      region: "GB-SCT",
      ...audit,
    },
    invalid: {
      id: "01KH00000000000000000000P1",
      name: "Paytech Ltd",
      country: "GB",
      region: null,
      ...audit,
    },
  },
  {
    record: "Supplementary cycle",
    field: "supplementaryCycle",
    detailTypes: supplementaryCycleDetailTypes,
    announced: supplementaryCycleAnnouncedDetailType,
    schema: supplementaryCycleDetail,
    isOf: isSupplementaryCycleEvent,
    valid: {
      id: "01KH00000000000000000000Y1",
      payGroupId: payGroup.id,
      name: "Monthly bonus",
      frequency: "monthly",
      ...audit,
    },
    invalid: {
      id: "01KH00000000000000000000Y1",
      payGroupId: "monthly",
      name: "Monthly bonus",
      frequency: "monthly",
      ...audit,
    },
  },
  {
    record: "Off-cycle",
    field: "offCycle",
    detailTypes: offCycleDetailTypes,
    announced: offCycleAnnouncedDetailType,
    schema: offCycleDetail,
    isOf: isOffCycleEvent,
    valid: {
      id: "01KH00000000000000000000C1",
      payGroupId: payGroup.id,
      name: "December correction",
      ...audit,
    },
    invalid: {
      id: "01KH00000000000000000000C1",
      payGroupId: payGroup.id,
      name: "December correction",
      ...audit,
      version: 0,
    },
  },
])(
  "a $record Event's detail",
  ({ record, field, detailTypes, announced, schema, isOf, valid, invalid }) => {
    const detail = { id: "01KH00000000000000000000EA", by, [field]: valid };
    // The table's records differ, so each Event is cast through unknown.
    const entitiesEvent = (detailType: string) =>
      ({ source: entitiesSource, detailType, detail }) as unknown as BusEvent;

    it("accepts the whole record with its id and Author, with or without the changed fields' before", () => {
      expect(schema.parse(detail)).toEqual(detail);
      const changed = { ...detail, before: { name: "Earlier" } };
      expect(schema.parse(changed)).toEqual(changed);
    });

    it("refuses a record missing a field, or with one of the wrong kind", () => {
      expect(schema.safeParse({ ...detail, [field]: invalid }).success).toBe(
        false,
      );
    });

    it("names four from Entities, and one announced, each with its schema", () => {
      expect(Object.values(detailTypes)).toEqual([
        `${record} added`,
        `${record} changed`,
        `${record} archived`,
        `${record} restored`,
      ]);
      expect(announced).toBe(`${record} announced`);
      for (const detailType of [...Object.values(detailTypes), announced]) {
        expect(detailSchemas[detailType as keyof typeof detailSchemas]).toEqual(
          { source: "poc.entities", schema },
        );
      }
    });

    it("is a record Event a Copy is kept of, but not an owning App's, unless announced again", () => {
      for (const detailType of Object.values(detailTypes)) {
        expect(isRecordEvent(entitiesEvent(detailType))).toBe(true);
        expect(isOwningAppRecordEvent(entitiesEvent(detailType))).toBe(false);
      }
      expect(isRecordEvent(entitiesEvent(announced))).toBe(false);
    });

    it("is told apart from Entities' others", () => {
      for (const detailType of [...Object.values(detailTypes), announced]) {
        expect(isOf(entitiesEvent(detailType))).toBe(true);
      }
      expect(
        isOf({
          source: entitiesSource,
          detailType: payGroupAnnouncedDetailType,
          detail: { id: "01KH00000000000000000000E8", by, payGroup },
        }),
      ).toBe(false);
    });
  },
);

describe("an Operations team's Team kind, on its Events (ADR 0123)", () => {
  const detail = {
    id: "01KH00000000000000000000EB",
    by,
    operationsTeam: {
      id: "01KH00000000000000000000T1",
      name: "Germany HR Team",
      country: "DE",
      region: null,
      ...audit,
    },
  };

  it.each([
    ["the kind it's given", { kind: "hr" }],
    ["none, as from a publisher a deploy behind", {}],
  ])("carries %s", (_case, kind) => {
    const sent = {
      ...detail,
      operationsTeam: { ...detail.operationsTeam, ...kind },
    };
    expect(operationsTeamDetail.parse(sent)).toEqual(sent);
  });
});

describe("the members of an Operations team or Payroll provider, on its Events (ADRs 0109, 0110)", () => {
  const id = "01KH00000000000000000000EB";
  const team = {
    id: "01KH00000000000000000000T1",
    name: "UK & Ireland",
    country: "GB",
    region: null,
    ...audit,
  };
  const provider = {
    id: "01KH00000000000000000000P1",
    name: "Paytech GmbH",
    kind: "partner",
    country: "DE",
    region: null,
    ...audit,
  };
  const opal = { email: "opal@example.com" };
  const perry = { email: "perry@paytech.test", endsOn: "2027-06-27" };

  it("are an Operations team's after the write, and before it when they changed", () => {
    const detail = {
      id,
      by,
      operationsTeam: { ...team, members: [opal] },
      before: { members: [] },
    };
    expect(operationsTeamDetail.parse(detail)).toEqual(detail);
  });

  it("are a Payroll provider's, each with the day their membership ends", () => {
    const detail = {
      id,
      by,
      payrollProvider: { ...provider, members: [perry] },
      before: { members: [{ ...perry, endsOn: "2027-01-10" }] },
    };
    expect(payrollProviderDetail.parse(detail)).toEqual(detail);
  });

  it("refuses a Payroll provider's without the day it ends, or with one that isn't a date", () => {
    for (const member of [opal, { ...perry, endsOn: "June" }]) {
      expect(
        payrollProviderDetail.safeParse({
          id,
          by,
          payrollProvider: { ...provider, members: [member] },
        }).success,
      ).toBe(false);
    }
  });

  it("may be missing, as from a publisher a deploy behind, and are left out", () => {
    expect(
      operationsTeamDetail.parse({ id, by, operationsTeam: team })
        .operationsTeam,
    ).not.toHaveProperty("members");
    const parsed = payrollProviderDetail.parse({
      id,
      by,
      payrollProvider: provider,
    }).payrollProvider;
    expect(parsed).not.toHaveProperty("members");
    expect(parsed).not.toHaveProperty("overseasBasis");
  });

  it("come with a Payroll provider's Overseas basis, its Country and review date, or null for none (ADR 0118)", () => {
    const overseasBasis = { country: "DE", reviewDate: "2027-09-30" };
    for (const each of [overseasBasis, null]) {
      const detail = {
        id,
        by,
        payrollProvider: { ...provider, overseasBasis: each },
      };
      expect(payrollProviderDetail.parse(detail)).toEqual(detail);
    }
  });

  it("keeps no reference or note of an Overseas basis", () => {
    const parsed = payrollProviderDetail.parse({
      id,
      by,
      payrollProvider: {
        ...provider,
        overseasBasis: {
          country: "DE",
          reviewDate: "2027-09-30",
          reference: "SharePoint/IDTA-14",
          note: "Agreed by the DPO",
        },
      },
    });
    expect(parsed.payrollProvider.overseasBasis).toEqual({
      country: "DE",
      reviewDate: "2027-09-30",
    });
  });
});

describe("a Payroll provider memberships ending Event's detail (ADR 0110)", () => {
  const detail = {
    id: "01KH00000000000000000000EC",
    by: { id: "system", name: "System", email: "" },
    payrollProviderId: "01KH00000000000000000000P1",
    payrollProviderName: "Paytech GmbH",
    members: [
      { email: "perry@paytech.test", endsOn: "2027-01-10" },
      { email: "greta@paytech.test", endsOn: "2027-01-11" },
    ],
  };

  it("accepts the Payroll provider and each member whose membership is about to end, by System", () => {
    expect(payrollProviderMembershipsEndingDetail.parse(detail)).toEqual(
      detail,
    );
  });

  it("refuses no members, or one without the day it ends", () => {
    for (const members of [[], [{ email: "perry@paytech.test" }]]) {
      expect(
        payrollProviderMembershipsEndingDetail.safeParse({ ...detail, members })
          .success,
      ).toBe(false);
    }
  });

  it("is named Payroll provider memberships ending, from Entities, with its own schema", () => {
    expect(payrollProviderMembershipsEndingDetailType).toBe(
      "Payroll provider memberships ending",
    );
    expect(detailSchemas["Payroll provider memberships ending"]).toEqual({
      source: "poc.entities",
      schema: payrollProviderMembershipsEndingDetail,
    });
  });

  it("isn't a record Event a Copy is kept of, nor one about the Payroll provider", () => {
    const event: BusEvent = {
      source: entitiesSource,
      detailType: payrollProviderMembershipsEndingDetailType,
      detail,
    };
    expect(isRecordEvent(event)).toBe(false);
    expect(isPayrollProviderEvent(event)).toBe(false);
  });
});

describe("an Overseas basis review due Event's detail (ADR 0118)", () => {
  const detail = {
    id: "01KH00000000000000000000EC",
    by: { id: "system", name: "System", email: "" },
    payrollProviderId: "01KH00000000000000000000P1",
    payrollProviderName: "Paytech GmbH",
    overseasBasis: { country: "DE", reviewDate: "2027-09-30" },
  };

  it("accepts the Payroll provider and its basis, dropping any reference and note", () => {
    expect(overseasBasisReviewDueDetail.parse(detail)).toEqual(detail);
    expect(
      overseasBasisReviewDueDetail.parse({
        ...detail,
        overseasBasis: {
          ...detail.overseasBasis,
          reference: "SharePoint/IDTA-14",
          note: "Agreed by the DPO",
        },
      }),
    ).toEqual(detail);
  });

  it("refuses none, or one without its review date", () => {
    for (const overseasBasis of [null, { country: "DE" }]) {
      expect(
        overseasBasisReviewDueDetail.safeParse({ ...detail, overseasBasis })
          .success,
      ).toBe(false);
    }
  });

  it("comes from Entities, and isn't a record Event a Copy is kept of", () => {
    expect(detailSchemas["Overseas basis review due"]).toEqual({
      source: "poc.entities",
      schema: overseasBasisReviewDueDetail,
    });
    const event: BusEvent = {
      source: entitiesSource,
      detailType: overseasBasisReviewDueDetailType,
      detail,
    };
    expect(isRecordEvent(event)).toBe(false);
    expect(isPayrollProviderEvent(event)).toBe(false);
  });
});

describe("a Bulk generation ended Event's detail", () => {
  const detail = {
    id: "01KH00000000000000000000EC",
    by: { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
    bulkGenerationId: "01KH00000000000000000000B1",
    outcome: "finished",
    cycles: { total: 12, done: 12, problems: 2 },
  };

  it("accepts who started it, whether it finished or stopped, and its Cycles", () => {
    const stopped = {
      ...detail,
      outcome: "stopped",
      cycles: { total: 12, done: 5, problems: 0 },
    };
    for (const each of [detail, stopped]) {
      expect(bulkGenerationEndedDetail.parse(each)).toEqual(each);
    }
  });

  it("refuses another outcome, a count missing or below 0, and one without its id or who started it", () => {
    const { by, bulkGenerationId, ...rest } = detail;
    for (const each of [
      { ...detail, outcome: "running" },
      { ...detail, cycles: { total: 12, done: 12 } },
      { ...detail, cycles: { ...detail.cycles, problems: -1 } },
      { ...rest, by },
      { ...rest, bulkGenerationId },
    ]) {
      expect(bulkGenerationEndedDetail.safeParse(each).success).toBe(false);
    }
  });

  it("comes from Entities, and isn't a record Event a Copy is kept of", () => {
    expect(detailSchemas["Bulk generation ended"]).toEqual({
      source: "poc.entities",
      schema: bulkGenerationEndedDetail,
    });
    const event: BusEvent = {
      source: entitiesSource,
      detailType: bulkGenerationEndedDetailType,
      detail: bulkGenerationEndedDetail.parse(detail),
    };
    expect(isRecordEvent(event)).toBe(false);
  });
});

describe("Track's Events", () => {
  const system = { id: "system", name: "System", email: "" };
  const payRunId = "01KH00000000000000000000R9";

  it("come from poc.track, a known source", () => {
    expect(trackSource).toBe("poc.track");
    expect(Object.values(trackDetailTypes)).toEqual([
      "Pay run added",
      "Pay run changed",
      "Milestone changed",
      "Note added",
    ]);
    for (const detailType of Object.values(trackDetailTypes)) {
      expect(detailSchemas[detailType].source).toBe("poc.track");
    }
  });

  it("each carry the Pay run's id, by its Author or System", () => {
    const added = { id: "01KH00000000000000000000EB", by: system, payRunId };
    expect(payRunDetail.parse(added)).toEqual(added);
    const milestone = { id: "01KH00000000000000000000EC", by, payRunId };
    expect(milestoneChangedDetail.parse(milestone)).toEqual(milestone);
    const note = { id: "01KH00000000000000000000ED", by, payRunId };
    expect(payRunNoteAddedDetail.parse(note)).toEqual(note);
    expect(detailSchemas["Pay run added"].schema).toBe(payRunDetail);
    expect(detailSchemas["Pay run changed"].schema).toBe(payRunDetail);
    expect(detailSchemas["Milestone changed"].schema).toBe(
      milestoneChangedDetail,
    );
    expect(detailSchemas["Note added"].schema).toBe(payRunNoteAddedDetail);
  });

  it("refuse one without the Pay run's id, or with one that isn't a ULID", () => {
    for (const schema of [
      payRunDetail,
      milestoneChangedDetail,
      payRunNoteAddedDetail,
    ]) {
      expect(
        schema.safeParse({ id: "01KH00000000000000000000EE", by }).success,
      ).toBe(false);
      expect(
        schema.safeParse({
          id: "01KH00000000000000000000EE",
          by,
          payRunId: "run-1",
        }).success,
      ).toBe(false);
    }
  });

  const milestone = {
    id: "01KH00000000000000000000M1",
    name: "Payroll approved",
    plannedDate: "2027-01-25",
    state: "in-progress",
    position: 0,
  };
  const payRun = {
    id: payRunId,
    payGroupId: "01KH00000000000000000000G1",
    cycleKind: "regular",
    payDate: "2027-01-29",
    status: "in-progress",
    cycleArchived: false,
    milestones: [milestone],
    version: 3,
  };
  const eventId = "01KH00000000000000000000EG";

  it.each(["Pay run added", "Pay run changed", "Milestone changed"] as const)(
    "%s may carry the Pay run whole, for a Copy, or leave it out",
    (detailType) => {
      const { schema } = detailSchemas[detailType];
      const legacy = { id: eventId, by, payRunId };
      expect(schema.parse(legacy)).toEqual(legacy);
      const expanded = { ...legacy, payRun };
      expect(schema.parse(expanded)).toEqual(expanded);
      expect(
        schema.safeParse({ ...legacy, payRun: { ...payRun, version: 0 } })
          .success,
      ).toBe(false);
    },
  );

  it.each(["regular", "supplementary", "off-cycle"])(
    "a Pay run is of a %s cycle, as Track keeps it",
    (cycleKind) => {
      expect(payRunRecord.parse({ ...payRun, cycleKind }).cycleKind).toBe(
        cycleKind,
      );
    },
  );

  it("a Pay run may have no active Milestones", () => {
    expect(
      payRunRecord.parse({ ...payRun, milestones: [] }).milestones,
    ).toEqual([]);
  });

  it.each([
    ["an id that isn't a ULID", { id: "run-1" }],
    ["no Pay group", { payGroupId: undefined }],
    ["a Cycle kind Track doesn't keep", { cycleKind: "Regular" }],
    ["a Pay date that's a time", { payDate: "2027-01-29T00:00:00Z" }],
    ["no status", { status: undefined }],
    ["no word of whether its cycle is Archived", { cycleArchived: undefined }],
    ["no Milestones", { milestones: undefined }],
    ["a version that isn't whole", { version: 1.5 }],
    ["a Milestone with no id", { milestones: [{ ...milestone, id: "" }] }],
    [
      "a Milestone with no planned date",
      { milestones: [{ ...milestone, plannedDate: null }] },
    ],
    [
      "a Milestone with no state",
      { milestones: [{ ...milestone, state: undefined }] },
    ],
    [
      "a Milestone before the first position",
      { milestones: [{ ...milestone, position: -1 }] },
    ],
  ])("refuse a Pay run with %s", (_, wrong) => {
    expect(
      payRunDetail.safeParse({
        id: eventId,
        by,
        payRunId,
        payRun: { ...payRun, ...wrong },
      }).success,
    ).toBe(false);
  });

  it("Pay run announced, from Track, always carries the Pay run whole", () => {
    expect(payRunAnnouncedDetailType).toBe("Pay run announced");
    const { source, schema } = detailSchemas["Pay run announced"];
    expect(source).toBe("poc.track");
    const announced = { id: eventId, by: system, payRunId, payRun };
    expect(schema.parse(announced)).toEqual(announced);
    expect(
      schema.safeParse({ id: eventId, by: system, payRunId }).success,
    ).toBe(false);
    expect(
      schema.safeParse({ ...announced, payRun: { ...payRun, status: null } })
        .success,
    ).toBe(false);
  });

  it("aren't record Events, Pay run announced included", () => {
    for (const detailType of [
      ...Object.values(trackDetailTypes),
      payRunAnnouncedDetailType,
    ]) {
      expect(
        isRecordEvent({
          source: trackSource,
          detailType,
          detail: { id: "01KH00000000000000000000EF", by, payRunId },
        } as BusEvent),
      ).toBe(false);
    }
  });
});

describe("Files' Events", () => {
  const id = "01KH00000000000000000000F1";
  const transferId = "01KH00000000000000000000F2";
  const fileRequestId = "01KH00000000000000000000F3";
  const named = (name: string) => ({ id: "01KH00000000000000000000F4", name });
  const sides = {
    counterparty: { type: "worker", ...named("Oliver Bennett") },
    operationsTeam: named("UK Payroll Team"),
    legalEntity: null,
  };
  const transfer = {
    direction: "out",
    ...sides,
    fileRequestId: null,
    fileCount: 2,
    status: "available",
    sentAt: "2027-01-10T12:00:00.000Z",
    expiresOn: "2027-04-10",
  };
  const fileRequest = {
    ...sides,
    status: "open",
    dueOn: null,
    askedAt: "2027-01-10T12:00:00.000Z",
  };
  const person = { id: "auth0|oliver", email: "oliver@example.com" };
  const aboutTransfer = { id, by, transferId, transfer };
  const aboutFileRequest = { id, by, fileRequestId, fileRequest };

  const details = {
    "Transfer available": aboutTransfer,
    "Transfer arrived with no team": {
      ...aboutTransfer,
      transfer: { ...transfer, operationsTeam: null },
    },
    "Transfer refused": { ...aboutTransfer, sender: person },
    "Transfer recalled": {
      ...aboutTransfer,
      sender: null,
      toldApart: [person.email],
    },
    "Transfer erased": aboutTransfer,
    "Transfer reported": aboutTransfer,
    "Transfer report answered": aboutTransfer,
    "Transfer became a Misdelivery": aboutTransfer,
    "Transfer given to a team": aboutTransfer,
    "Copies to delete": { ...aboutTransfer, person },
    "Copies not confirmed": aboutTransfer,
    "Transfer updated": { id, by, transferId },
    "File request made": aboutFileRequest,
    "File request edited": { ...aboutFileRequest, dueOnMoved: true },
    "File request cancelled": aboutFileRequest,
    "File request updated": { id, by, fileRequestId },
    "File request due soon": aboutFileRequest,
    "File request overdue": { ...aboutFileRequest, answered: false },
    "Transfer expiring": { ...aboutTransfer, sender: person },
    "Transfer report unanswered": aboutTransfer,
    "Copies unanswered": { ...aboutTransfer, person },
  } as const;

  it("are those ADR 0117 lists, from poc.files", () => {
    expect(
      [
        ...Object.values(transferDetailTypes),
        ...Object.values(fileRequestDetailTypes),
        ...Object.values(filesReminderDetailTypes),
      ].sort(),
    ).toEqual(Object.keys(details).sort());
    for (const detailType of Object.keys(details)) {
      expect(
        detailSchemas[detailType as keyof typeof detailSchemas].source,
      ).toBe("poc.files");
    }
  });

  it.each(Object.entries(details))(
    "%s carries only what may be said, and no Copy is kept of it",
    (detailType, detail) => {
      const { schema } = detailSchemas[detailType as keyof typeof details];
      expect(schema.parse(detail)).toEqual(detail);
      // Whatever a publisher added by mistake goes no further.
      const typed = {
        title: "Secret",
        message: "Secret",
        kinds: ["payslip"],
        files: ["secret.pdf"],
        reason: "Secret",
        note: "Secret",
      };
      expect(
        JSON.stringify(
          schema.parse({
            ...detail,
            ...typed,
            transfer: { ...transfer, ...typed },
            fileRequest: { ...fileRequest, ...typed },
          }),
        ),
      ).not.toMatch(/secret|payslip/i);
      expect(
        isRecordEvent({ source: filesSource, detailType, detail } as BusEvent),
      ).toBe(false);
    },
  );
});
